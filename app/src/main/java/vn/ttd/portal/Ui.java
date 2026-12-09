package vn.ttd.portal;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class Ui {
    /** Màu chủ đạo / nền: lấy từ giao diện đang áp dụng ở portal web (Admin đổi giao diện là app đổi theo). */
    static int BLUE = 0xFF0F6CBD, BG = 0xFFF4F6F9;
    static final int TEXT = 0xFF1F2933, MUTED = 0xFF6B7785,
            RED = 0xFFD13438, GREEN = 0xFF107C10, LINE = 0xFFE3E7EC;

    static void applyTheme(org.json.JSONObject t) {
        if (t == null) return;
        try {
            String p = t.optString("primary", "");
            if (p.matches("#[0-9a-fA-F]{6}")) BLUE = android.graphics.Color.parseColor(p);
            java.util.regex.Matcher mm = java.util.regex.Pattern.compile("--bg:(#[0-9a-fA-F]{6})").matcher(t.optString("vars", ""));
            if (mm.find()) BG = android.graphics.Color.parseColor(mm.group(1));
        } catch (Exception ignored) { }
    }

    interface Job<T> { T run() throws Exception; }
    interface Done<T> { void ok(T r); }

    private static final ExecutorService EXEC = Executors.newFixedThreadPool(4);

    static <T> void run(final MainActivity a, final Job<T> job, final Done<T> done) {
        EXEC.execute(() -> {
            try {
                final T r = job.run();
                a.runOnUiThread(() -> { if (!a.isFinishing() && !a.isDestroyed()) done.ok(r); });
            } catch (final Exception e) {
                a.runOnUiThread(() -> { if (!a.isFinishing() && !a.isDestroyed()) a.onError(e); });
            }
        });
    }

    /** Như run() nhưng không báo lỗi mạng (dùng cho vòng đồng bộ tự động); chỉ xử lý hết phiên. */
    static <T> void runQuiet(final MainActivity a, final Job<T> job, final Done<T> done) {
        EXEC.execute(() -> {
            try {
                final T r = job.run();
                a.runOnUiThread(() -> { if (!a.isFinishing() && !a.isDestroyed()) done.ok(r); });
            } catch (final Exception e) {
                if (e instanceof Api.AuthException) a.runOnUiThread(() -> { if (!a.isFinishing() && !a.isDestroyed()) a.onError(e); });
            }
        });
    }

    static JSONObject obj(Object... kv) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i + 1 < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]);
        } catch (Exception ignored) { }
        return o;
    }

    static int dp(Context c, int v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

    static GradientDrawable round(Context c, int color, int radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(c, radiusDp));
        return g;
    }

    static TextView tv(Context c, String t, int sp, int color, boolean bold) {
        TextView v = new TextView(c);
        v.setText(t);
        v.setTextSize(sp);
        v.setTextColor(color);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    static Button btn(Context c, String t, View.OnClickListener l) {
        Button b = new Button(c);
        b.setText(t);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setBackground(round(c, BLUE, 10));
        b.setOnClickListener(l);
        b.setPadding(dp(c, 16), dp(c, 8), dp(c, 16), dp(c, 8));
        return b;
    }

    static LinearLayout card(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setPadding(dp(c, 14), dp(c, 12), dp(c, 14), dp(c, 12));
        l.setBackground(round(c, 0xF2FFFFFF, 12));   // trắng hơi trong như thẻ kính của web
        return l;
    }

    static void addCard(LinearLayout parent, View card) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        int m = dp(parent.getContext(), 6);
        lp.setMargins(dp(parent.getContext(), 12), m, dp(parent.getContext(), 12), m);
        parent.addView(card, lp);
    }

    static View space(Context c, int h) {
        View v = new View(c);
        v.setLayoutParams(new ViewGroup.LayoutParams(1, dp(c, h)));
        return v;
    }

    /** "2026-12-07 10:22:11" -> "07/12 10:22" */
    static String shortTime(String dt) {
        if (dt == null || dt.length() < 16) return dt == null ? "" : dt;
        return dt.substring(8, 10) + "/" + dt.substring(5, 7) + " " + dt.substring(11, 16);
    }

    /** "2026-12-07" -> "07/12/2026" */
    static String date(String d) {
        if (d == null || d.length() < 10) return d == null ? "" : d;
        return d.substring(8, 10) + "/" + d.substring(5, 7) + "/" + d.substring(0, 4);
    }

    static TextView avatar(Context c, String name) {
        TextView v = new TextView(c);
        String ini = name == null || name.trim().isEmpty() ? "?" : name.trim().substring(0, 1).toUpperCase();
        String[] parts = name == null ? new String[0] : name.trim().split("\\s+");
        if (parts.length > 1) ini = parts[parts.length - 1].substring(0, 1).toUpperCase();
        v.setText(ini);
        v.setTextColor(Color.WHITE);
        v.setTextSize(16);
        v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setGravity(Gravity.CENTER);
        int[] pal = {0xFF0F6CBD, 0xFF107C10, 0xFF8764B8, 0xFFCA5010, 0xFF038387, 0xFFB146C2};
        v.setBackground(round(c, pal[Math.abs((name == null ? 0 : name.hashCode())) % pal.length], 22));
        v.setLayoutParams(new LinearLayout.LayoutParams(dp(c, 44), dp(c, 44)));
        return v;
    }
}
