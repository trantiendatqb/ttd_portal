package vn.ttd.portal;

import android.app.AlertDialog;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.text.Html;
import android.text.method.LinkMovementMethod;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

final class HomeScreen extends Screen {
    private LinearLayout box;

    HomeScreen(MainActivity m) { super(m); }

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
        Ui.run(m, () -> Api.get("m/api.php?a=home"), this::paint);
    }

    private void paint(JSONObject j) {
        box.removeAllViews();
        JSONObject att = j.optJSONObject("att");
        LinearLayout c = Ui.card(m);
        c.addView(Ui.tv(m, "Chấm công hôm nay · " + Ui.date(Api.str(j, "today")), 13, Ui.MUTED, true));
        String in = att == null ? "" : Api.str(att, "in"), out = att == null ? "" : Api.str(att, "out");
        c.addView(Ui.tv(m, "Vào ca: " + (in.isEmpty() ? "--:--" : in) + "     Ra ca: " + (out.isEmpty() ? "--:--" : out), 20, Ui.TEXT, true));
        if (att != null) c.addView(Ui.tv(m, "Ca làm việc " + Api.str(att, "shift_start") + " – " + Api.str(att, "shift_end"), 12, Ui.MUTED, false));
        if (in.isEmpty()) c.addView(Ui.btn(m, "Vào ca", v -> clock("att_in")));
        else if (out.isEmpty()) c.addView(Ui.btn(m, "Ra ca", v -> clock("att_out")));
        else c.addView(Ui.tv(m, "✔ Đã hoàn thành ca hôm nay", 14, Ui.GREEN, true));
        Ui.addCard(box, c);

        JSONArray od = j.optJSONArray("overdue"), tk = j.optJSONArray("tasks");
        LinearLayout t = Ui.card(m);
        t.addView(Ui.tv(m, "Công việc", 13, Ui.MUTED, true));
        int nOd = od == null ? 0 : od.length(), nTk = tk == null ? 0 : tk.length();
        t.addView(Ui.tv(m, nOd + " quá hạn  ·  " + nTk + " việc trong 7 ngày tới", 16, nOd > 0 ? Ui.RED : Ui.TEXT, true));
        Ui.addCard(box, t);

        JSONArray mails = j.optJSONArray("mails");
        LinearLayout mc = Ui.card(m);
        mc.addView(Ui.tv(m, "Thư mới", 13, Ui.MUTED, true));
        if (mails == null || mails.length() == 0) mc.addView(Ui.tv(m, "Không có thư.", 14, Ui.MUTED, false));
        for (int i = 0; mails != null && i < mails.length(); i++) {
            final JSONObject it = mails.optJSONObject(i);
            TextView r = Ui.tv(m, (it.optBoolean("read") ? "" : "● ") + Api.str(it, "sender") + " — " + Api.str(it, "subject"), 14, Ui.TEXT, !it.optBoolean("read"));
            r.setPadding(0, Ui.dp(m, 8), 0, Ui.dp(m, 4));
            r.setMaxLines(2);
            r.setOnClickListener(v -> m.push(new MailDetailScreen(m, it.optInt("id")), "Thư"));
            mc.addView(r);
        }
        Ui.addCard(box, mc);

        JSONArray ns = j.optJSONArray("notices");
        LinearLayout nc = Ui.card(m);
        nc.addView(Ui.tv(m, "Thông báo", 13, Ui.MUTED, true));
        if (ns == null || ns.length() == 0) nc.addView(Ui.tv(m, "Không có thông báo.", 14, Ui.MUTED, false));
        for (int i = 0; ns != null && i < ns.length(); i++) {
            final JSONObject n = ns.optJSONObject(i);
            TextView r = Ui.tv(m, (n.optBoolean("read") ? "" : "● ") + Api.str(n, "emoji") + " " + Api.str(n, "title"), 14, Ui.TEXT, !n.optBoolean("read"));
            r.setPadding(0, Ui.dp(m, 8), 0, Ui.dp(m, 4));
            r.setOnClickListener(v -> NoticesScreen.open(m, n, this::reload));
            nc.addView(r);
        }
        Ui.addCard(box, nc);
    }

    private void clock(String action) {
        Ui.run(m, () -> Api.postJson("m/api.php?a=" + action, new JSONObject()), r -> {
            m.toast(Api.str(r, "message"));
            reload();
        });
    }
}

final class TasksScreen extends Screen {
    private final RowAdapter ad;

    TasksScreen(MainActivity m) { super(m); ad = new RowAdapter(m); }

    @Override View build() {
        ListView lv = new ListView(m);
        lv.setBackgroundColor(Ui.BG);
        lv.setAdapter(ad);
        lv.setDivider(new ColorDrawable(Ui.LINE));
        lv.setDividerHeight(1);
        lv.setOnItemClickListener((p, v, pos, id) -> {
            Row r = ad.rows.get(pos);
            if (r.tag instanceof JSONObject) detail((JSONObject) r.tag);
        });
        return lv;
    }

