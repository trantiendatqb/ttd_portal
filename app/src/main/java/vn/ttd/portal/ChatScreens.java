package vn.ttd.portal;

import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;

/** Danh sách hội thoại: nhóm (Team) + tin nhắn riêng. */
final class ChatScreen extends Screen {
    private final RowAdapter ad;
    private final ArrayList<Row> groups = new ArrayList<>(), dms = new ArrayList<>();

    ChatScreen(MainActivity m) { super(m); ad = new RowAdapter(m); }

    @Override View build() {
        LinearLayout root = new LinearLayout(m);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);
        TextView nw = Ui.tv(m, "✎ Tin nhắn mới", 15, Ui.BLUE, true);
        nw.setBackgroundColor(Color.WHITE);
        nw.setPadding(Ui.dp(m, 16), Ui.dp(m, 12), Ui.dp(m, 16), Ui.dp(m, 12));
        nw.setOnClickListener(v -> m.pickUsers(true, list -> {
            if (!list.isEmpty()) {
                JSONObject u = list.get(0);
                m.push(new ThreadScreen(m, false, u.optInt("id"), Api.str(u, "name")), Api.str(u, "name"));
            }
        }));
        root.addView(nw);
        ListView lv = new ListView(m);
        lv.setAdapter(ad);
        lv.setDivider(new ColorDrawable(Ui.LINE));
        lv.setDividerHeight(1);
        lv.setOnItemClickListener((p, v, pos, id) -> {
            Row r = ad.rows.get(pos);
            if (r.tag instanceof JSONObject) {
                JSONObject t = (JSONObject) r.tag;
                m.push(new ThreadScreen(m, t.optBoolean("team"), t.optInt("id"), Api.str(t, "name")), Api.str(t, "name"));
            }
        });
        root.addView(lv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        return root;
    }

    @Override void reload() {
        Ui.run(m, () -> Api.get("teams.php?chat_api=1&list=1"), j -> {
            groups.clear();
            JSONArray a = j.optJSONArray("teams");
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject t = a.optJSONObject(i);
                Row r = new Row("👥 " + Api.str(t, "name"), lastGroup(t));
                r.badge = t.optInt("unread");
                r.bold = r.badge > 0;
                r.avatar = Api.str(t, "name");
                r.tag = Ui.obj("team", true, "id", t.optInt("id"), "name", Api.str(t, "name"));
                groups.add(r);
            }
            merge();
        });
        Ui.run(m, () -> Api.get("teams.php?chat_api=1&dm=list"), j -> {
            dms.clear();
            JSONArray a = j.optJSONArray("convs");
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject c = a.optJSONObject(i);
                JSONObject peer = c.optJSONObject("peer");
                String name = Api.str(peer, "name");
                String last = c.optBoolean("last_recalled") ? "Tin nhắn đã thu hồi" : Api.str(c, "last_body");
                Row r = new Row(name, (c.optBoolean("last_mine") ? "Bạn: " : "") + last);
                r.right = Ui.shortTime(Api.str(c, "last_at"));
                r.badge = c.optInt("unread");
                r.bold = r.badge > 0;
                r.avatar = name;
                r.tag = Ui.obj("team", false, "id", peer == null ? 0 : peer.optInt("id"), "name", name);
                dms.add(r);
            }
            merge();
        });
    }

    private String lastGroup(JSONObject t) {
        String b = Api.str(t, "last_body");
        if (b.isEmpty()) return "Chưa có tin nhắn";
        String who = Api.str(t, "last_sender_name");
        return (who.isEmpty() ? "" : who + ": ") + b;
    }

    private void merge() {
        ad.rows.clear();
        ad.rows.addAll(groups);
        ad.rows.addAll(dms);
        if (ad.rows.isEmpty()) ad.rows.add(new Row("Chưa có cuộc trò chuyện nào.", "Bấm “Tin nhắn mới” để bắt đầu."));
        ad.notifyDataSetChanged();
    }
}

