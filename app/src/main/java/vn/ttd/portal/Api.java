package vn.ttd.portal;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Máy khách HTTP gọi thẳng m/api.php (JSON) của TTD Portal. Cookie phiên lưu trong SharedPreferences "ttd". */
final class Api {
    static class AuthException extends IOException {
        AuthException(String m) { super(m); }
    }

    static String base = "";
    static String csrf = null;
    static final LinkedHashMap<String, String> cookies = new LinkedHashMap<>();
    private static SharedPreferences sp;

    private static final String UA = "TTDMobileApp/2.0 (Android)";

    static void init(Context c) {
        sp = c.getApplicationContext().getSharedPreferences("ttd", Context.MODE_PRIVATE);
        base = sp.getString("base", "");
        cookies.clear();
        String saved = sp.getString("cookie", "");
        for (String p : saved.split(";\\s*")) {
            int i = p.indexOf('=');
            if (i > 0) cookies.put(p.substring(0, i), p.substring(i + 1));
        }
    }

    static boolean hasSession() { return !base.isEmpty() && !cookies.isEmpty(); }

    static void setBase(String b) {
        if (!b.equals(base)) {
            cookies.clear();
            csrf = null;
            sp.edit().remove("cookie").putInt("b_mail", -1).putInt("b_chat", -1).putInt("b_notice", -1).apply();
        }
        base = b;
        sp.edit().putString("base", b).apply();
    }

    static String normalize(String s) {
        s = s.trim();
        if (s.isEmpty()) return "";
        if (!s.matches("(?i)^https?://.*")) s = "https://" + s;
        s = s.replaceAll("[?#].*$", "");
        s = s.replaceAll("/+$", "");
        s = s.replaceAll("(?i)/m(/index\\.php)?$", "");
        s = s.replaceAll("/+$", "");
        return s;
    }

