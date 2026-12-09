package vn.ttd.portal;

import org.json.JSONObject;

/** Ánh xạ mục menu của portal (đường dẫn web) sang màn hình NATIVE của app. Không mở trang web. */
final class Routes {
    private static JSONObject p(String k, String v) { return Ui.obj(k, v); }

    private static void mod(MainActivity m, String label, String mod, String view, JSONObject params) {
        m.push(new ModuleScreen(m, mod, view, params, null), label);
    }

    /** Trả true nếu đã mở được màn hình tương ứng. */
    static boolean go(MainActivity m, String label, String href) {
        String path = href, q = "";
        int i = href.indexOf('?');
        if (i >= 0) { path = href.substring(0, i); q = href.substring(i + 1); }
        path = path.replaceAll("^/+", "");
        switch (path) {
            case "mailbox.php": m.push(new MailScreen(m), label); return true;
            case "compose.php": m.push(new ComposeScreen(m, null), label); return true;
            case "dashboard.php": m.push(new HomeScreen(m), label); return true;
            case "attendance.php": m.push(new AttendanceScreen(m), label); return true;
            case "tasks.php": m.push(new TasksScreen(m), label); return true;
            case "teams.php": m.push(new ChatScreen(m), label); return true;
            case "notices.php": m.push(new NoticesScreen(m), label); return true;
            case "it_request.php": case "it.php": m.push(new ItScreen(m), label); return true;
            case "executive.php": mod(m, label, "exec", "home", null); return true;
            case "hr_overview.php": case "hr.php": mod(m, label, "hr", path.equals("hr.php") ? "home" : "overview", null); return true;
            case "hr_attendance.php": mod(m, label, "hr", "attendance", null); return true;
            case "hr_timesheets.php": mod(m, label, "hr", "timesheets", null); return true;
            case "payroll.php": mod(m, label, "hr", "payroll", null); return true;
            case "employee.php": mod(m, label, "hr", "employees", null); return true;
            case "accounting.php": mod(m, label, "acct", "home", null); return true;
            case "acct_overview.php": mod(m, label, "acct", "overview", null); return true;
            case "acct_invoices.php": mod(m, label, "acct", "invoices", null); return true;
            case "acct_ledger.php": mod(m, label, "acct", "ledger", null); return true;
            case "acct_vat.php": mod(m, label, "acct", "vat", null); return true;
            case "media.php": mod(m, label, "media", "home", null); return true;
            case "media_library.php": mod(m, label, "media", "library", null); return true;
            case "dangbo.php": mod(m, label, "dangbo", "home", null); return true;
            case "lookup_manage.php": {
                String dept = "";
                for (String kv : q.split("&")) if (kv.startsWith("dept=")) dept = kv.substring(5);
                try { dept = java.net.URLDecoder.decode(dept, "UTF-8"); } catch (Exception ignored) { }
                mod(m, label, "lookup", "home", dept.isEmpty() ? null : p("dept", dept));
                return true;
            }
            case "profile.php": mod(m, label, "profile", "home", null); return true;
            case "admin/users.php": mod(m, label, "admin", "users", null); return true;
            case "admin/departments.php": mod(m, label, "admin", "departments", null); return true;
            case "admin/themes.php": case "themes.php": mod(m, label, "admin", "themes", null); return true;
            case "admin/site_content.php": mod(m, label, "admin", "site", null); return true;
            case "admin/audit_logs.php": mod(m, label, "admin", "audit", null); return true;
            case "admin/security.php": mod(m, label, "admin", "security", null); return true;
            case "admin/backup.php": mod(m, label, "admin", "backup", null); return true;
            case "admin/maintenance.php": mod(m, label, "admin", "maintenance", null); return true;
            case "admin/messages.php": mod(m, label, "admin", "messages", null); return true;
            case "admin/diagnostics.php": mod(m, label, "admin", "diag", null); return true;
            case "admin/team_diag.php": mod(m, label, "admin", "teamdiag", null); return true;
            default: return false;
        }
    }
}
