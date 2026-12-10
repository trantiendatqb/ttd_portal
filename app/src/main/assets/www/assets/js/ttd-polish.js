/*! TTD Polish – logic dùng chung cho mọi trang (nạp từ includes/page_boot.php).
 *  1) Chống gửi biểu mẫu hai lần (bấm đúp / mạng chậm).     2) Báo khi mất mạng / có mạng lại.
 *  3) Phím tắt "/" nhảy vào ô tìm kiếm, Esc thoát ô.         4) Bảng quá rộng tự cuộn ngang trên điện thoại.
 *  5) Ảnh tải lười (loading=lazy).                           6) Thông báo thành công tự mờ sau 7 giây.
 *  Chạy một lần duy nhất; dùng listener gốc (window.__ttdNative) nên sống sót khi ttd-soft-nav.js đổi trang. */
(function () {
    'use strict';
    if (window.__ttdPolish) return;
    window.__ttdPolish = true;
    var N = window.__ttdNative;
    function on(t, type, fn, cap) { if (N && N.add) N.add(t, type, fn, cap); else t.addEventListener(type, fn, cap); }

    /* 1. Chống gửi hai lần */
    on(document, 'submit', function (e) {
        var f = e.target;
        if (!f || f.tagName !== 'FORM' || f.hasAttribute('data-multi-submit')) return;
        if (f.__ttdBusy && Date.now() - f.__ttdBusy < 4000) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        if (f.target && f.target !== '_self') return;             // mở tab mới: không khoá
        f.__ttdBusy = Date.now(); f.classList.add('ttd-busy');
        var undo = function () { f.classList.remove('ttd-busy'); f.__ttdBusy = 0; };
        setTimeout(function () { if (e.defaultPrevented && !f.__ttdSoft) undo(); }, 0);   // bị huỷ bởi confirm() / kiểm tra -> mở khoá ngay
        setTimeout(undo, f.hasAttribute('data-no-soft') ? 2500 : 4000);                   // tải file / lỗi mạng: mở khoá sau vài giây
    }, true);
    on(window, 'pageshow', function (e) {           // quay lại bằng nút Back: bỏ trạng thái "đang gửi"
        if (e.persisted) Array.prototype.forEach.call(document.querySelectorAll('form.ttd-busy'), function (f) { f.classList.remove('ttd-busy'); f.__ttdBusy = 0; });
    });

    /* 2. Mất mạng / có mạng */
    var toast = null, tt = 0;
    function say(msg, cls, ms) {
        if (!toast || !toast.isConnected) { toast = document.createElement('div'); toast.className = 'ttd-toast no-print'; toast.setAttribute('role', 'status'); document.documentElement.appendChild(toast); }
        toast.className = 'ttd-toast no-print ' + (cls || '');
        toast.textContent = msg;
        void toast.offsetWidth; toast.classList.add('show');
        clearTimeout(tt); if (ms) tt = setTimeout(function () { toast.classList.remove('show'); }, ms);
    }
    window.ttdToast = say;
    on(window, 'offline', function () { say('⚠ Mất kết nối mạng – thao tác sẽ thực hiện lại khi có mạng', 'bad', 0); });
    on(window, 'online', function () { say('✓ Đã kết nối lại', 'good', 2500); });
    if (navigator.onLine === false) say('⚠ Mất kết nối mạng', 'bad', 0);

    /* 3. Phím tắt tìm kiếm */
    on(document, 'keydown', function (e) {
        var t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
        if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
            var s = document.querySelector('input[type=search]:not([hidden]), input[name=q]:not([type=hidden]), input[name=tim]:not([type=hidden]), input[name=search]:not([type=hidden]), input[placeholder*="Tìm"]:not([type=hidden])');
            if (s && s.offsetParent !== null) { e.preventDefault(); s.focus(); try { s.select(); } catch (x) {} }
        } else if (e.key === 'Escape' && typing && (t.type === 'search' || t.name === 'q' || t.name === 'search')) { t.blur(); }
    });

    /* 4–6. Tinh chỉnh phần tử của từng trang (chạy lại sau mỗi lần đổi trang) */
    function tune() {
        Array.prototype.forEach.call(document.querySelectorAll('table.table'), function (tb) {
            if (tb.closest('.table-responsive,.ttd-tscroll-ok') || !tb.parentElement) return;
            if (tb.scrollWidth > tb.parentElement.clientWidth + 2) tb.classList.add('ttd-tscroll');
        });
        Array.prototype.forEach.call(document.querySelectorAll('img:not([loading])'), function (im) { if (!im.closest('header,.ttd-appbar,.top-bar')) { im.loading = 'lazy'; im.decoding = 'async'; } });
        Array.prototype.forEach.call(document.querySelectorAll('.alert-success:not([data-keep]):not(.ttd-seen)'), function (a) {
            a.classList.add('ttd-seen');
            setTimeout(function () { if (!a.isConnected) return; a.style.maxHeight = a.offsetHeight + 'px'; a.classList.add('ttd-fadeout'); setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 700); }, 7000);
        });
    }
    if (document.readyState === 'loading') on(document, 'DOMContentLoaded', tune); else tune();
    on(document, 'ttd:soft-nav', function () { setTimeout(tune, 30); });
    var rz = 0; on(window, 'resize', function () { clearTimeout(rz); rz = setTimeout(function () {
        Array.prototype.forEach.call(document.querySelectorAll('table.ttd-tscroll'), function (t) { t.classList.remove('ttd-tscroll'); });
        tune(); }, 250); });
})();
