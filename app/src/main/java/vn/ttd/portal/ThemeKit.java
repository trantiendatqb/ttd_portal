package vn.ttd.portal;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.view.Choreographer;
import android.view.View;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Random;

/** Giao diện của portal web áp vào app: ảnh nền + lớp phủ 30% + nhoè, thanh đầu gradient + logo, biểu ngữ, hiệu ứng rơi / pháo hoa. */
final class ThemeKit {
    static Bitmap bg, logo;
    static int bar1 = 0xFF0F6CBD, bar2 = 0xFF115EA3, accent = 0xFFF59E0B;
    static float scrim = 0.3f;
    static String banner = "";
    static JSONObject fx;

    /** Chạy ở luồng nền: tải cấu hình + ảnh nền + logo. */
    static void load(Context ctx) {
        try {
            JSONObject t = Api.get("m/api.php?a=theme").optJSONObject("theme");
            if (t == null) return;
            Ui.applyTheme(t);
            bar1 = Ui.BLUE;
            try { bar2 = Color.parseColor(t.optString("bar2", "#115ea3")); bar1 = Color.parseColor(t.optString("bar1", "#0f6cbd")); } catch (Exception ignored) { }
            try { accent = Color.parseColor(t.optString("accent", "#f59e0b")); } catch (Exception ignored) { }
            scrim = (float) t.optDouble("scrim", 0.3);
            banner = t.optString("banner", "");
            fx = t.optJSONObject("fx");
            JSONArray list = t.optJSONArray("bg");
            if (list != null && list.length() > 0) {
                SharedPreferences sp = ctx.getSharedPreferences("ttd_theme", Context.MODE_PRIVATE);
                int idx = (sp.getInt("bgidx", -1) + 1) % list.length();   // đổi ảnh mỗi lần mở app, như web đổi mỗi lần tải trang
                sp.edit().putInt("bgidx", idx).apply();
                try {
                    byte[] d = Api.getAbsolute(list.getString(idx));
                    BitmapFactory.Options o = new BitmapFactory.Options();
                    o.inSampleSize = 2;
                    Bitmap full = BitmapFactory.decodeByteArray(d, 0, d.length, o);
                    if (full != null) {
                        // nhoè: thu nhỏ rồi phóng lại có lọc mịn (tương đương blur 8px của web)
                        int w = Math.max(24, full.getWidth() / 14), h = Math.max(24, full.getHeight() / 14);
                        Bitmap small = Bitmap.createScaledBitmap(full, w, h, true);
                        bg = Bitmap.createScaledBitmap(small, full.getWidth() / 2, full.getHeight() / 2, true);
                        Ui.BG = Color.TRANSPARENT;   // để ảnh nền xuyên qua các màn hình
                    }
                } catch (Exception ignored) { }
            }
            String lp = t.optString("logo", "");
            if (!lp.isEmpty()) {
                try { byte[] d = Api.getBytes(lp); logo = BitmapFactory.decodeByteArray(d, 0, d.length); } catch (Exception ignored) { }
            }
        } catch (Exception ignored) { }
    }

    /** Nền: ảnh phong cảnh nhoè (cover) + lớp phủ trắng; nếu chưa có ảnh dùng màu nền. */
    static Drawable background() {
        if (bg == null) return new android.graphics.drawable.ColorDrawable(0xFFF4F6F9);
        final Bitmap b = bg;
        final int veil = Color.argb(Math.round(scrim * 255), 255, 255, 255);
        return new Drawable() {
            private final Paint pt = new Paint(Paint.FILTER_BITMAP_FLAG);
            @Override public void draw(Canvas c) {
                android.graphics.Rect r = getBounds();
                if (r.width() <= 0 || r.height() <= 0) return;
                float s = Math.max(r.width() / (float) b.getWidth(), r.height() / (float) b.getHeight());
                float dw = b.getWidth() * s, dh = b.getHeight() * s;
                float l = r.left + (r.width() - dw) / 2f, tp = r.top + (r.height() - dh) / 2f;
                c.drawBitmap(b, null, new android.graphics.RectF(l, tp, l + dw, tp + dh), pt);
                c.drawColor(veil);
            }
            @Override public void setAlpha(int a) { }
            @Override public void setColorFilter(android.graphics.ColorFilter f) { }
            @Override public int getOpacity() { return android.graphics.PixelFormat.OPAQUE; }
        };
    }

