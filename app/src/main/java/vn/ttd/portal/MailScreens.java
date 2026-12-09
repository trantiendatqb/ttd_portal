package vn.ttd.portal;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.text.Html;
import android.text.InputType;
import android.text.method.LinkMovementMethod;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;

final class MailScreen extends Screen {
    private static final String[][] BOXES = {{"inbox", "Hộp thư đến"}, {"starred", "Gắn sao"}, {"sent", "Đã gửi"}, {"archive", "Lưu trữ"}, {"trash", "Thùng rác"}};
    private String box = "inbox";
    private int offset = 0;
    private final RowAdapter ad;
    private final TextView[] chips = new TextView[BOXES.length];

    MailScreen(MainActivity m) { super(m); ad = new RowAdapter(m); }

    @Override View build() {
        LinearLayout root = new LinearLayout(m);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);

        LinearLayout bar = new LinearLayout(m);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.WHITE);
        HorizontalScrollView hs = new HorizontalScrollView(m);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(m);
        row.setOrientation(LinearLayout.HORIZONTAL);
        for (int i = 0; i < BOXES.length; i++) {
            final int idx = i;
            TextView c = Ui.tv(m, BOXES[i][1], 14, Ui.MUTED, false);
            c.setPadding(Ui.dp(m, 12), Ui.dp(m, 12), Ui.dp(m, 12), Ui.dp(m, 12));
            c.setOnClickListener(v -> { box = BOXES[idx][0]; paintChips(); load(true); });
            chips[i] = c;
            row.addView(c);
        }
        hs.addView(row);
        bar.addView(hs, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView compose = Ui.tv(m, "✎ Soạn", 15, Ui.BLUE, true);
        compose.setPadding(Ui.dp(m, 14), Ui.dp(m, 12), Ui.dp(m, 14), Ui.dp(m, 12));
        compose.setOnClickListener(v -> m.push(new ComposeScreen(m, null), "Soạn thư"));
        bar.addView(compose);
        root.addView(bar);

        ListView lv = new ListView(m);
        lv.setAdapter(ad);
        lv.setDivider(new ColorDrawable(Ui.LINE));
        lv.setDividerHeight(1);
        lv.setOnItemClickListener((p, v, pos, id) -> {
            Row r = ad.rows.get(pos);
            if ("more".equals(r.tag)) load(false);
            else if (r.tag instanceof JSONObject) m.push(new MailDetailScreen(m, ((JSONObject) r.tag).optInt("id")), "Thư");
        });
        root.addView(lv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        paintChips();
        return root;
    }

    private void paintChips() {
        for (int i = 0; i < BOXES.length; i++) {
            boolean on = BOXES[i][0].equals(box);
            chips[i].setTextColor(on ? Ui.BLUE : Ui.MUTED);
            chips[i].setTypeface(null, on ? android.graphics.Typeface.BOLD : android.graphics.Typeface.NORMAL);
        }
    }

    @Override void reload() { load(true); }

    private void load(final boolean reset) {
        if (reset) offset = 0;
        final int off = offset;
        final String b = box;
        Ui.run(m, () -> Api.get("m/api.php?a=mail_list&box=" + b + "&offset=" + off), j -> {
            if (off == 0) ad.rows.clear();
            else if (!ad.rows.isEmpty()) ad.rows.remove(ad.rows.size() - 1);
            JSONArray a = j.optJSONArray("items");
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject it = a.optJSONObject(i);
                boolean sent = b.equals("sent");
                String who = sent ? "Đến: " + Api.str(it, "to") : Api.str(it, "sender");
                Row r = new Row(who, (it.optBoolean("star") ? "★ " : "") + Api.str(it, "subject"));
                r.extra = Api.str(it, "preview");
                r.right = Ui.shortTime(Api.str(it, "at"));
                r.bold = it.optBoolean("unread");
                r.avatar = sent ? Api.str(it, "to") : Api.str(it, "sender");
                r.tag = it;
                ad.rows.add(r);
            }
            if (ad.rows.isEmpty()) ad.rows.add(new Row("Không có thư nào.", ""));
            if (j.optBoolean("more")) {
                Row mr = new Row("Tải thêm…", "");
                mr.tag = "more";
                ad.rows.add(mr);
            }
            offset = j.optInt("next", off + 25);
            ad.notifyDataSetChanged();
        });
    }
}

