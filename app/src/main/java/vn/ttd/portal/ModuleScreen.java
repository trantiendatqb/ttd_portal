package vn.ttd.portal;

import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.app.TimePickerDialog;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TableLayout;
import android.widget.TableRow;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Màn hình "module" dựng hoàn toàn bằng giao diện Android gốc từ JSON của m/mod.php (xem web/m/mod/CONTRACT.md).
 * Không mở trang web: dữ liệu lấy qua API, mỗi thao tác ghi gửi POST JSON.
 */
final class ModuleScreen extends Screen {
    private final String mod;
    private String view;
    private final LinkedHashMap<String, String> params = new LinkedHashMap<>();

    private LinearLayout root, tabBar, body;
    private HorizontalScrollView tabScroll;
    private boolean loading = false;

    ModuleScreen(MainActivity m, String mod, String view, JSONObject p, String title) {
        super(m);
        this.mod = mod;
        this.view = view == null || view.isEmpty() ? "home" : view;
        putParams(p);
    }

    private void putParams(JSONObject p) {
        if (p == null) return;
        for (Iterator<String> it = p.keys(); it.hasNext(); ) {
            String k = it.next();
            if (!p.isNull(k)) params.put(k, p.optString(k, ""));
        }
    }

    /* ------------------------------------------------------------- khung */
    @Override View build() {
        root = new LinearLayout(m);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);
        tabScroll = new HorizontalScrollView(m);
        tabScroll.setHorizontalScrollBarEnabled(false);
        tabScroll.setBackgroundColor(Color.WHITE);
        tabScroll.setVisibility(View.GONE);
        tabBar = new LinearLayout(m);
        tabBar.setOrientation(LinearLayout.HORIZONTAL);
        tabScroll.addView(tabBar);
        root.addView(tabScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        ScrollView sv = new ScrollView(m);
        body = new LinearLayout(m);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(0, Ui.dp(m, 6), 0, Ui.dp(m, 24));
        sv.addView(body);
        root.addView(sv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        return root;
    }

    private String query(String v) {
        StringBuilder sb = new StringBuilder("m/mod.php?m=" + enc(mod) + "&v=" + enc(v));
        for (Map.Entry<String, String> e : params.entrySet()) sb.append('&').append(enc(e.getKey())).append('=').append(enc(e.getValue()));
        return sb.toString();
    }

    private static String enc(String s) {
        try { return URLEncoder.encode(s, "UTF-8"); } catch (Exception e) { return s; }
    }

    @Override void reload() {
        if (loading) return;
        loading = true;
        final String v = view;
        Ui.run(m, () -> Api.get(query(v)), j -> { loading = false; render(j); });
        // lỗi mạng: onError hiện thông báo; mở khoá cờ sau 3 giây để cho phép tải lại
        body.postDelayed(() -> loading = false, 3000);
    }

    /* ------------------------------------------------------------- vẽ */
    private void render(JSONObject j) {
        body.removeAllViews();
        JSONArray tabs = j.optJSONArray("tabs");
        tabBar.removeAllViews();
        if (tabs != null && tabs.length() > 1) {
            String active = j.optString("active", view);
            for (int i = 0; i < tabs.length(); i++) {
                JSONObject tb = tabs.optJSONObject(i);
                if (tb == null) continue;
                final String tv = tb.optString("v");
                boolean on = tv.equals(active);
                TextView x = Ui.tv(m, tb.optString("label"), 14, on ? Ui.BLUE : Ui.MUTED, on);
                x.setPadding(Ui.dp(m, 14), Ui.dp(m, 12), Ui.dp(m, 14), Ui.dp(m, 12));
                if (on) x.setBackground(Ui.round(m, 0x1A0F6CBD, 8));
                x.setOnClickListener(v -> { view = tv; reload(); });
                tabBar.addView(x);
            }
            tabScroll.setVisibility(View.VISIBLE);
        } else {
            tabScroll.setVisibility(View.GONE);
        }
        JSONArray blocks = j.optJSONArray("blocks");
        for (int i = 0; blocks != null && i < blocks.length(); i++) {
            JSONObject b = blocks.optJSONObject(i);
            if (b == null) continue;
            try { block(b); } catch (Exception e) { addCard(Ui.tv(m, "Không hiển thị được một khối dữ liệu.", 13, Ui.RED, false)); }
        }
        if (body.getChildCount() == 0) addCard(Ui.tv(m, "Chưa có dữ liệu.", 14, Ui.MUTED, false));
    }

    private void addCard(View card) {
        LinearLayout c = Ui.card(m);
        c.addView(card);
        Ui.addCard(body, c);
    }

    private LinearLayout newCard(String title) {
        LinearLayout c = Ui.card(m);
        if (title != null && !title.isEmpty()) {
            TextView h = Ui.tv(m, title, 15, Ui.TEXT, true);
            h.setPadding(0, 0, 0, Ui.dp(m, 8));
            c.addView(h);
        }
        Ui.addCard(body, c);
        return c;
    }

    private int color(String c) {
        if ("good".equals(c)) return Ui.GREEN;
        if ("bad".equals(c)) return Ui.RED;
        if ("warn".equals(c)) return 0xFFCA5010;
        if ("info".equals(c)) return Ui.BLUE;
        return Ui.TEXT;
    }

    private void block(JSONObject b) {
        String t = b.optString("t");
        switch (t) {
            case "stats": stats(b); break;
            case "list": list(b); break;
            case "table": table(b); break;
            case "kv": kv(b); break;
            case "text": {
                TextView x = Ui.tv(m, b.optString("text"), 14, color(b.optString("c")), false);
                x.setTextIsSelectable(false);
                addCard(x);
                break;
            }
            case "actions": actions(b.optJSONArray("items")); break;
            case "images": images(b); break;
            case "form": form(b); break;
            default: break;
        }
    }

    private void stats(JSONObject b) {
        LinearLayout c = newCard(b.optString("title"));
        JSONArray it = b.optJSONArray("items");
        LinearLayout row = null;
        for (int i = 0; it != null && i < it.length(); i++) {
            JSONObject s = it.optJSONObject(i);
            if (s == null) continue;
            if (row == null || row.getChildCount() == 2) {
                row = new LinearLayout(m);
                row.setOrientation(LinearLayout.HORIZONTAL);
                c.addView(row);
            }
            LinearLayout cell = new LinearLayout(m);
            cell.setOrientation(LinearLayout.VERTICAL);
            cell.setPadding(Ui.dp(m, 10), Ui.dp(m, 8), Ui.dp(m, 10), Ui.dp(m, 8));
            cell.setBackground(Ui.round(m, 0xFFF4F6F9, 10));
            cell.addView(Ui.tv(m, s.optString("l"), 12, Ui.MUTED, false));
            cell.addView(Ui.tv(m, s.optString("v"), 17, color(s.optString("c")), true));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(Ui.dp(m, 3), Ui.dp(m, 3), Ui.dp(m, 3), Ui.dp(m, 3));
            row.addView(cell, lp);
        }
        if (row != null && row.getChildCount() == 1) row.addView(new View(m), new LinearLayout.LayoutParams(0, 1, 1f));
    }

    private void list(JSONObject b) {
        LinearLayout c = newCard(b.optString("title"));
        c.setPadding(Ui.dp(m, 4), Ui.dp(m, 12), Ui.dp(m, 4), Ui.dp(m, 8));
        JSONArray it = b.optJSONArray("items");
        if (it == null || it.length() == 0) {
            TextView e = Ui.tv(m, b.optString("empty", "Chưa có dữ liệu."), 13, Ui.MUTED, false);
            e.setPadding(Ui.dp(m, 10), 0, 0, 0);
            c.addView(e);
            return;
        }
        for (int i = 0; i < it.length(); i++) {
            final JSONObject o = it.optJSONObject(i);
            if (o == null) continue;
            LinearLayout line = new LinearLayout(m);
            line.setOrientation(LinearLayout.VERTICAL);
            line.setPadding(Ui.dp(m, 10), Ui.dp(m, 8), Ui.dp(m, 10), Ui.dp(m, 8));
            LinearLayout top = new LinearLayout(m);
            top.setOrientation(LinearLayout.HORIZONTAL);
            TextView ti = Ui.tv(m, o.optString("title"), 15, Ui.TEXT, true);
            top.addView(ti, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            String right = o.optString("right");
            if (!right.isEmpty()) top.addView(Ui.tv(m, right, 14, color(o.optString("c")), true));
            line.addView(top);
            String sub = o.optString("sub");
            if (!sub.isEmpty()) line.addView(Ui.tv(m, sub, 13, Ui.MUTED, false));
            String meta = o.optString("meta");
            if (!meta.isEmpty()) line.addView(Ui.tv(m, meta, 12, Ui.MUTED, false));
            String badge = o.optString("badge");
            if (!badge.isEmpty()) {
                TextView bd = Ui.tv(m, badge, 11, Color.WHITE, true);
                int col = o.optString("c").isEmpty() ? Ui.BLUE : color(o.optString("c"));
                bd.setBackground(Ui.round(m, col, 8));
                bd.setPadding(Ui.dp(m, 8), Ui.dp(m, 2), Ui.dp(m, 8), Ui.dp(m, 2));
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                lp.topMargin = Ui.dp(m, 4);
                line.addView(bd, lp);
            }
            JSONArray acts = o.optJSONArray("actions");
            if (acts != null && acts.length() > 0) line.addView(actionRow(acts));
            final JSONObject open = o.optJSONObject("open");
            if (open != null) {
                line.setBackgroundResource(android.R.drawable.list_selector_background);
                line.setOnClickListener(v -> openTarget(open, o.optString("title")));
            }
            c.addView(line);
            if (i < it.length() - 1) {
                View d = new View(m);
                d.setBackgroundColor(Ui.LINE);
                c.addView(d, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1));
            }
        }
    }

    private void table(JSONObject b) {
        LinearLayout c = newCard(b.optString("title"));
        HorizontalScrollView hs = new HorizontalScrollView(m);
        TableLayout tl = new TableLayout(m);
        tl.setStretchAllColumns(false);
        JSONArray cols = b.optJSONArray("cols"), rows = b.optJSONArray("rows"), al = b.optJSONArray("align"), ro = b.optJSONArray("row_open");
        if (cols != null) {
            TableRow hr = new TableRow(m);
            for (int i = 0; i < cols.length(); i++) hr.addView(cell(cols.optString(i), true, al, i, Ui.BLUE));
            hr.setBackgroundColor(0xFFEAF2FB);
            tl.addView(hr);
        }
        for (int r = 0; rows != null && r < rows.length(); r++) {
            JSONArray row = rows.optJSONArray(r);
            if (row == null) continue;
            TableRow tr = new TableRow(m);
            for (int i = 0; i < row.length(); i++) tr.addView(cell(row.optString(i), false, al, i, Ui.TEXT));
            if (r % 2 == 1) tr.setBackgroundColor(0xFFF8FAFC);
            final JSONObject op = ro == null ? null : ro.optJSONObject(r);
            if (op != null) tr.setOnClickListener(v -> openTarget(op, ""));
            tl.addView(tr);
        }
        JSONArray total = b.optJSONArray("total");
        if (total != null) {
            TableRow tr = new TableRow(m);
            for (int i = 0; i < total.length(); i++) tr.addView(cell(total.optString(i), true, al, i, Ui.TEXT));
            tr.setBackgroundColor(0xFFEFF2F6);
            tl.addView(tr);
        }
        hs.addView(tl);
        c.addView(hs);
        if (rows == null || rows.length() == 0) c.addView(Ui.tv(m, "Chưa có dữ liệu.", 13, Ui.MUTED, false));
    }

    private TextView cell(String s, boolean bold, JSONArray al, int i, int color) {
        TextView t = Ui.tv(m, s, 13, color, bold);
        t.setPadding(Ui.dp(m, 8), Ui.dp(m, 7), Ui.dp(m, 8), Ui.dp(m, 7));
        if (al != null && "r".equals(al.optString(i))) t.setGravity(Gravity.END);
        return t;
    }

    private void kv(JSONObject b) {
        LinearLayout c = newCard(b.optString("title"));
        JSONArray it = b.optJSONArray("items");
        for (int i = 0; it != null && i < it.length(); i++) {
            JSONObject o = it.optJSONObject(i);
            if (o == null) continue;
            LinearLayout row = new LinearLayout(m);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setPadding(0, Ui.dp(m, 4), 0, Ui.dp(m, 4));
            TextView k = Ui.tv(m, o.optString("k"), 13, Ui.MUTED, false);
            row.addView(k, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 0.42f));
            TextView v = Ui.tv(m, o.optString("v"), 14, Ui.TEXT, false);
            row.addView(v, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 0.58f));
            c.addView(row);
        }
    }

    private void images(JSONObject b) {
        LinearLayout c = newCard(b.optString("title"));
        JSONArray it = b.optJSONArray("items");
        LinearLayout row = null;
        for (int i = 0; it != null && i < it.length(); i++) {
            final JSONObject o = it.optJSONObject(i);
            if (o == null) continue;
            if (row == null || row.getChildCount() == 3) {
                row = new LinearLayout(m);
                row.setOrientation(LinearLayout.HORIZONTAL);
                c.addView(row);
            }
            LinearLayout cell = new LinearLayout(m);
            cell.setOrientation(LinearLayout.VERTICAL);
            final ImageView iv = new ImageView(m);
            iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
            iv.setBackgroundColor(0xFFE3E7EC);
            cell.addView(iv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(m, 100)));
            TextView tt = Ui.tv(m, o.optString("title"), 11, Ui.MUTED, false);
            tt.setMaxLines(2);
            cell.addView(tt);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(Ui.dp(m, 3), Ui.dp(m, 3), Ui.dp(m, 3), Ui.dp(m, 3));
            row.addView(cell, lp);
            final String url = o.optString("url");
            if (!url.isEmpty()) {
                Ui.runQuiet(m, () -> {
                    byte[] data = Api.getBytes(url);
                    BitmapFactory.Options op = new BitmapFactory.Options();
                    op.inSampleSize = 2;
                    return BitmapFactory.decodeByteArray(data, 0, data.length, op);
                }, (Bitmap bm) -> { if (bm != null) iv.setImageBitmap(bm); });
            }
            final JSONObject open = o.optJSONObject("open");
            if (open != null) cell.setOnClickListener(v -> openTarget(open, o.optString("title")));
        }
        if (row != null) while (row.getChildCount() < 3) row.addView(new View(m), new LinearLayout.LayoutParams(0, 1, 1f));
    }

    /* ------------------------------------------------------------- hành động */
    private View actionRow(JSONArray items) {
        LinearLayout wrap = new LinearLayout(m);
        wrap.setOrientation(LinearLayout.VERTICAL);
        LinearLayout row = null;
        int w = 0;
        for (int i = 0; items != null && i < items.length(); i++) {
            final JSONObject a = items.optJSONObject(i);
            if (a == null) continue;
            if (row == null || w >= 2) {
                row = new LinearLayout(m);
                row.setOrientation(LinearLayout.HORIZONTAL);
                wrap.addView(row);
                w = 0;
            }
            android.widget.Button bt = Ui.btn(m, a.optString("label"), v -> runAction(a));
            if (a.optBoolean("danger")) bt.setBackground(Ui.round(m, Ui.RED, 10));
            bt.setTextSize(13);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(Ui.dp(m, 3), Ui.dp(m, 3), Ui.dp(m, 3), Ui.dp(m, 3));
            row.addView(bt, lp);
            w++;
        }
        if (row != null && row.getChildCount() == 1) row.addView(new View(m), new LinearLayout.LayoutParams(0, 1, 1f));
        return wrap;
    }

    private void actions(JSONArray items) {
        if (items == null || items.length() == 0) return;
        LinearLayout c = Ui.card(m);
        c.addView(actionRow(items));
        Ui.addCard(body, c);
    }

    private void runAction(final JSONObject a) { runAction(a, null); }

    private void runAction(final JSONObject a, final JSONObject extra) {
        final String conf = a.optString("confirm");
        Runnable go = () -> {
            String kind = a.optString("kind");
            if ("file".equals(kind)) {
                m.download(Api.base + "/" + a.optString("path"), a.optString("name", "tep"));
            } else if ("post".equals(kind)) {
                post(a.optString("m", mod), a.optString("a"), a.optJSONObject("p"), extra);
            } else {
                JSONObject p = new JSONObject();
                merge(p, a.optJSONObject("p"));
                merge(p, extra);
                openView(a.optString("m", mod), a.optString("v", "home"), p, a.optString("label"));
            }
        };
        if (!conf.isEmpty()) {
            new AlertDialog.Builder(m).setMessage(conf).setPositiveButton("Đồng ý", (d, w) -> go.run()).setNegativeButton("Hủy", null).show();
        } else go.run();
    }

    private static void merge(JSONObject to, JSONObject from) {
        if (from == null) return;
        try {
            for (Iterator<String> it = from.keys(); it.hasNext(); ) { String k = it.next(); to.put(k, from.get(k)); }
        } catch (Exception ignored) { }
    }

    private void openTarget(JSONObject o, String title) {
        openView(o.optString("m", mod), o.optString("v", "home"), o.optJSONObject("p"), title);
    }

    private void openView(String mm, String v, JSONObject p, String title) {
        m.push(new ModuleScreen(m, mm, v, p, null), title == null || title.isEmpty() ? "Chi tiết" : title);
    }

    private void post(final String mm, final String act, final JSONObject p, final JSONObject extra) {
        final JSONObject body = new JSONObject();
        merge(body, p);
        merge(body, extra);
        Ui.run(m, () -> Api.postJson("m/mod.php?m=" + enc(mm) + "&a=" + enc(act), body), r -> {
            String msg = r.optString("msg");
            if (!msg.isEmpty()) m.toast(msg);
            JSONObject op = r.optJSONObject("open");
            if (r.optBoolean("back")) m.pop();
            else if (op != null) openTarget(op, "");
            else reload();
        });
    }

    /* ------------------------------------------------------------- biểu mẫu */
    private interface Getter { String get(); }

    private void form(JSONObject b) {
        LinearLayout c = newCard(b.optString("title"));
        final LinkedHashMap<String, Getter> getters = new LinkedHashMap<>();
        final ArrayList<String> required = new ArrayList<>();
        final ArrayList<String> labels = new ArrayList<>();
        JSONArray fs = b.optJSONArray("fields");
        for (int i = 0; fs != null && i < fs.length(); i++) {
            JSONObject f = fs.optJSONObject(i);
            if (f == null) continue;
            final String k = f.optString("k"), type = f.optString("type", "text"), val = f.optString("value");
            String label = f.optString("label");
            if (f.optBoolean("required")) { required.add(k); labels.add(label); }
            TextView lb = Ui.tv(m, label + (f.optBoolean("required") ? " *" : ""), 12, Ui.MUTED, false);
            lb.setPadding(0, Ui.dp(m, 6), 0, 0);
            if (!"bool".equals(type)) c.addView(lb);
            if ("select".equals(type)) {
                JSONArray op = f.optJSONArray("options");
                final ArrayList<String> vals = new ArrayList<>(), ls = new ArrayList<>();
                int sel = 0;
                for (int j = 0; op != null && j < op.length(); j++) {
                    JSONObject o = op.optJSONObject(j);
                    if (o == null) continue;
                    vals.add(o.optString("v"));
                    ls.add(o.optString("l"));
                    if (o.optString("v").equals(val)) sel = j;
                }
                final Spinner sp = new Spinner(m);
                sp.setAdapter(new ArrayAdapter<>(m, android.R.layout.simple_spinner_dropdown_item, ls));
                sp.setSelection(sel);
                c.addView(sp);
                getters.put(k, () -> vals.isEmpty() ? "" : vals.get(Math.max(0, sp.getSelectedItemPosition())));
            } else if ("bool".equals(type)) {
                final CheckBox cb = new CheckBox(m);
                cb.setText(label);
                cb.setChecked("1".equals(val) || "true".equals(val));
                c.addView(cb);
                getters.put(k, () -> cb.isChecked() ? "1" : "0");
            } else {
                final EditText e = new EditText(m);
                e.setText(val);
                e.setHint(f.optString("hint"));
                e.setBackground(Ui.round(m, 0xFFF4F6F9, 8));
                e.setPadding(Ui.dp(m, 12), Ui.dp(m, 10), Ui.dp(m, 12), Ui.dp(m, 10));
                switch (type) {
                    case "number": e.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL | InputType.TYPE_NUMBER_FLAG_SIGNED); break;
                    case "password": e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD); break;
                    case "email": e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS); break;
                    case "textarea": e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE); e.setMinLines(3); e.setGravity(Gravity.TOP); break;
                    case "date": case "datetime": case "time":
                        e.setFocusable(false);
                        e.setHint(type.equals("date") ? "yyyy-mm-dd" : type.equals("time") ? "hh:mm" : "yyyy-mm-dd hh:mm");
                        e.setOnClickListener(v -> pickDate(e, type));
                        break;
                    default: e.setInputType(InputType.TYPE_CLASS_TEXT); break;
                }
                c.addView(e);
                getters.put(k, () -> e.getText().toString().trim());
            }
        }
        final JSONObject submit = b.optJSONObject("submit");
        if (submit == null) return;
        android.widget.Button go = Ui.btn(m, submit.optString("label", "Gửi"), v -> {
            JSONObject extra = new JSONObject();
            try {
                for (Map.Entry<String, Getter> e : getters.entrySet()) extra.put(e.getKey(), e.getValue().get());
                for (int i = 0; i < required.size(); i++) {
                    if (extra.optString(required.get(i)).isEmpty()) { m.toast("Vui lòng nhập: " + labels.get(i)); return; }
                }
            } catch (Exception ex) { return; }
            boolean sameView = "view".equals(submit.optString("kind")) && submit.optString("m", mod).equals(mod) && submit.optString("v", view).equals(view);
            if (sameView) {
                JSONObject p = new JSONObject();
                merge(p, submit.optJSONObject("p"));
                merge(p, extra);
                params.clear();
                putParams(p);
                reload();
            } else runAction(submit, extra);
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Ui.dp(m, 12);
        c.addView(go, lp);
    }

    private void pickDate(final EditText e, final String type) {
        final Calendar cal = Calendar.getInstance();
        if ("time".equals(type)) { pickTime(e, "", cal); return; }
        new DatePickerDialog(m, (dp, y, mo, d) -> {
            String ds = String.format("%04d-%02d-%02d", y, mo + 1, d);
            if ("date".equals(type)) e.setText(ds); else pickTime(e, ds + " ", cal);
        }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show();
    }

    private void pickTime(final EditText e, final String prefix, Calendar cal) {
        new TimePickerDialog(m, (tp, h, mi) -> e.setText(prefix + String.format("%02d:%02d", h, mi)),
                cal.get(Calendar.HOUR_OF_DAY), cal.get(Calendar.MINUTE), true).show();
    }
}
