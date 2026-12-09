# TTD Portal – ứng dụng Android (native)

Giao diện Android thật (không phải trang web): Trang chủ, Thư (đọc/soạn/trả lời/đính kèm), Chat (nhóm + riêng),
Việc, Thông báo, Chấm công & xin nghỉ, Danh bạ, Hỗ trợ CNTT.

Dữ liệu lấy từ `m/api.php` của website (JSON, dùng chung CSDL, phân quyền và phiên đăng nhập với bản web),
nên không lộ mật khẩu MySQL trong APK. Khi mở app: đồng bộ mỗi 10 giây; chạy nền: ~15 phút/lần và báo thông báo mới.

## Lấy APK
1. Tải toàn bộ thư mục này lên repo GitHub (ghi đè file cũ cùng tên, giữ nguyên `.github/`).
2. Tab **Actions → Build APK** (tự chạy sau khi tải lên) → khi có dấu tích xanh, tải `TTD-Portal-apk` ở mục Artifacts.
3. Giải nén ra `TTD-Portal.apk`, chép sang điện thoại và cài.

Lần đầu mở app: nhập địa chỉ website (không cần `/m`), tên đăng nhập và mật khẩu như trên web.