/** Khung chat: nhóm (team) hoặc tin nhắn riêng (dm). Tự hỏi tin mới mỗi 3 giây khi đang mở. */
final class ThreadScreen extends Screen {
    private final boolean team;
    private final int id;
    private final ArrayList<JSONObject> msgs = new ArrayList<>();
    private final Handler h = new Handler(Looper.getMainLooper());
    private BaseAdapter ad;
    private ListView lv;
    private EditText input;
    private int lastId = 0;
    private boolean active = false;
    private boolean fetching = false;

    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (!active) return;
            fetchNew();
            h.postDelayed(this, 3000);
        }
    };

    ThreadScreen(MainActivity m, boolean team, int id, String name) {
        super(m);
        this.team = team;
        this.id = id;
    }

    @Override View build() {
        LinearLayout root = new LinearLayout(m);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BG);

        lv = new ListView(m);
        lv.setDivider(null);
        lv.setTranscriptMode(ListView.TRANSCRIPT_MODE_NORMAL);
        ad = new BaseAdapter() {
            @Override public int getCount() { return msgs.size(); }
            @Override public Object getItem(int i) { return msgs.get(i); }
            @Override public long getItemId(int i) { return i; }
            @Override public View getView(int i, View cv, ViewGroup parent) { return bubble(msgs.get(i)); }
        };
        lv.setAdapter(ad);
        root.addView(lv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout bar = new LinearLayout(m);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.WHITE);
        bar.setPadding(Ui.dp(m, 8), Ui.dp(m, 6), Ui.dp(m, 8), Ui.dp(m, 6));
        input = new EditText(m);
        input.setHint("Nhập tin nhắn…");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setMaxLines(4);
        bar.addView(input, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView send = Ui.tv(m, "Gửi", 16, Ui.BLUE, true);
        send.setPadding(Ui.dp(m, 14), Ui.dp(m, 10), Ui.dp(m, 14), Ui.dp(m, 10));
        send.setOnClickListener(v -> send());
        bar.addView(send);
        root.addView(bar);
        return root;
    }

    private View bubble(JSONObject j) {
        boolean mine = j.optBoolean("is_mine");
        LinearLayout wrap = new LinearLayout(m);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setGravity(mine ? Gravity.END : Gravity.START);
        wrap.setPadding(Ui.dp(m, 10), Ui.dp(m, 3), Ui.dp(m, 10), Ui.dp(m, 3));
        if (team && !mine) {
            wrap.addView(Ui.tv(m, Api.str(j, "sender_name"), 11, Ui.MUTED, true));
        }
        boolean recalled = j.optBoolean("recalled");
        TextView t = Ui.tv(m, recalled ? "Tin nhắn đã thu hồi" : Api.str(j, "body"), 15, mine ? Color.WHITE : Ui.TEXT, false);
        if (recalled) t.setTypeface(null, Typeface.ITALIC);
        t.setBackground(Ui.round(m, mine ? Ui.BLUE : Color.WHITE, 14));
        t.setPadding(Ui.dp(m, 12), Ui.dp(m, 8), Ui.dp(m, 12), Ui.dp(m, 8));
        t.setMaxWidth(Ui.dp(m, 290));
        t.setTextIsSelectable(false);
        wrap.addView(t);
        wrap.addView(Ui.tv(m, Ui.shortTime(Api.str(j, "created_at")), 10, Ui.MUTED, false));
        return wrap;
    }

    @Override void reload() {
        msgs.clear();
        lastId = 0;
        String path = team ? "m/api.php?a=team_tail&team_id=" + id : "teams.php?chat_api=1&dm=fetch&peer_id=" + id + "&after_id=0";
        Ui.run(m, () -> Api.get(path), j -> {
            add(j.optJSONArray("messages"));
            ad.notifyDataSetChanged();
            lv.setSelection(Math.max(0, msgs.size() - 1));
            active = true;
            h.removeCallbacks(poll);
            h.postDelayed(poll, 3000);
        });
    }

    @Override void stop() {
        active = false;
        h.removeCallbacks(poll);
    }

    private void add(JSONArray a) {
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            int mid = o.optInt("id");
            if (mid > lastId) { msgs.add(o); lastId = mid; }
        }
    }

    private void fetchNew() {
        if (fetching) return;
        fetching = true;
        final int after = lastId;
        String path = team ? "teams.php?chat_api=1&team_id=" + id + "&after_id=" + after : "teams.php?chat_api=1&dm=fetch&peer_id=" + id + "&after_id=" + after;
        Ui.runQuiet(m, () -> Api.get(path), j -> {
            fetching = false;
            int before = msgs.size();
            add(j.optJSONArray("messages"));
            if (msgs.size() != before) {
                ad.notifyDataSetChanged();
                lv.setSelection(msgs.size() - 1);
            }
        });
        // nếu lỗi mạng thì lần hỏi sau (3 giây nữa) vẫn chạy
        h.postDelayed(() -> fetching = false, 8000);
    }

    private void send() {
        final String body = input.getText().toString().trim();
        if (body.isEmpty()) return;
        input.setText("");
        final LinkedHashMap<String, String> f = new LinkedHashMap<>();
        f.put("chat_api", "1");
        f.put("body", body);
        if (team) { f.put("team_id", String.valueOf(id)); f.put("action", "send"); }
        else { f.put("dm", "send"); f.put("peer_id", String.valueOf(id)); }
        Ui.run(m, () -> Api.postForm("teams.php", f), r -> { fetching = false; fetchNew(); });
    }
}