final class MailDetailScreen extends Screen {
    private final int id;
    private LinearLayout box;
    private JSONObject mail;

    MailDetailScreen(MainActivity m, int id) { super(m); this.id = id; }

    @Override View build() {
        ScrollView sv = new ScrollView(m);
        sv.setBackgroundColor(Ui.BG);
        box = new LinearLayout(m);
        box.setOrientation(LinearLayout.VERTICAL);
        sv.addView(box);
        return sv;
    }

    @Override void reload() {
        Ui.run(m, () -> Api.get("m/api.php?a=mail_get&id=" + id), j -> { mail = j.optJSONObject("mail"); paint(); });
    }

    private void paint() {
        box.removeAllViews();
        if (mail == null) return;
        LinearLayout c = Ui.card(m);
        c.addView(Ui.tv(m, Api.str(mail, "subject"), 18, Ui.TEXT, true));
        c.addView(Ui.tv(m, Api.str(mail, "sender") + "  ·  " + Ui.shortTime(Api.str(mail, "at")), 13, Ui.MUTED, false));
        StringBuilder to = new StringBuilder();
        JSONArray rec = mail.optJSONArray("recipients");
        for (int i = 0; rec != null && i < rec.length(); i++) {
            JSONObject r = rec.optJSONObject(i);
            if (to.length() > 0) to.append(", ");
            to.append(Api.str(r, "type").equals("cc") ? "Cc: " : "").append(Api.str(r, "name"));
        }
        if (to.length() > 0) c.addView(Ui.tv(m, "Đến: " + to, 13, Ui.MUTED, false));
        Ui.addCard(box, c);

        LinearLayout actions = new LinearLayout(m);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.addView(act("↩ Trả lời", v -> m.push(new ComposeScreen(m, mail), "Trả lời")));
        actions.addView(act(mail.optBoolean("star") ? "★ Bỏ sao" : "☆ Gắn sao", v -> flag(mail.optBoolean("star") ? "unstar" : "star", false)));
        actions.addView(act("Lưu trữ", v -> flag("archive", true)));
        actions.addView(act("Xóa", v -> flag("trash", true)));
        LinearLayout.LayoutParams alp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        alp.setMargins(Ui.dp(m, 8), 0, Ui.dp(m, 8), 0);
        box.addView(actions, alp);

        LinearLayout body = Ui.card(m);
        TextView t = Ui.tv(m, "", 15, Ui.TEXT, false);
        t.setText(Html.fromHtml(Api.str(mail, "html"), Html.FROM_HTML_MODE_COMPACT));
        t.setMovementMethod(LinkMovementMethod.getInstance());
        t.setTextIsSelectable(true);
        body.addView(t);
        Ui.addCard(box, body);

        JSONArray att = mail.optJSONArray("attachments");
        if (att != null && att.length() > 0) {
            LinearLayout ac = Ui.card(m);
            ac.addView(Ui.tv(m, "Tệp đính kèm", 14, Ui.MUTED, true));
            for (int i = 0; i < att.length(); i++) {
                final JSONObject a = att.optJSONObject(i);
                TextView at = Ui.tv(m, "📎 " + Api.str(a, "name") + "  (" + Math.max(1, a.optInt("size") / 1024) + " KB)", 14, Ui.BLUE, false);
                at.setPadding(0, Ui.dp(m, 8), 0, Ui.dp(m, 4));
                at.setOnClickListener(v -> m.download(Api.base + "/download.php?id=" + a.optInt("id"), Api.str(a, "name")));
                ac.addView(at);
            }
            Ui.addCard(box, ac);
        }
    }

    private View act(String t, View.OnClickListener l) {
        TextView b = Ui.tv(m, t, 13, Ui.BLUE, true);
        b.setGravity(Gravity.CENTER);
        b.setBackground(Ui.round(m, Color.WHITE, 10));
        b.setPadding(Ui.dp(m, 4), Ui.dp(m, 10), Ui.dp(m, 4), Ui.dp(m, 10));
        b.setOnClickListener(l);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        lp.setMargins(Ui.dp(m, 3), Ui.dp(m, 4), Ui.dp(m, 3), Ui.dp(m, 4));
        b.setLayoutParams(lp);
        return b;
    }