    @Override void reload() {
        Ui.run(m, () -> Api.get("m/api.php?a=home"), j -> {
            ad.rows.clear();
            add("⚠ Quá hạn", j.optJSONArray("overdue"));
            add("Trong 7 ngày tới", j.optJSONArray("tasks"));
            if (ad.rows.isEmpty()) ad.rows.add(new Row("Không có công việc nào.", ""));
            ad.notifyDataSetChanged();
        });
    }

    private void add(String head, JSONArray a) {
        if (a == null || a.length() == 0) return;
        Row h = new Row(head, "");
        h.bold = true;
        ad.rows.add(h);
        for (int i = 0; i < a.length(); i++) {
            JSONObject t = a.optJSONObject(i);
            Row r = new Row(Api.str(t, "title"), range(t));
            r.extra = status(Api.str(t, "status")) + (Api.str(t, "category").isEmpty() ? "" : "  ·  " + Api.str(t, "category"));
            r.right = prio(Api.str(t, "priority"));
            r.tag = t;
            ad.rows.add(r);
        }
    }

    private String range(JSONObject t) {
        String s = Ui.date(Api.str(t, "start")), e = Ui.date(Api.str(t, "end"));
        String time = Api.str(t, "st").isEmpty() ? "" : "  " + Api.str(t, "st") + (Api.str(t, "et").isEmpty() ? "" : "–" + Api.str(t, "et"));
        return (s.equals(e) ? s : s + " → " + e) + time;
    }

    static String status(String s) {
        switch (s) {
            case "todo": return "Cần làm";
            case "in_progress": return "Đang làm";
            case "completed": return "Hoàn thành";
            case "cancelled": return "Đã hủy";
            default: return s;
        }
    }

    static String prio(String s) {
        switch (s) {
            case "low": return "Thấp";
            case "normal": return "Thường";
            case "high": return "Cao";
            case "urgent": return "Khẩn";
            default: return s;
        }
    }

    private void detail(JSONObject t) {
        StringBuilder sb = new StringBuilder();
        sb.append(range(t)).append('\n').append("Trạng thái: ").append(status(Api.str(t, "status")));
        if (!Api.str(t, "priority").isEmpty()) sb.append("\nƯu tiên: ").append(prio(Api.str(t, "priority")));
        if (!Api.str(t, "category").isEmpty()) sb.append("\nPhân loại: ").append(Api.str(t, "category"));
        if (!Api.str(t, "location").isEmpty()) sb.append("\nĐịa điểm: ").append(Api.str(t, "location"));
        if (!Api.str(t, "assignee").isEmpty()) sb.append("\nNgười thực hiện: ").append(Api.str(t, "assignee"));
        if (!Api.str(t, "creator").isEmpty()) sb.append("\nNgười giao: ").append(Api.str(t, "creator"));
        new AlertDialog.Builder(m).setTitle(Api.str(t, "title")).setMessage(sb.toString()).setPositiveButton("Đóng", null).show();
    }
}

final class MoreScreen extends Screen {
    private final RowAdapter ad;

    MoreScreen(MainActivity m) { super(m); ad = new RowAdapter(m); }

    @Override View build() {
        ListView lv = new ListView(m);
        lv.setBackgroundColor(Ui.BG);
        lv.setAdapter(ad);
        lv.setDivider(new ColorDrawable(Ui.LINE));
        lv.setDividerHeight(1);
        lv.setOnItemClickListener((p, v, pos, id) -> {
            Row r = ad.rows.get(pos);
            if (r.tag == null) return;
            String k = String.valueOf(r.tag);
            if (k.startsWith("href:")) {
                if (!Routes.go(m, r.title.replaceAll("^[^\\p{L}\\p{N}]+", ""), k.substring(5))) m.toast("Chức năng này chưa có trong app.");
                return;
            }
            switch (k) {
                case "cal": m.push(new ModuleScreen(m, "cal", "home", null, null), "Lịch"); break;
                case "dir": m.push(new DirectoryScreen(m), "Danh bạ"); break;
                case "server": new AlertDialog.Builder(m).setTitle("Đổi máy chủ / tài khoản").setMessage("Bạn sẽ được đăng xuất và nhập lại địa chỉ máy chủ.")
                        .setPositiveButton("Tiếp tục", (d, w) -> m.logout()).setNegativeButton("Hủy", null).show(); break;
                case "logout": new AlertDialog.Builder(m).setTitle("Đăng xuất khỏi TTD Portal?")
                        .setPositiveButton("Đăng xuất", (d, w) -> m.logout()).setNegativeButton("Hủy", null).show(); break;
                default: break;
            }
        });
        return lv;
    }

