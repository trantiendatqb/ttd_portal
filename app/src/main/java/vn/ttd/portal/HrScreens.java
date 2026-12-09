package vn.ttd.portal;

import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Locale;

final class AttendanceScreen extends Screen {
    private LinearLayout box;
    private String period;
    private JSONArray leaveTypes = new JSONArray();

    AttendanceScreen(MainActivity m) {
        super(m);
        Calendar c = Calendar.getInstance();
        period = String.format(Locale.US, "%04d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1);
    }

    @Override View build() {
        ScrollView sv = new ScrollView(m);
        sv.setBackgroundColor(Ui.BG);
        box = new LinearLayout(m);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(0, Ui.dp(m, 6), 0, Ui.dp(m, 12));
        sv.addView(box);
        return sv;
    }

    @Override void reload() {
        final String p = period;
        Ui.run(m, () -> Api.get("m/api.php?a=att&period=" + p), this::paint);
    }

    private void shift(int delta) {
        int y = Integer.parseInt(period.substring(0, 4)), mo = Integer.parseInt(period.substring(5, 7)) + delta;
        if (mo < 1) { mo = 12; y--; }
        if (mo > 12) { mo = 1; y++; }
        period = String.format(Locale.US, "%04d-%02d", y, mo);
        reload();
    }

    private void paint(JSONObject j) {
        box.removeAllViews();
        leaveTypes = j.optJSONArray("leave_types") == null ? new JSONArray() : j.optJSONArray("leave_types");

        JSONObject today = j.optJSONObject("today"), cfg = j.optJSONObject("cfg");
        String in = today == null ? "" : Api.str(today, "in"), out = today == null ? "" : Api.str(today, "out");
        LinearLayout c = Ui.card(m);
        c.addView(Ui.tv(m, "Hôm nay", 13, Ui.MUTED, true));
        c.addView(Ui.tv(m, "Vào ca: " + (in.isEmpty() ? "--:--" : in) + "     Ra ca: " + (out.isEmpty() ? "--:--" : out), 20, Ui.TEXT, true));
        if (cfg != null) c.addView(Ui.tv(m, "Ca làm việc " + Api.str(cfg, "start") + " – " + Api.str(cfg, "end"), 12, Ui.MUTED, false));
        if (in.isEmpty()) c.addView(Ui.btn(m, "Vào ca", v -> clock("att_in")));
        else if (out.isEmpty()) c.addView(Ui.btn(m, "Ra ca", v -> clock("att_out")));
        else c.addView(Ui.tv(m, "✔ Đã hoàn thành ca hôm nay", 14, Ui.GREEN, true));
        Ui.addCard(box, c);

        LinearLayout nav = Ui.card(m);
        LinearLayout row = new LinearLayout(m);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        TextView prev = Ui.tv(m, "‹", 26, Ui.BLUE, true);
        prev.setPadding(Ui.dp(m, 12), 0, Ui.dp(m, 12), 0);
        prev.setOnClickListener(v -> shift(-1));
        TextView next = Ui.tv(m, "›", 26, Ui.BLUE, true);
        next.setPadding(Ui.dp(m, 12), 0, Ui.dp(m, 12), 0);
        next.setOnClickListener(v -> shift(1));
        TextView mid = Ui.tv(m, "Tháng " + period.substring(5, 7) + "/" + period.substring(0, 4), 16, Ui.TEXT, true);
        mid.setGravity(Gravity.CENTER);
        row.addView(prev);
        row.addView(mid, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        row.addView(next);
        nav.addView(row);
        JSONObject sum = j.optJSONObject("sum");
        if (sum != null) {
            nav.addView(Ui.tv(m, "Ngày công: " + trim(sum.optDouble("work")) + "   ·   Đi muộn: " + sum.optInt("late") + " lần   ·   Tăng ca: " + trim(sum.optDouble("ot")) + " giờ", 13, Ui.MUTED, false));
        }
        JSONObject bal = j.optJSONObject("balance");
        if (bal != null && bal.has("left")) nav.addView(Ui.tv(m, "Phép năm còn lại: " + trim(bal.optDouble("left")) + " ngày", 13, Ui.MUTED, false));
        nav.addView(Ui.btn(m, "Xin nghỉ phép", v -> leaveDialog()));
        Ui.addCard(box, nav);

        JSONArray days = j.optJSONArray("days");
        LinearLayout dc = Ui.card(m);
        dc.addView(Ui.tv(m, "Bảng công", 13, Ui.MUTED, true));
        if (days == null || days.length() == 0) dc.addView(Ui.tv(m, "Chưa có dữ liệu trong tháng này.", 14, Ui.MUTED, false));
        for (int i = 0; days != null && i < days.length(); i++) {
            JSONObject d = days.optJSONObject(i);
            String io = (Api.str(d, "in").isEmpty() ? "--:--" : Api.str(d, "in")) + " – " + (Api.str(d, "out").isEmpty() ? "--:--" : Api.str(d, "out"));
            TextView t = Ui.tv(m, Ui.date(Api.str(d, "date")) + "   " + io + "   " + Api.str(d, "label"), 14, Ui.TEXT, false);
            t.setPadding(0, Ui.dp(m, 6), 0, Ui.dp(m, 2));
            dc.addView(t);
        }
        Ui.addCard(box, dc);

        JSONArray lv = j.optJSONArray("leaves");
        if (lv != null && lv.length() > 0) {
            LinearLayout lc = Ui.card(m);
            lc.addView(Ui.tv(m, "Đơn nghỉ gần đây", 13, Ui.MUTED, true));
            for (int i = 0; i < lv.length(); i++) {
                JSONObject l = lv.optJSONObject(i);
                TextView t = Ui.tv(m, Ui.date(Api.str(l, "from_date")) + " → " + Ui.date(Api.str(l, "to_date")) + "  (" + Api.str(l, "days") + " ngày)  ·  " + leaveStatus(Api.str(l, "status")), 14, Ui.TEXT, false);
                t.setPadding(0, Ui.dp(m, 6), 0, Ui.dp(m, 2));
                lc.addView(t);
            }
            Ui.addCard(box, lc);
        }
    }

    private static String trim(double d) {
        return d == Math.floor(d) ? String.valueOf((long) d) : String.format(Locale.US, "%.1f", d);
    }

    private static String leaveStatus(String s) {
        switch (s) {
            case "pending": return "Chờ duyệt";
            case "approved": return "Đã duyệt";
            case "rejected": return "Từ chối";
            case "cancelled": return "Đã hủy";
            default: return s;
        }
    }

    private void clock(String action) {
        Ui.run(m, () -> Api.postJson("m/api.php?a=" + action, new JSONObject()), r -> { m.toast(Api.str(r, "message")); reload(); });
    }

    private void leaveDialog() {
        LinearLayout l = new LinearLayout(m);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setPadding(Ui.dp(m, 20), Ui.dp(m, 12), Ui.dp(m, 20), 0);
        final Spinner sp = new Spinner(m);
        ArrayList<String> labels = new ArrayList<>();
        for (int i = 0; i < leaveTypes.length(); i++) labels.add(Api.str(leaveTypes.optJSONObject(i), "label"));
        sp.setAdapter(new ArrayAdapter<>(m, android.R.layout.simple_spinner_dropdown_item, labels));
        l.addView(sp);
        final String[] from = {today()}, to = {today()};
        final TextView fromTv = Ui.tv(m, "Từ ngày: " + Ui.date(from[0]), 15, Ui.BLUE, false);
        final TextView toTv = Ui.tv(m, "Đến ngày: " + Ui.date(to[0]), 15, Ui.BLUE, false);
        fromTv.setPadding(0, Ui.dp(m, 12), 0, Ui.dp(m, 6));
        toTv.setPadding(0, Ui.dp(m, 6), 0, Ui.dp(m, 6));
        fromTv.setOnClickListener(v -> pickDate(from, fromTv, "Từ ngày: ", to, toTv, "Đến ngày: ", true));
        toTv.setOnClickListener(v -> pickDate(to, toTv, "Đến ngày: ", null, null, null, false));
        l.addView(fromTv);
        l.addView(toTv);
        final CheckBox half = new CheckBox(m);
        half.setText("Nghỉ nửa ngày");
        l.addView(half);
        final EditText reason = new EditText(m);
        reason.setHint("Lý do");
        reason.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        l.addView(reason);
        new AlertDialog.Builder(m).setTitle("Xin nghỉ phép").setView(l)
                .setPositiveButton("Gửi đơn", (d, w) -> {
                    int idx = sp.getSelectedItemPosition();
                    if (idx < 0 || idx >= leaveTypes.length()) return;
                    JSONObject req = Ui.obj("type", Api.str(leaveTypes.optJSONObject(idx), "key"), "from", from[0], "to", to[0],
                            "half", half.isChecked(), "reason", reason.getText().toString().trim());
                    Ui.run(m, () -> Api.postJson("m/api.php?a=leave", req), r -> { m.toast(Api.str(r, "message")); reload(); });
                })
                .setNegativeButton("Hủy", null).show();
    }

    private static String today() {
        Calendar c = Calendar.getInstance();
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    private void pickDate(final String[] target, final TextView tv, final String prefix, final String[] other, final TextView otherTv, final String otherPrefix, final boolean syncOther) {
        Calendar c = Calendar.getInstance();
        new DatePickerDialog(m, (view, y, mo, d) -> {
            target[0] = String.format(Locale.US, "%04d-%02d-%02d", y, mo + 1, d);
            tv.setText(prefix + Ui.date(target[0]));
            if (syncOther && other != null && other[0].compareTo(target[0]) < 0) {
                other[0] = target[0];
                otherTv.setText(otherPrefix + Ui.date(other[0]));
            }
        }, c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)).show();
    }
}

final class DirectoryScreen extends Screen {
    private final RowAdapter ad;
    private final ArrayList<JSONObject> all = new ArrayList<>();
    private String q = "";

    DirectoryScreen(MainActivity m) { super(m); ad = new RowAdapter(m); }

    @Override View build() {
        LinearLayout root = new LinearLayout(m);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);
        EditText search = new EditText(m);
        search.setHint("🔍 Tìm theo tên, phòng ban, số điện thoại…");
        search.setSingleLine(true);
        search.setBackgroundColor(Color.WHITE);
        search.setPadding(Ui.dp(m, 16), Ui.dp(m, 12), Ui.dp(m, 16), Ui.dp(m, 12));
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable e) { q = e.toString().trim().toLowerCase(); fill(); }
        });
        root.addView(search);
        ListView lv = new ListView(m);
        lv.setAdapter(ad);
        lv.setDivider(new ColorDrawable(Ui.LINE));
        lv.setDividerHeight(1);
        lv.setOnItemClickListener((p, v, pos, id) -> {
            Row r = ad.rows.get(pos);
            if (r.tag instanceof JSONObject) person((JSONObject) r.tag);
        });
        root.addView(lv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        return root;
    }

    @Override void reload() {
        Ui.run(m, () -> Api.get("m/api.php?a=directory"), j -> {
            all.clear();
            JSONArray a = j.optJSONArray("items");
            for (int i = 0; a != null && i < a.length(); i++) all.add(a.optJSONObject(i));
            fill();
        });
    }

    private void fill() {
        ad.rows.clear();
        for (JSONObject u : all) {
            String hay = (Api.str(u, "name") + " " + Api.str(u, "department") + " " + Api.str(u, "job_title") + " " + Api.str(u, "phone") + " " + Api.str(u, "email")).toLowerCase();
            if (!q.isEmpty() && !hay.contains(q)) continue;
            Row r = new Row(Api.str(u, "name"), Api.str(u, "job_title"));
            r.extra = Api.str(u, "department") + (Api.str(u, "phone").isEmpty() ? "" : "  ·  " + Api.str(u, "phone"));
            r.avatar = Api.str(u, "name");
            r.tag = u;
            ad.rows.add(r);
        }
        if (ad.rows.isEmpty()) ad.rows.add(new Row("Không tìm thấy ai.", ""));
        ad.notifyDataSetChanged();
    }

    private void person(final JSONObject u) {
        final ArrayList<String> labels = new ArrayList<>();
        final ArrayList<Runnable> acts = new ArrayList<>();
        final String phone = Api.str(u, "phone"), email = Api.str(u, "email"), name = Api.str(u, "name");
        if (!phone.isEmpty()) {
            labels.add("📞 Gọi " + phone);
            acts.add(() -> m.startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + phone))));
        }
        labels.add("💬 Nhắn tin");
        acts.add(() -> m.push(new ThreadScreen(m, false, u.optInt("id"), name), name));
        labels.add("✉️ Gửi thư");
        acts.add(() -> m.push(new ComposeScreen(m, null).with(Ui.obj("id", u.optInt("id"), "name", name)), "Soạn thư"));
        if (!email.isEmpty()) {
            labels.add("Sao chép email: " + email);
            acts.add(() -> {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) m.getSystemService(android.content.Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(android.content.ClipData.newPlainText("email", email));
                m.toast("Đã sao chép email");
            });
        }
        new AlertDialog.Builder(m).setTitle(name + (Api.str(u, "department").isEmpty() ? "" : " · " + Api.str(u, "department")))
                .setItems(labels.toArray(new String[0]), (d, which) -> acts.get(which).run()).show();
    }
}