    private void flag(final String op, final boolean leave) {
        final int rrid = mail.optInt("rrid");
        Ui.run(m, () -> Api.postJson("m/api.php?a=mail_flag", Ui.obj("rrid", rrid, "op", op)), r -> {
            if (leave) m.pop(); else reload();
        });
    }
}

final class ComposeScreen extends Screen {
    private final JSONObject reply;
    private final ArrayList<JSONObject> to = new ArrayList<>();
    private TextView toTv;
    private EditText subj, body;

    ComposeScreen(MainActivity m, JSONObject reply) {
        super(m);
        this.reply = reply;
        if (reply != null) to.add(Ui.obj("id", reply.optInt("sender_id"), "name", Api.str(reply, "sender")));
    }

    ComposeScreen with(JSONObject u) { to.add(u); return this; }

    @Override View build() {
        ScrollView sv = new ScrollView(m);
        sv.setBackgroundColor(Ui.BG);
        LinearLayout l = new LinearLayout(m);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setPadding(Ui.dp(m, 12), Ui.dp(m, 12), Ui.dp(m, 12), Ui.dp(m, 12));

        toTv = Ui.tv(m, "", 15, Ui.BLUE, false);
        toTv.setBackground(Ui.round(m, Color.WHITE, 10));
        toTv.setPadding(Ui.dp(m, 14), Ui.dp(m, 14), Ui.dp(m, 14), Ui.dp(m, 14));
        toTv.setOnClickListener(v -> m.pickUsers(false, list -> { to.clear(); to.addAll(list); paintTo(); }));
        l.addView(toTv, lp());
        paintTo();

        subj = new EditText(m);
        subj.setHint("Tiêu đề");
        subj.setSingleLine(true);
        subj.setBackground(Ui.round(m, Color.WHITE, 10));
        subj.setPadding(Ui.dp(m, 14), Ui.dp(m, 12), Ui.dp(m, 14), Ui.dp(m, 12));
        if (reply != null) {
            String s = Api.str(reply, "subject");
            subj.setText(s.toLowerCase().startsWith("re:") ? s : "Re: " + s);
        }
        l.addView(subj, lp());

        body = new EditText(m);
        body.setHint("Nội dung thư");
        body.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        body.setMinLines(8);
        body.setGravity(Gravity.TOP);
        body.setBackground(Ui.round(m, Color.WHITE, 10));
        body.setPadding(Ui.dp(m, 14), Ui.dp(m, 12), Ui.dp(m, 14), Ui.dp(m, 12));
        l.addView(body, lp());

        l.addView(Ui.btn(m, "Gửi thư", v -> send()), lp());
        sv.addView(l);
        return sv;
    }

    private LinearLayout.LayoutParams lp() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.bottomMargin = Ui.dp(m, 10);
        return p;
    }

    private void paintTo() {
        if (to.isEmpty()) { toTv.setText("Đến: chạm để chọn người nhận"); return; }
        StringBuilder sb = new StringBuilder("Đến: ");
        for (int i = 0; i < to.size(); i++) { if (i > 0) sb.append(", "); sb.append(Api.str(to.get(i), "name")); }
        toTv.setText(sb.toString());
    }

    private void send() {
        final String s = subj.getText().toString().trim(), b = body.getText().toString().trim();
        if (to.isEmpty()) { m.toast("Chọn ít nhất một người nhận."); return; }
        if (s.isEmpty()) { m.toast("Vui lòng nhập tiêu đề."); return; }
        if (b.isEmpty()) { m.toast("Nội dung thư đang trống."); return; }
        JSONArray ids = new JSONArray();
        for (JSONObject u : to) ids.put(u.optInt("id"));
        final JSONObject req = Ui.obj("subject", s, "body", b, "to", ids);
        if (reply != null) try { req.put("parent_id", reply.optInt("id")); } catch (Exception ignored) { }
        Ui.run(m, () -> Api.postJson("m/api.php?a=mail_send", req), r -> { m.toast("Đã gửi thư."); m.pop(); });
    }
}
