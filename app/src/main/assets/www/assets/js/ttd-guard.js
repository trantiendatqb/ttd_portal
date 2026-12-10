/*! TTD Guard – chống sao chép nội dung ở mức cao nhất có thể trên trình duyệt.
 *  Chặn: chọn chữ, sao chép/cắt, chuột phải, kéo-thả ảnh, phím tắt (Ctrl+C/A/S/U/P, F12, Ctrl+Shift+I/J/C...), in trang,
 *  PrintScreen, mở DevTools (làm mờ nội dung), nhúng iframe. Ô nhập liệu (input/textarea/contenteditable) vẫn dùng bình thường.
 *  Thêm class "allow-copy" vào phần tử cần cho phép sao chép. Lưu ý: không có cách nào chặn tuyệt đối (chụp màn hình bằng thiết bị khác...).
 */
(function () {
    'use strict';
    var d = document, w = window, root = d.documentElement;
    var MSG = 'Nội dung được bảo vệ bản quyền © Tran Tien Dat Network. Nghiêm cấm sao chép.';

    /* 1. Không cho nhúng vào khung của trang khác */
    try { if (w.top !== w.self) w.top.location = w.self.location; } catch (e) { root.style.display = 'none'; }

    /* 2. CSS: cấm chọn chữ, kéo ảnh, in */
    var css = '' +
        'html,body{-webkit-user-select:none;-moz-user-select:none;-ms-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
        'input,textarea,select,[contenteditable="true"],.allow-copy,.allow-copy *{-webkit-user-select:text;-moz-user-select:text;user-select:text;-webkit-touch-callout:default}' +
        'img,svg,video,canvas,a{-webkit-user-drag:none;user-drag:none}' +
        '::selection{background:transparent;color:inherit}' +
        'input::selection,textarea::selection,[contenteditable="true"]::selection,.allow-copy ::selection{background:#b3d4fc}' +
        '#ttd-shield{position:fixed;inset:0;z-index:2147483647;display:none;align-items:center;justify-content:center;text-align:center;padding:24px;background:#0b1b33;color:#fff;font:600 18px/1.5 system-ui,sans-serif}' +
        'html.ttd-locked #ttd-shield{display:flex}' +
        'html.ttd-locked body>*:not(#ttd-shield){filter:blur(30px)!important;pointer-events:none!important}' +
        '@media print{html,body{display:none!important;visibility:hidden!important}}';
    var st = d.createElement('style'); st.id = 'ttd-guard-css'; st.appendChild(d.createTextNode(css)); (d.head || root).appendChild(st);

    function editable(t) {
        if (!t || t.nodeType !== 1) t = t && t.parentElement;
        if (!t) return false;
        var tag = (t.tagName || '').toLowerCase();
        if (tag === 'input') { var ty = (t.type || 'text').toLowerCase(); return ty !== 'password' && ty !== 'button' && ty !== 'submit' && ty !== 'image'; }
        if (tag === 'textarea') return true;
        return !!(t.isContentEditable || (t.closest && t.closest('.allow-copy')));
    }
    function stop(e) { e.preventDefault(); e.stopPropagation(); return false; }

    /* 3. Sự kiện chuột / clipboard */
    d.addEventListener('contextmenu', function (e) { if (!editable(e.target)) return stop(e); }, true);
    d.addEventListener('selectstart', function (e) { if (!editable(e.target)) return stop(e); }, true);
    d.addEventListener('dragstart', function (e) { return stop(e); }, true);
    d.addEventListener('copy', function (e) {
        if (editable(e.target)) return;
        try { e.clipboardData.setData('text/plain', MSG); } catch (x) {}
        return stop(e);
    }, true);
    d.addEventListener('cut', function (e) { if (!editable(e.target)) return stop(e); }, true);
    d.addEventListener('beforecopy', function (e) { if (!editable(e.target)) e.preventDefault(); }, true);
    d.addEventListener('mousedown', function (e) { if (e.detail > 1 && !editable(e.target)) e.preventDefault(); }, true);   // chặn bấm đúp / bấm ba để chọn
    d.addEventListener('dblclick', function (e) { if (!editable(e.target)) { stop(e); var s = w.getSelection && w.getSelection(); if (s) s.removeAllRanges(); } }, true);

    /* 4. Phím tắt */
    function wipeClipboard() {
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(MSG).catch(function () {}); } catch (x) {}
    }
    d.addEventListener('keydown', function (e) {
        var k = (e.key || '').toLowerCase(), c = e.ctrlKey || e.metaKey, ed = editable(e.target);
        if (k === 'f12' || e.keyCode === 123) return stop(e);
        if (k === 'printscreen' || e.keyCode === 44) { wipeClipboard(); flash(); return stop(e); }
        if (c && e.shiftKey && (k === 'i' || k === 'j' || k === 'c' || k === 'k' || k === 'm')) return stop(e);   // DevTools
        if (c && (k === 'u' || k === 's' || k === 'p' || k === 'o')) return stop(e);                                 // xem nguồn, lưu, in, mở
        if (e.metaKey && e.altKey && (k === 'i' || k === 'u' || k === 'j' || k === 'c')) return stop(e);             // macOS
        if (e.metaKey && e.shiftKey && (k === '3' || k === '4' || k === '5')) { wipeClipboard(); flash(); }          // chụp màn hình macOS
        if (!ed && c && (k === 'c' || k === 'x' || k === 'a' || k === 'insert')) return stop(e);
        if (!ed && e.ctrlKey && k === 'insert') return stop(e);
    }, true);
    d.addEventListener('keyup', function (e) { if (e.key === 'PrintScreen' || e.keyCode === 44) { wipeClipboard(); flash(); } }, true);

    /* 5. In trang / chụp: che nội dung ngay lập tức */
    w.addEventListener('beforeprint', function () { root.classList.add('ttd-locked'); });
    w.addEventListener('afterprint', function () { if (!devOpen) root.classList.remove('ttd-locked'); });
    var flashT;
    function flash() { root.classList.add('ttd-locked'); clearTimeout(flashT); flashT = setTimeout(function () { if (!devOpen) root.classList.remove('ttd-locked'); }, 1600); }

    /* 6. Màn chắn */
    function shield() {
        if (d.getElementById('ttd-shield') || !d.body) return;
        var s = d.createElement('div'); s.id = 'ttd-shield'; s.setAttribute('aria-hidden', 'true');
        s.textContent = MSG; d.body.appendChild(s);
    }
    if (d.body) shield(); else d.addEventListener('DOMContentLoaded', shield);

    /* 7. Phát hiện DevTools: (a) getter ở console, (b) lệnh debugger làm chậm */
    var devOpen = false;
    function setDev(v) { if (v === devOpen) return; devOpen = v; root.classList.toggle('ttd-locked', v); }
    var probe = new Image(), probeHit = false;
    try { Object.defineProperty(probe, 'id', { get: function () { probeHit = true; return ''; } }); } catch (x) {}
    function checkConsole() { probeHit = false; try { console.debug(probe); } catch (x) {} return probeHit; }
    function checkDebugger() {
        var t = performance.now();
        (function () { debugger; })();
        return performance.now() - t > 120;
    }
    var big = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? false : true;
    setInterval(function () {
        if (!big) return;
        setDev(checkConsole() || checkDebugger());
    }, 1200);

    /* 8. Dọn vùng chọn nếu có */
    d.addEventListener('selectionchange', function () {
        var s = w.getSelection && w.getSelection();
        if (s && !s.isCollapsed && !editable(d.activeElement) && !(s.anchorNode && editable(s.anchorNode))) s.removeAllRanges();
    });
})();