final class ItScreen extends Screen {
    private final RowAdapter ad;
    private JSONArray cats = new JSONArray(), pris = new JSONArray(), statuses = new JSONArray();

    ItScreen(MainActivity m) { super(m); ad = new RowAdapter(m); }

    @Override View build() {
        LinearLayout root = new LinearLayout(m);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);
        TextView nw = Ui.tv(m, "＋ Gửi yêu cầu hỗ trợ mới", 15, Ui.BLUE, true);
        nw.setBackgroundColor(Color.WHITE);
        nw.setPadding(Ui.dp(m, 16), Ui.dp(m, 12), Ui.dp(m, 16), Ui.dp(m, 12));
        nw.setOnClickListener(v -> create());
        root.addView(nw);
        ListView lv = new ListView(m);
        lv.setAdapter(ad);
        lv.setDivider(new ColorDrawable(Ui.LINE));
        lv.setDividerHeight(1);
        lv.setOnItemClickListener((p, v, pos, id) -> {
            Row r = ad.rows.get(pos);
            if (r.tag instanceof JSONObject) detail((JSONObject) r.tag);
        });
        root.addView(lv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        return root;
    }

    @Override void reload() {
        Ui.run(m, () -> Api.get("m/api.php?a=it_list"), j -> {
            cats = j.optJSONArray("cats") == null ? new JSONArray() : j.optJSONArray("cats");
            pris = j.optJSONArray("pris") == null ? new JSONArray() : j.optJSONArray("pris");
            statuses = j.optJSONArray("statuses") == null ? new JSONArray() : j.optJSONArray("statuses");
            ad.rows.clear();
            JSONArray a = j.optJSONArray("items");
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject t = a.optJSONObject(i);
                Row r = new Row(Api.str(t, "code") + " · " + Api.str(t, "title"), label(statuses, Api.str(t, "status")));
                r.extra = Api.str(t, "assignee").isEmpty() ? "Chưa phân công" : "Phụ trách: " + Api.str(t, "assignee");
                r.right = Ui.shortTime(Api.str(t, "at"));
                r.tag = t;
                ad.rows.add(r);
            }
            if (ad.rows.isEmpty()) ad.rows.add(new Row("Bạn chưa có yêu cầu nào.", ""));
            ad.notifyDataSetChanged();
        });
    }

    private static String label(JSONArray arr, String key) {
        for (int i = 0; arr != null && i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (key.equals(Api.str(o, "key"))) return Api.str(o, "label");
        }
        return key;
    }

    private void detail(JSONObject t) {
        StringBuilder sb = new StringBuilder();
        sb.append("Trạng thái: ").append(label(statuses, Api.str(t, "status")));
        sb.append("\nLoại: ").append(label(cats, Api.str(t, "cat"))).append("   Mức: ").append(label(pris, Api.str(t, "pri")));
        if (!Api.str(t, "assignee").isEmpty()) sb.append("\nPhụ trách: ").append(Api.str(t, "assignee"));
        if (!Api.str(t, "desc").isEmpty()) sb.append("\n\n").append(Api.str(t, "desc"));
        if (!Api.str(t, "resolution").isEmpty()) sb.append("\n\nKết quả xử lý: ").append(Api.str(t, "resolution"));
        new AlertDialog.Builder(m).setTitle(Api.str(t, "code") + " · " + Api.str(t, "title")).setMessage(sb.toString()).setPositiveButton("Đóng", null).show();
    }

    private void create() {
        LinearLayout l = new LinearLayout(m);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setPadding(Ui.dp(m, 20), Ui.dp(m, 12), Ui.dp(m, 20), 0);
        final EditText title = new EditText(m);
        title.setHint("Tiêu đề yêu cầu");
        title.setSingleLine(true);
        l.addView(title);
        final Spinner cs = new Spinner(m), ps = new Spinner(m);
        cs.setAdapter(new ArrayAdapter<>(m, android.R.layout.simple_spinner_dropdown_item, labels(cats)));
        ps.setAdapter(new ArrayAdapter<>(m, android.R.layout.simple_spinner_dropdown_item, labels(pris)));
        l.addView(cs);
        l.addView(ps);
        final EditText desc = new EditText(m);
        desc.setHint("Mô tả chi tiết");
        desc.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        desc.setMinLines(3);
        l.addView(desc);
        new AlertDialog.Builder(m).setTitle("Yêu cầu hỗ trợ CNTT").setView(l)
                .setPositiveButton("Gửi", (d, w) -> {
                    String t = title.getText().toString().trim();
                    if (t.isEmpty()) { m.toast("Vui lòng nhập tiêu đề yêu cầu."); return; }
                    String cat = cs.getSelectedItemPosition() >= 0 && cats.length() > 0 ? Api.str(cats.optJSONObject(cs.getSelectedItemPosition()), "key") : "other";
                    String pri = ps.getSelectedItemPosition() >= 0 && pris.length() > 0 ? Api.str(pris.optJSONObject(ps.getSelectedItemPosition()), "key") : "normal";
                    JSONObject req = Ui.obj("title", t, "category", cat, "priority", pri, "description", desc.getText().toString().trim());
                    Ui.run(m, () -> Api.postJson("m/api.php?a=it_create", req), r -> { m.toast(Api.str(r, "message")); reload(); });
                })
                .setNegativeButton("Hủy", null).show();
    }

    private static ArrayList<String> labels(JSONArray a) {
        ArrayList<String> out = new ArrayList<>();
        for (int i = 0; a != null && i < a.length(); i++) out.add(Api.str(a.optJSONObject(i), "label"));
        return out;
    }
}
