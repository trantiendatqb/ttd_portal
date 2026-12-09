package vn.ttd.portal;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Đồng bộ nền: cứ ~15 phút gọi  <máy chủ>/m/api.php?a=sync  (cùng API mà trang /m dùng),
 * so số thư / tin nhắn / thông báo chưa đọc, tăng lên thì báo bằng thông báo của điện thoại.
 */
public class SyncJobService extends JobService {

    @Override
    public boolean onStartJob(final JobParameters p) {
        final Context ctx = getApplicationContext();
        new Thread(() -> {
            try { sync(ctx); } catch (Throwable ignored) { }
            jobFinished(p, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) { return true; }

    private static void sync(Context ctx) throws Exception {
        SharedPreferences sp = ctx.getSharedPreferences("ttd", Context.MODE_PRIVATE);
        String base = sp.getString("base", "");
        String cookie = sp.getString("cookie", "");
        if (base.isEmpty() || cookie.isEmpty()) return;

        HttpURLConnection c = (HttpURLConnection) new URL(base + "/m/api.php?a=sync").openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("Cookie", cookie);
        c.setRequestProperty("Accept", "application/json");
        c.setRequestProperty("User-Agent", "TTDMobileApp/1.0 (sync)");

        int code = c.getResponseCode();
        if (code == 401) {
            if (!sp.getBoolean("expiredNotified", false)) {
                sp.edit().putBoolean("expiredNotified", true).apply();
                notify(ctx, 99, "TTD Portal", "Phiên đăng nhập đã hết hạn. Mở ứng dụng để đăng nhập lại.");
            }
            return;
        }
        if (code != 200) return;

        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
        } finally {
            c.disconnect();
        }

        JSONObject j = new JSONObject(sb.toString());
        if (!j.optBoolean("ok")) return;
        JSONObject b = j.getJSONObject("badges");
        int mail = b.optInt("mail"), chat = b.optInt("chat"), notice = b.optInt("notice");
        int pm = sp.getInt("b_mail", -1), pc = sp.getInt("b_chat", -1), pn = sp.getInt("b_notice", -1);

        StringBuilder msg = new StringBuilder();
        if (pm >= 0 && mail > pm) msg.append("Thư chưa đọc: ").append(mail).append('\n');
        if (pc >= 0 && chat > pc) msg.append("Tin nhắn chưa đọc: ").append(chat).append('\n');
        if (pn >= 0 && notice > pn) msg.append("Thông báo mới: ").append(notice).append('\n');

        sp.edit().putInt("b_mail", mail).putInt("b_chat", chat).putInt("b_notice", notice)
                .putBoolean("expiredNotified", false).apply();

        if (msg.length() > 0 && !MainActivity.foreground) {
            notify(ctx, 1, "TTD Portal", msg.toString().trim());
        }
    }

    private static void notify(Context ctx, int id, String title, String text) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        nm.createNotificationChannel(new NotificationChannel("ttd_sync", "Thư và tin nhắn mới", NotificationManager.IMPORTANCE_DEFAULT));
        Intent i = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(ctx, "ttd_sync")
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        nm.notify(id, n);
    }
}