    private Row header(String t) { Row r = new Row(t, ""); r.bold = true; return r; }

    private Row item(String t, String tag) { Row r = new Row("   " + t, ""); r.tag = tag; return r; }

    @Override void reload() {
        // Menu lấy từ máy chủ: cùng mục, cùng phân quyền với thanh trượt của bản web; mọi mục mở màn hình native.
        Ui.run(m, () -> Api.get("m/api.php?a=nav"), j -> {
            ad.rows.clear();
            ad.rows.add(header("TIỆN ÍCH"));
            ad.rows.add(item("📅  Lịch", "cal"));
            ad.rows.add(item("📒  Danh bạ", "dir"));
            org.json.JSONArray secs = j.optJSONArray("sections");
            for (int i = 0; secs != null && i < secs.length(); i++) {
                JSONObject s = secs.optJSONObject(i);
                if (s == null) continue;
                ad.rows.add(header(Api.str(s, "title").toUpperCase()));
                JSONArray its = s.optJSONArray("items");
                for (int k = 0; its != null && k < its.length(); k++) {
                    JSONObject it = its.optJSONObject(k);
                    if (it == null) continue;
                    ad.rows.add(item(Api.str(it, "label"), "href:" + Api.str(it, "href")));
                }
            }
            ad.rows.add(header("TÀI KHOẢN"));
            ad.rows.add(item("👤  Hồ sơ của tôi", "href:profile.php"));
            ad.rows.add(item("🌐  Máy chủ: " + Api.base, "server"));
            ad.rows.add(item("⏻  Đăng xuất", "logout"));
            ad.notifyDataSetChanged();
        });
    }
}

final class NoticesScreen extends Screen {
    private final RowAdapter ad;

    NoticesScreen(MainActivity m) { super(m); ad = new RowAdapter(m); }

    @Override View build() {
        ListView lv = new ListView(m);
        lv.setBackgroundColor(Ui.BG);
        lv.setAdapter(ad);
        lv.setDivider(new ColorDrawable(Ui.LINE));
        lv.setDividerHeight(1);
        lv.setOnItemClickListener((p, v, pos, id) -> {
            Row r = ad.rows.get(pos);
            if (r.tag instanceof JSONObject) open(m, (JSONObject) r.tag, this::reload);
        });
        return lv;
    }

    @Override void reload() {
        Ui.run(m, () -> Api.get("m/api.php?a=notices"), j -> {
            ad.rows.clear();
            JSONArray a = j.optJSONArray("items");
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject n = a.optJSONObject(i);
                Row r = new Row(Api.str(n, "emoji") + " " + Api.str(n, "title"), Api.str(n, "snip"));
                r.extra = Api.str(n, "tag") + (Api.str(n, "author").isEmpty() ? "" : "  ·  " + Api.str(n, "author"));
                r.right = Api.str(n, "time");
                r.bold = !n.optBoolean("read");
                r.tag = n;
                ad.rows.add(r);
            }
            if (ad.rows.isEmpty()) ad.rows.add(new Row("Chưa có thông báo nào.", ""));
            ad.notifyDataSetChanged();
        });
    }

    static void open(final MainActivity m, final JSONObject n, final Runnable after) {
        TextView body = Ui.tv(m, "", 15, Ui.TEXT, false);
        body.setText(Html.fromHtml(Api.str(n, "body").replace("\n", "<br>"), Html.FROM_HTML_MODE_COMPACT));
        body.setMovementMethod(LinkMovementMethod.getInstance());
        body.setPadding(Ui.dp(m, 20), Ui.dp(m, 12), Ui.dp(m, 20), Ui.dp(m, 4));
        ScrollView sv = new ScrollView(m);
        sv.addView(body);
        final boolean needAck = n.optBoolean("ack") && !n.optBoolean("acked");
        AlertDialog.Builder b = new AlertDialog.Builder(m).setTitle(Api.str(n, "emoji") + " " + Api.str(n, "title")).setView(sv);
        if (needAck) b.setPositiveButton("Đã đọc – xác nhận", (d, w) -> mark(m, n, true, after));
        else b.setPositiveButton("Đã xem", (d, w) -> mark(m, n, false, after));
        if (!Api.str(n, "link").isEmpty()) {
            b.setNeutralButton("Mở liên kết", (d, w) -> {
                String l = Api.str(n, "link");
                m.openUrl(l.startsWith("http") ? l : Api.base + "/" + l.replaceFirst("^/+", ""));
            });
        }
        b.setNegativeButton("Đóng", null).show();
    }

    private static void mark(final MainActivity m, JSONObject n, final boolean ack, final Runnable after) {
        final JSONObject req = Ui.obj("id", n.optInt("id"), "ack", ack);
        Ui.run(m, () -> Api.postJson("m/api.php?a=notice_ack", req), r -> after.run());
    }
}
