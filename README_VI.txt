TTD OFFLINE ANDROID - SOURCE PROJECT
====================================

Muc tieu ban nay:
- Dong goi giao dien trang chu TTD va tai nguyen tinh trong APK.
- Chay bang Android WebView tu file noi bo, khong can mo website va khong can ket noi Internet.
- Khong dong goi config/db.local.php, avatar, tep dinh kem, log hoac backup nhay cam.

GIOI HAN QUAN TRONG:
Ma nguon goc la ung dung PHP + MySQL. Cac chuc nang dang nhap, hop thu, chat, cong viec,
quan tri, tra cuu va du lieu nghiep vu can PHP/API + CSDL. Android WebView khong the tu chay
PHP server va MySQL cua hosting. Vi vay APK nay la ban giao dien ngoai tuyen (trang chu + anh/CSS/JS),
khong phai ban chuyen doi 100% chuc nang Portal. Cac muc can may chu hien trang giai thich offline.

BUILD APK (cach de nhat):
1. Cai Android Studio ban stable va Android SDK Platform 35.
2. Giai nen TTDOfflineAndroid.zip.
3. Android Studio > Open > chon thu muc TTDOfflineAndroid.
4. Cho Gradle Sync tai cac plugin can thiet (lan dau can Internet).
5. Build > Build Bundle(s) / APK(s) > Build APK(s).
6. APK debug nam tai app/build/outputs/apk/debug/app-debug.apk.

YEU CAU MOI TRUONG:
- JDK 17 (Android Studio tu cung cap JBR).
- Android Gradle Plugin 8.7.3, Kotlin 2.0.21, compileSdk 35.

MUON CO BAN FULL OFFLINE:
Can chuyen tung module PHP/API sang Kotlin/Java hoac backend local, thiet ke CSDL SQLite/Room,
chuyen cac bang MySQL va quy tac phan quyen, dong bo, tep dinh kem, chat/realtime va kiem thu.
Khong the chi bo website vao APK la tu chay duoc.


CAP NHAT SUA LOI HTTP (10/12/2026):
- Them quyen INTERNET cho Android.
- Cho phep HTTP chi rieng host ttdn.unaux.com bang network_security_config.
- Cac host khac van bi chan HTTP.
- Can Build lai APK sau khi cap nhat source.
CANH BAO: HTTP khong ma hoa thong tin dang nhap. Chi dung tam thoi neu may chu chua co HTTPS.
Nen cau hinh HTTPS hop le tren hosting va doi URL sang https://ttdn.unaux.com, sau do tat cho phep cleartext.