    static synchronized String cookieHeader() {
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : cookies.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append('=').append(e.getValue());
        }
        return sb.toString();
    }

    static synchronized void saveCookies() {
        SharedPreferences.Editor e = sp.edit();
        if (cookies.isEmpty()) e.remove("cookie"); else e.putString("cookie", cookieHeader());
        e.apply();
    }

    static class Res { int code; String body = ""; String url; }

    private static Res request(String method, String url, byte[] body, String contentType, String csrfHeader) throws IOException {
        boolean solved = false;
        for (int hop = 0; hop < 8; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(25000);
            c.setRequestMethod(method);
            c.setRequestProperty("User-Agent", UA);
            c.setRequestProperty("Accept", "application/json, text/html;q=0.9, */*;q=0.5");
            String ck = cookieHeader();
            if (!ck.isEmpty()) c.setRequestProperty("Cookie", ck);
            if (csrfHeader != null) c.setRequestProperty("X-CSRF-Token", csrfHeader);
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", contentType);
                try (OutputStream os = c.getOutputStream()) { os.write(body); }
            }
            int code = c.getResponseCode();
            for (Map.Entry<String, List<String>> h : c.getHeaderFields().entrySet()) {
                if (h.getKey() != null && h.getKey().equalsIgnoreCase("Set-Cookie")) {
                    for (String sc : h.getValue()) storeCookie(sc);
                }
            }
            if (code >= 300 && code < 400) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                if (loc == null) throw new IOException("Máy chủ chuyển hướng không hợp lệ.");
                url = new URL(new URL(url), loc).toString();
                method = "GET";
                body = null;
                csrfHeader = null;
                continue;
            }
            InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
            Res r = new Res();
            r.code = code;
            r.url = url;
            if (is != null) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
                is.close();
                r.body = bo.toString("UTF-8");
            }
            c.disconnect();
            // Hosting miễn phí (unaux / InfinityFree) chặn client không chạy JavaScript bằng trang thử thách AES -> tự giải rồi gọi lại.
            if (code == 200 && !solved && r.body.contains("slowAES") && solveChallenge(r.body)) {
                solved = true;
                continue;
            }
            saveCookies();
            return r;
        }
        throw new IOException("Chuyển hướng quá nhiều lần.");
    }

    /** Giải trang thử thách "slowAES" của hosting miễn phí: cookie __test = AES-128-CBC giải mã (key a, iv b, dữ liệu c). */
    private static boolean solveChallenge(String html) {
        try {
            Matcher m = Pattern.compile("toNumbers\\(\"([0-9a-fA-F]+)\"\\)").matcher(html);
            byte[][] v = new byte[3][];
            for (int i = 0; i < 3; i++) {
                if (!m.find()) return false;
                v[i] = hex(m.group(1));
            }
            Cipher ci = Cipher.getInstance("AES/CBC/NoPadding");
            ci.init(Cipher.DECRYPT_MODE, new SecretKeySpec(v[0], "AES"), new IvParameterSpec(v[1]));
            byte[] out = ci.doFinal(v[2]);
            StringBuilder sb = new StringBuilder();
            for (byte b : out) sb.append(String.format("%02x", b & 0xff));
            synchronized (Api.class) { cookies.put("__test", sb.toString()); }
            saveCookies();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static byte[] hex(String s) {
        byte[] b = new byte[s.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(s.substring(2 * i, 2 * i + 2), 16);
        return b;
    }

    /** Rút gọn phần đầu của trang HTML lỗi để hiện cho người dùng biết server thực sự trả về gì. */
    private static String snippet(String body) {
        String t = body.replaceAll("(?is)<(script|style)[^>]*>.*?</\\1>", " ").replaceAll("(?s)<[^>]+>", " ").replaceAll("\\s+", " ").trim();
        if (t.isEmpty()) t = body.replaceAll("\\s+", " ").trim();
        return t.length() > 140 ? t.substring(0, 140) + "…" : t;
    }

    private static synchronized void storeCookie(String sc) {
        String[] parts = sc.split(";");
        String nv = parts[0].trim();
        int i = nv.indexOf('=');
        if (i <= 0) return;
        String name = nv.substring(0, i), val = nv.substring(i + 1);
        String low = sc.toLowerCase();
        if (val.isEmpty() || val.equals("deleted") || low.contains("max-age=0") || low.contains("1970")) cookies.remove(name);
        else cookies.put(name, val);
    }

    private static JSONObject parse(Res r) throws IOException {
        if (r.code == 401) throw new AuthException("Phiên đăng nhập đã hết hạn.");
        JSONObject j;
        String body = r.body;
        int b0 = body.indexOf('{');
        if (b0 > 0) body = body.substring(b0);          // bỏ BOM / cảnh báo PHP in trước JSON
        try {
            j = new JSONObject(body.trim());
        } catch (Exception e) {
            if (r.body.contains("login") || r.url.contains("login.php")) throw new AuthException("Phiên đăng nhập đã hết hạn.");
            throw new IOException("Máy chủ trả về dữ liệu không hợp lệ (HTTP " + r.code + "): " + snippet(r.body));
        }
        if (!j.optBoolean("ok", false)) {
            String err = j.optString("error", "Có lỗi xảy ra.");
            if (r.code == 401) throw new AuthException(err);
            throw new IOException(err);
        }
        return j;
    }

    /** GET đường dẫn tương đối, vd. "m/api.php?a=sync". */
    static JSONObject get(String path) throws IOException {
        return parse(request("GET", base + "/" + path, null, null, null));
    }

    static JSONObject postJson(String path, JSONObject body) throws IOException {
        ensureCsrf();
        return parse(request("POST", base + "/" + path, body.toString().getBytes("UTF-8"), "application/json; charset=utf-8", csrf));
    }

    /** Chat dùng form POST tới teams.php?chat_api=1 (kèm csrf_token). */
    static JSONObject postForm(String path, Map<String, String> f) throws IOException {
        ensureCsrf();
        Map<String, String> all = new LinkedHashMap<>(f);
        all.put("csrf_token", csrf);
        return parse(request("POST", base + "/" + path, encode(all), "application/x-www-form-urlencoded; charset=utf-8", null));
    }

    private static byte[] encode(Map<String, String> f) throws IOException {
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : f.entrySet()) {
            if (sb.length() > 0) sb.append('&');
            sb.append(URLEncoder.encode(e.getKey(), "UTF-8")).append('=').append(URLEncoder.encode(e.getValue(), "UTF-8"));
        }
        return sb.toString().getBytes("UTF-8");
    }

    static synchronized void ensureCsrf() throws IOException {
        if (csrf != null) return;
        Res r = request("GET", base + "/m/", null, null, null);
        Matcher m = Pattern.compile("const CSRF = \"([^\"]+)\"").matcher(r.body);
        if (!m.find()) throw new AuthException("Phiên đăng nhập đã hết hạn.");
        csrf = m.group(1).replace("\\/", "/");
    }

    /** Đăng nhập bằng form của website (auth/login.php) rồi kiểm tra bằng m/api.php?a=sync. */
    static void login(String user, String pass) throws IOException {
        cookies.clear();
        csrf = null;
        Res page = request("GET", base + "/auth/login.php", null, null, null);
        // Gõ http:// nhưng site chuyển sang https:// -> dùng luôn địa chỉ https (nếu không, POST đăng nhập bị chuyển hướng thành GET và mất mật khẩu).
        try {
            URL fu = new URL(page.url), bu = new URL(base);
            if (fu.getHost().equalsIgnoreCase(bu.getHost()) && !fu.getProtocol().equals(bu.getProtocol())) {
                base = fu.getProtocol() + "://" + fu.getAuthority();
                sp.edit().putString("base", base).apply();
                page = request("GET", base + "/auth/login.php", null, null, null);
            }
        } catch (Exception ignored) { }
        Matcher m = Pattern.compile("name=\"csrf_token\"\\s+value=\"([^\"]*)\"").matcher(page.body);
        if (m.find()) {
            Map<String, String> f = new LinkedHashMap<>();
            f.put("csrf_token", m.group(1));
            f.put("email", user);
            f.put("password", pass);
            request("POST", base + "/auth/login.php", encode(f), "application/x-www-form-urlencoded; charset=utf-8", null);
        }
        try {
            get("m/api.php?a=sync");
        } catch (AuthException e) {
            cookies.clear();
            saveCookies();
            throw new IOException("Sai tên đăng nhập hoặc mật khẩu (hoặc tài khoản bị khóa / hệ thống đang bảo trì).");
        }
        sp.edit().putInt("b_mail", -1).putInt("b_chat", -1).putInt("b_notice", -1).putBoolean("expiredNotified", false).apply();
        saveCookies();
    }

    static void logout() {
        try {
            ensureCsrf();
            Map<String, String> f = new LinkedHashMap<>();
            f.put("csrf_token", csrf);
            request("POST", base + "/auth/logout.php", encode(f), "application/x-www-form-urlencoded; charset=utf-8", null);
        } catch (Exception ignored) { }
        cookies.clear();
        csrf = null;
        saveCookies();
    }

    /** Tải nhị phân (ảnh...) kèm phiên đăng nhập. path tương đối tới gốc website. */
    static byte[] getBytes(String path) throws IOException { return fetch(base + "/" + path, true); }

    /** Tải ảnh từ địa chỉ tuyệt đối (ảnh nền ngoài), không gửi cookie phiên. */
    static byte[] getAbsolute(String url) throws IOException { return fetch(url, false); }

    private static byte[] fetch(String url, boolean withCookie) throws IOException {
        for (int hop = 0; hop < 4; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", UA);
            String ck = withCookie ? cookieHeader() : "";
            if (!ck.isEmpty()) c.setRequestProperty("Cookie", ck);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                if (loc == null) break;
                url = new URL(new URL(url), loc).toString();
                continue;
            }
            if (code >= 400) { c.disconnect(); throw new IOException("HTTP " + code); }
            try (InputStream is = c.getInputStream()) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
                return bo.toByteArray();
            } finally { c.disconnect(); }
        }
        throw new IOException("Không tải được tệp.");
    }

    static String str(JSONObject j, String k) {
        if (j == null || j.isNull(k)) return "";
        return j.optString(k, "");
    }
}
