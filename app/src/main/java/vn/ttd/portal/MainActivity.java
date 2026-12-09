package vn.ttd.portal;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.widget.ArrayAdapter;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;

public class MainActivity extends Activity {
    static volatile boolean foreground = false;

    private final Handler h = new Handler(Looper.getMainLooper());
    private LinearLayout shell;
    private FrameLayout content;
    private TextView titleTv, backTv;
    private final TextView[] tabs = new TextView[5];
    private final String[] tabNames = {"Trang chủ", "Thư", "Chat", "Việc", "Thêm"};
    private final String[] tabIcons = {"🏠", "✉️", "💬", "✅", "☰"};
    private final int[] tabBadge = new int[5];
    private final ArrayList<Screen> stack = new ArrayList<>();
    private final ArrayList<String> titles = new ArrayList<>();
    private int curTab = 0;
    private boolean inMain = false;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Ui.BLUE);
        Api.init(this);
        if (Api.hasSession()) buildMain(); else showLogin(null);
    }

    /* ----------------------------------------------------------- đăng nhập */
    void showLogin(String msg) {
        inMain = false;
        h.removeCallbacks(tick);
        for (Screen s : stack) s.stop();
        stack.clear();
        titles.clear();

        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(Ui.BG);
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setPadding(Ui.dp(this, 24), Ui.dp(this, 48), Ui.dp(this, 24), Ui.dp(this, 24));
        l.addView(Ui.tv(this, "TTD Portal", 28, Ui.BLUE, true));
        l.addView(Ui.tv(this, "Đăng nhập để đồng bộ thư, việc, chat, chấm công…", 14, Ui.MUTED, false));
        l.addView(Ui.space(this, 24));

        final EditText server = field("Địa chỉ máy chủ", InputType.TYPE_TEXT_VARIATION_URI);
        server.setText(Api.base.isEmpty() ? "http://ttdn.unaux.com" : Api.base);
        final EditText user = field("Tên đăng nhập / email", InputType.TYPE_CLASS_TEXT);
        user.setText(getSharedPreferences("ttd", MODE_PRIVATE).getString("user", ""));
        final EditText pass = field("Mật khẩu", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        l.addView(server);
        l.addView(user);
        l.addView(pass);
        final TextView err = Ui.tv(this, msg == null ? "" : msg, 13, Ui.RED, false);
        err.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 8));
        l.addView(err);
        final TextView[] btnRef = new TextView[1];
        android.widget.Button go = Ui.btn(this, "Đăng nhập", v -> {
            final String nb = Api.normalize(server.getText().toString());
            final String u = user.getText().toString().trim();
            final String p = pass.getText().toString();
            if (nb.isEmpty() || Uri.parse(nb).getHost() == null) { err.setText("Địa chỉ máy chủ không hợp lệ."); return; }
            if (u.isEmpty() || p.isEmpty()) { err.setText("Nhập tên đăng nhập và mật khẩu."); return; }
            Api.setBase(nb);
            getSharedPreferences("ttd", MODE_PRIVATE).edit().putString("user", u).apply();
            err.setText("Đang đăng nhập…");
            err.setTextColor(Ui.MUTED);
            btnRef[0].setEnabled(false);
            Ui.run(this, () -> { Api.login(u, p); return true; }, ok -> buildMain());
            // lỗi được xử lý ở onError (hiển thị trên màn đăng nhập)
        });
        btnRef[0] = go;
        l.addView(go);
        sv.addView(l);
        setContentView(sv);
    }

    private EditText field(String hint, int type) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setSingleLine(true);
        e.setInputType(type);
        e.setBackground(Ui.round(this, Color.WHITE, 10));
        e.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = Ui.dp(this, 10);
        e.setLayoutParams(lp);
        return e;
    }

    /* ----------------------------------------------------------- khung chính */
    /** Lấy giao diện (màu) đang áp dụng ở web trước khi dựng màn hình chính. */
    private void buildMain() {
        new Thread(() -> {
            try { ThemeKit.load(this); } catch (Exception ignored) { }
            runOnUiThread(this::buildMain0);
        }).start();
    }

    private void buildMain0() {
        getWindow().setStatusBarColor(Ui.BLUE);
        inMain = true;
        shell = new LinearLayout(this);
        shell.setOrientation(LinearLayout.VERTICAL);
        shell.setBackground(ThemeKit.background());

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setBackground(ThemeKit.bar());
        top.setPadding(Ui.dp(this, 6), Ui.dp(this, 8), Ui.dp(this, 6), Ui.dp(this, 8));
        backTv = Ui.tv(this, "‹", 28, Color.WHITE, true);
        backTv.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        backTv.setOnClickListener(v -> pop());
        top.addView(backTv);
        if (ThemeKit.logo != null) {
            android.widget.ImageView lg = new android.widget.ImageView(this);
            lg.setImageBitmap(ThemeKit.logo);
            lg.setAdjustViewBounds(true);
            top.addView(lg, new LinearLayout.LayoutParams(Ui.dp(this, 52), Ui.dp(this, 30)));
        }
        titleTv = Ui.tv(this, "TTD Portal", 18, Color.WHITE, true);
        top.addView(titleTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView refresh = Ui.tv(this, "⟳", 24, Color.WHITE, true);
        refresh.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 14), 0);
        refresh.setOnClickListener(v -> { if (!stack.isEmpty()) stack.get(stack.size() - 1).reload(); });
        top.addView(refresh);
        shell.addView(top);
        if (!ThemeKit.banner.isEmpty()) {
            TextView bn = Ui.tv(this, ThemeKit.banner.replace("{year}", String.valueOf(java.util.Calendar.getInstance().get(java.util.Calendar.YEAR))), 13, Color.WHITE, true);
            bn.setSingleLine(true);
            bn.setEllipsize(android.text.TextUtils.TruncateAt.MARQUEE);
            bn.setMarqueeRepeatLimit(-1);
            bn.setSelected(true);
            bn.setBackgroundColor(ThemeKit.accent == 0 ? Ui.BLUE : (ThemeKit.accent & 0x00FFFFFF) | 0xE6000000);
            bn.setTextColor(0xFF3A2200);
            bn.setPadding(Ui.dp(this, 12), Ui.dp(this, 5), Ui.dp(this, 12), Ui.dp(this, 5));
            shell.addView(bn);
        }

        content = new FrameLayout(this);
        shell.addView(content, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout nav = new LinearLayout(this);
        nav.setOrientation(LinearLayout.HORIZONTAL);
        nav.setBackgroundColor(0xF2FFFFFF);
        for (int i = 0; i < 5; i++) {
            final int idx = i;
            TextView t = Ui.tv(this, "", 11, Ui.MUTED, false);
            t.setGravity(Gravity.CENTER);
            t.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 8));
            t.setOnClickListener(v -> setTab(idx));
            tabs[i] = t;
            nav.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        shell.addView(nav);
        FrameLayout rootFx = new FrameLayout(this);
        rootFx.addView(shell, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (ThemeKit.fx != null && !"none".equals(ThemeKit.fx.optString("mode", "none"))) {
            rootFx.addView(new ThemeKit.FxView(this, ThemeKit.fx), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        setContentView(rootFx);

        setTab(0);
        scheduleSync();
        askNotifPermission();
    }

    void setTab(int i) {
        curTab = i;
        Screen s;
        switch (i) {
            case 1: s = new MailScreen(this); break;
            case 2: s = new ChatScreen(this); break;
            case 3: s = new TasksScreen(this); break;
            case 4: s = new MoreScreen(this); break;
            default: s = new HomeScreen(this); break;
        }
        for (Screen o : stack) o.stop();
        stack.clear();
        titles.clear();
        push(s, tabNames[i]);
        paintTabs();
    }

    void push(Screen s, String title) {
        if (!stack.isEmpty()) stack.get(stack.size() - 1).stop();
        stack.add(s);
        titles.add(title);
        showTop();
        s.reload();
    }

    void pop() {
        if (stack.size() <= 1) return;
        stack.remove(stack.size() - 1).stop();
        titles.remove(titles.size() - 1);
        showTop();
        stack.get(stack.size() - 1).reload();
    }

    private void showTop() {
        Screen s = stack.get(stack.size() - 1);
        content.removeAllViews();
        content.addView(s.view(), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        titleTv.setText(titles.get(titles.size() - 1));
        backTv.setVisibility(stack.size() > 1 ? View.VISIBLE : View.GONE);
        if (stack.size() <= 1) titleTv.setPadding(Ui.dp(this, 12), 0, 0, 0); else titleTv.setPadding(0, 0, 0, 0);
    }

    private void paintTabs() {
        for (int i = 0; i < 5; i++) {
            String label = tabIcons[i] + "\n" + tabNames[i] + (tabBadge[i] > 0 ? "  ●" + tabBadge[i] : "");
            tabs[i].setText(label);
            tabs[i].setTextColor(i == curTab ? Ui.BLUE : Ui.MUTED);
            tabs[i].setTypeface(null, i == curTab ? android.graphics.Typeface.BOLD : android.graphics.Typeface.NORMAL);
        }
    }

    /* ----------------------------------------------------------- đồng bộ khi đang mở app */
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!inMain) return;
            Ui.runQuiet(MainActivity.this, () -> Api.get("m/api.php?a=sync"), j -> {
                JSONObject b = j.optJSONObject("badges");
                if (b != null) {
                    tabBadge[1] = b.optInt("mail");
                    tabBadge[2] = b.optInt("chat");
                    tabBadge[3] = b.optInt("task");
                    tabBadge[4] = b.optInt("notice");
                    paintTabs();
                }
            });
            h.postDelayed(this, 10000);
        }
    };

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        if (inMain) { h.removeCallbacks(tick); h.post(tick); }
    }

    @Override protected void onPause() {
        foreground = false;
        h.removeCallbacks(tick);
        Api.saveCookies();
        super.onPause();
    }

    @Override public void onBackPressed() {
        if (inMain && stack.size() > 1) pop();
        else if (inMain && curTab != 0) setTab(0);
        else super.onBackPressed();
    }

    /* ----------------------------------------------------------- tiện ích dùng chung */
    void onError(Exception e) {
        if (e instanceof Api.AuthException) {
            showLogin(inMain ? "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại." : e.getMessage());
        } else if (!inMain) {
            showLogin(e.getMessage());
        } else {
            toast(e.getMessage() == null ? "Có lỗi xảy ra." : e.getMessage());
        }
    }

    void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }

    void logout() {
        Ui.run(this, () -> { Api.logout(); return true; }, ok -> showLogin(null));
    }

    private void scheduleSync() {
        JobScheduler js = (JobScheduler) getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null || js.getPendingJob(1) != null) return;
        js.schedule(new JobInfo.Builder(1, new ComponentName(this, SyncJobService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60 * 1000L).setPersisted(true).build());
    }

    private void askNotifPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                && !getSharedPreferences("ttd", MODE_PRIVATE).getBoolean("askedNotif", false)) {
            getSharedPreferences("ttd", MODE_PRIVATE).edit().putBoolean("askedNotif", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 3);
        }
    }

    interface Picked { void ok(ArrayList<JSONObject> users); }

    /** Hộp chọn người (từ danh bạ). single = true: chọn một người. */
    void pickUsers(final boolean single, final Picked cb) {
        Ui.run(this, () -> Api.get("m/api.php?a=directory"), j -> {
            final JSONArray arr = j.optJSONArray("items");
            final ArrayList<JSONObject> all = new ArrayList<>();
            for (int i = 0; arr != null && i < arr.length(); i++) all.add(arr.optJSONObject(i));
            final ArrayList<JSONObject> shown = new ArrayList<>(all);
            final Set<Integer> sel = new HashSet<>();

            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setPadding(Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 16), 0);
            final EditText q = new EditText(this);
            q.setHint("Tìm theo tên, phòng ban…");
            q.setSingleLine(true);
            box.addView(q);
            final ListView lv = new ListView(this);
            lv.setChoiceMode(single ? ListView.CHOICE_MODE_SINGLE : ListView.CHOICE_MODE_MULTIPLE);
            box.addView(lv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 360)));

            final Runnable fill = () -> {
                ArrayList<String> labels = new ArrayList<>();
                for (JSONObject u : shown) labels.add(Api.str(u, "name") + (Api.str(u, "department").isEmpty() ? "" : "  ·  " + Api.str(u, "department")));
                lv.setAdapter(new ArrayAdapter<>(this, single ? android.R.layout.simple_list_item_single_choice : android.R.layout.simple_list_item_multiple_choice, labels));
                for (int i = 0; i < shown.size(); i++) lv.setItemChecked(i, sel.contains(shown.get(i).optInt("id")));
            };
            fill.run();
            lv.setOnItemClickListener((p, v, pos, id) -> {
                int uid = shown.get(pos).optInt("id");
                if (single) { sel.clear(); sel.add(uid); }
                else if (lv.isItemChecked(pos)) sel.add(uid); else sel.remove(uid);
            });
            q.addTextChangedListener(new TextWatcher() {
                @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
                @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
                @Override public void afterTextChanged(Editable e) {
                    String t = e.toString().trim().toLowerCase();
                    shown.clear();
                    for (JSONObject u : all) {
                        if (t.isEmpty() || (Api.str(u, "name") + " " + Api.str(u, "department") + " " + Api.str(u, "job_title")).toLowerCase().contains(t)) shown.add(u);
                    }
                    fill.run();
                }
            });
            new AlertDialog.Builder(this).setTitle(single ? "Chọn người" : "Chọn người nhận").setView(box)
                    .setPositiveButton("Xong", (d, w) -> {
                        ArrayList<JSONObject> out = new ArrayList<>();
                        for (JSONObject u : all) if (sel.contains(u.optInt("id"))) out.add(u);
                        cb.ok(out);
                    })
                    .setNegativeButton("Hủy", null).show();
        });
    }

    void download(String url, String name) {
        try {
            android.app.DownloadManager.Request r = new android.app.DownloadManager.Request(Uri.parse(url));
            r.addRequestHeader("Cookie", Api.cookieHeader());
            r.addRequestHeader("User-Agent", "TTDMobileApp/2.0 (Android)");
            r.setTitle(name);
            r.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, name);
            ((android.app.DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(r);
            toast("Đang tải: " + name);
        } catch (Exception e) {
            openUrl(url);
        }
    }

    void openUrl(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
        catch (Exception e) { toast("Không mở được liên kết."); }
    }
}