    static Drawable bar() {
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, new int[]{bar1, bar2});
        return g;
    }

    /* ------------------------------------------------------------ hiệu ứng */
    static String glyph(String tok) {
        switch (tok) {
            case "dao": case "petal": return "🌸";
            case "mai": return "🌼";
            case "snow": case "flake": return "❄";
            case "star": return "⭐";
            case "heart": case "hearts": return "❤";
            case "lixi": return "🧧";
            case "banhchung": return "🟩";
            default: return tok.length() <= 3 ? tok : "✿";
        }
    }

    static final class FxView extends View implements Choreographer.FrameCallback {
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Random rnd = new Random();
        private final ArrayList<float[]> fall = new ArrayList<>();   // x, y, vy, size, glyphIdx, phase
        private final ArrayList<float[]> burst = new ArrayList<>();  // x, y, vx, vy, life, color
        private final ArrayList<String> glyphs = new ArrayList<>();
        private boolean doFall, doFw, running;
        private float speed = 1f;
        private long last, nextFw;

        FxView(Context c, JSONObject cfg) {
            super(c);
            setClickable(false);
            String mode = cfg == null ? "none" : cfg.optString("mode", "none");
            doFall = mode.equals("fall") || mode.equals("both");
            doFw = mode.equals("fireworks") || mode.equals("both");
            if (cfg != null) {
                JSONArray g = cfg.optJSONArray("glyphs");
                for (int i = 0; g != null && i < g.length(); i++) glyphs.add(glyph(g.optString(i)));
                speed = Math.max(0.4f, cfg.optInt("speed", 50) / 50f);
            }
            if (glyphs.isEmpty()) glyphs.add("❄");
            int n = cfg == null ? 0 : Math.min(40, Math.max(8, cfg.optInt("density", 30)));
            if (doFall) for (int i = 0; i < n; i++) fall.add(newFlake(true));
        }

        private float[] newFlake(boolean anywhere) {
            int w = Math.max(1, getWidth() == 0 ? 1080 : getWidth()), h = Math.max(1, getHeight() == 0 ? 1920 : getHeight());
            float s = Ui.dp(getContext(), 10) + rnd.nextInt(Ui.dp(getContext(), 14));
            return new float[]{rnd.nextInt(w), anywhere ? rnd.nextInt(h) : -s, (40 + rnd.nextInt(70)) * speed, s, rnd.nextInt(glyphs.size()), rnd.nextFloat() * 6.28f};
        }

        @Override protected void onAttachedToWindow() { super.onAttachedToWindow(); if (doFall || doFw) { running = true; last = 0; Choreographer.getInstance().postFrameCallback(this); } }
        @Override protected void onDetachedFromWindow() { running = false; super.onDetachedFromWindow(); }

        @Override public void doFrame(long ns) {
            if (!running) return;
            float dt = last == 0 ? 0.016f : Math.min(0.05f, (ns - last) / 1e9f);
            last = ns;
            int h = getHeight();
            for (int i = 0; i < fall.size(); i++) {
                float[] f = fall.get(i);
                f[1] += f[2] * dt * 3f;
                f[5] += dt;
                f[0] += (float) Math.sin(f[5]) * 20f * dt;
                if (f[1] > h + f[3]) fall.set(i, newFlake(false));
            }
            if (doFw) {
                long now = ns / 1000000L;
                if (now > nextFw && getWidth() > 0) {
                    nextFw = now + 1200 + rnd.nextInt(1800);
                    float cx = getWidth() * (0.15f + 0.7f * rnd.nextFloat()), cy = getHeight() * (0.1f + 0.35f * rnd.nextFloat());
                    int col = rnd.nextBoolean() ? 0xFFFF3B30 : 0xFFFFC107;
                    for (int i = 0; i < 28; i++) {
                        double a = i * Math.PI * 2 / 28;
                        float sp = 120 + rnd.nextInt(80);
                        burst.add(new float[]{cx, cy, (float) Math.cos(a) * sp, (float) Math.sin(a) * sp, 1f, col});
                    }
                }
                for (int i = burst.size() - 1; i >= 0; i--) {
                    float[] b = burst.get(i);
                    b[0] += b[2] * dt; b[1] += b[3] * dt; b[3] += 90 * dt; b[4] -= dt * 0.9f;
                    if (b[4] <= 0) burst.remove(i);
                }
            }
            invalidate();
            Choreographer.getInstance().postFrameCallback(this);
        }

        @Override protected void onDraw(Canvas c) {
            for (float[] f : fall) {
                p.setColor(0xFFFFFFFF);
                p.setTextSize(f[3]);
                p.setAlpha(210);
                c.drawText(glyphs.get((int) f[4]), f[0], f[1], p);
            }
            for (float[] b : burst) {
                p.setColor((int) b[5]);
                p.setAlpha(Math.max(0, Math.min(255, (int) (b[4] * 255))));
                c.drawCircle(b[0], b[1], Ui.dp(getContext(), 2), p);
            }
        }
    }
}
