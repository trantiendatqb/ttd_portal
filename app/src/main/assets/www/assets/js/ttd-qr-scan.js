/* TTD Portal — quét mã QR tra cứu hồ sơ (camera hoặc ảnh).
 * Ưu tiên BarcodeDetector có sẵn của trình duyệt; nếu không có thì nạp jsQR (cdnjs) khi cần.
 * API: TTDQRScan.open({ onResult: function(text){} })  */
(function () {
    'use strict';
    var JSQR_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js';
    var stream = null, raf = 0, detector = null, jsqrLoading = null, modal = null, busy = false;

    function loadJsQR() {
        if (window.jsQR) return Promise.resolve();
        if (jsqrLoading) return jsqrLoading;
        jsqrLoading = new Promise(function (ok, fail) {
            var s = document.createElement('script'); s.src = JSQR_URL; s.async = true;
            s.onload = function () { window.jsQR ? ok() : fail(); }; s.onerror = fail;
            document.head.appendChild(s);
        });
        return jsqrLoading;
    }
    function getDetector() {
        if (detector !== null) return detector;
        try { detector = ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['qr_code'] }) : false; } catch (e) { detector = false; }
        return detector;
    }
    /* Giải mã từ canvas/ảnh -> chuỗi hoặc ''. */
    function decodeSource(src, w, h) {
        var det = getDetector();
        if (det) return det.detect(src).then(function (r) { return r && r[0] ? r[0].rawValue : ''; }).catch(function () { return ''; });
        return loadJsQR().then(function () {
            var c = document.createElement('canvas'); c.width = w; c.height = h;
            var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h);
            var d = x.getImageData(0, 0, w, h), r = window.jsQR(d.data, w, h, { inversionAttempts: 'attemptBoth' });
            return r ? r.data : '';
        }).catch(function () { return ''; });
    }
    /* Lấy mã hồ sơ từ nội dung QR: liên kết ?ma=..., hoặc chính mã (H48.04-261206-0001 / mã cũ). */
    function extractCode(text) {
        text = String(text || '').trim();
        var m = text.match(/[?&]ma=([^&#\s]+)/i);
        if (m) { try { text = decodeURIComponent(m[1]); } catch (e) { text = m[1]; } }
        text = text.toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 24);
        return text.replace(/[^A-Z0-9]/g, '').length >= 8 ? text : '';
    }
    function stop() {
        cancelAnimationFrame(raf); raf = 0;
        if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    }
    function close() { stop(); if (modal) { modal.remove(); modal = null; } document.documentElement.style.overflow = ''; }

    function build() {
        var d = document.createElement('div'); d.className = 'qs-modal';
        d.innerHTML =
            '<div class="qs-box" role="dialog" aria-modal="true" aria-label="Quét mã QR">' +
            '<div class="qs-head"><b><i class="bi bi-qr-code-scan me-2"></i>Quét mã QR trên phiếu tiếp nhận</b><button type="button" class="qs-x" aria-label="Đóng">&times;</button></div>' +
            '<div class="qs-view"><video playsinline muted></video><div class="qs-frame"></div></div>' +
            '<div class="qs-msg" aria-live="polite">Đang mở camera…</div>' +
            '<div class="qs-act"><label class="qs-btn"><i class="bi bi-image me-1"></i>Chọn ảnh có mã QR<input type="file" accept="image/*" hidden></label>' +
            '<button type="button" class="qs-btn qs-close">Đóng</button></div></div>';
        document.body.appendChild(d); document.documentElement.style.overflow = 'hidden';
        return d;
    }
    function injectCss() {
        if (document.getElementById('qsCss')) return;
        var s = document.createElement('style'); s.id = 'qsCss';
        s.textContent = '.qs-modal{position:fixed;inset:0;z-index:99999;background:rgba(8,16,32,.78);display:flex;align-items:center;justify-content:center;padding:14px}' +
            '.qs-box{background:#fff;border-radius:18px;width:100%;max-width:440px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.45)}' +
            '.qs-head{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #e5ebf3;font-size:15px}' +
            '.qs-x{border:0;background:none;font-size:28px;line-height:1;cursor:pointer;color:#5b667a}' +
            '.qs-view{position:relative;background:#000;aspect-ratio:1/1}.qs-view video{width:100%;height:100%;object-fit:cover;display:block}' +
            '.qs-frame{position:absolute;inset:18%;border:3px solid #22a06b;border-radius:18px;box-shadow:0 0 0 999px rgba(0,0,0,.35);pointer-events:none}' +
            '.qs-msg{padding:10px 16px;font-size:14px;color:#334155;text-align:center;min-height:42px}.qs-msg.err{color:#b91c1c}.qs-msg.ok{color:#15803d;font-weight:700}' +
            '.qs-act{display:flex;gap:8px;padding:0 16px 16px}.qs-btn{flex:1;text-align:center;border:1px solid #cfd9e6;background:#f4f8fd;border-radius:12px;padding:10px;font-weight:700;font-size:14px;cursor:pointer;color:#0f3a66}';
        document.head.appendChild(s);
    }
    function open(opts) {
        opts = opts || {}; injectCss(); if (modal) close(); busy = false;
        modal = build();
        var video = modal.querySelector('video'), msg = modal.querySelector('.qs-msg');
        function say(t, c) { msg.textContent = t; msg.className = 'qs-msg' + (c ? ' ' + c : ''); }
        function done(text) {
            var code = extractCode(text), key = (String(text).match(/[?&](?:k|khoa)=([A-Za-z0-9_\-]{20,40})/) || [])[1];
            if (code && key && opts.keyedUrl) {   // QR có khóa: vào thẳng hồ sơ
                say('Đã nhận mã, đang mở hồ sơ…', 'ok'); stop();
                setTimeout(function () { location.href = opts.keyedUrl + '?ma=' + encodeURIComponent(code) + '&khoa=' + encodeURIComponent(key); }, 250);
                return true;
            }
            if (!code) { say('Mã QR này không phải mã tra cứu hồ sơ. Hãy quét đúng mã trên phiếu tiếp nhận.', 'err'); busy = false; return false; }
            say('Đã nhận mã: ' + code, 'ok'); stop();
            setTimeout(function () { close(); if (opts.onResult) opts.onResult(code); }, 350);
            return true;
        }
        modal.querySelector('.qs-x').onclick = close; modal.querySelector('.qs-close').onclick = close;
        modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
        document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });

        modal.querySelector('input[type=file]').onchange = function () {
            var f = this.files && this.files[0]; if (!f) return; say('Đang đọc ảnh…');
            var img = new Image(), url = URL.createObjectURL(f);
            img.onload = function () {
                var sc = Math.min(1, 1400 / Math.max(img.width, img.height)), w = Math.round(img.width * sc), h = Math.round(img.height * sc);
                var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
                URL.revokeObjectURL(url);
                decodeSource(c, w, h).then(function (t) { if (!t || !done(t)) say(t ? msg.textContent : 'Không tìm thấy mã QR trong ảnh. Hãy chụp rõ, đủ sáng và thấy trọn mã.', 'err'); });
            };
            img.onerror = function () { say('Không đọc được ảnh này.', 'err'); };
            img.src = url; this.value = '';
        };

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say('Trình duyệt/kết nối không hỗ trợ camera (cần HTTPS). Hãy dùng “Chọn ảnh có mã QR”.', 'err'); return; }
        navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
            .then(function (s) {
                if (!modal) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
                stream = s; video.srcObject = s; return video.play();
            })
            .then(function () {
                if (!stream) return; say('Đưa mã QR vào khung xanh…');
                if (!getDetector()) loadJsQR().catch(function () { say('Không tải được bộ giải mã. Hãy dùng “Chọn ảnh có mã QR”.', 'err'); });
                var work = document.createElement('canvas'), last = 0;
                (function tick(ts) {
                    if (!stream) return; raf = requestAnimationFrame(tick);
                    if (busy || ts - last < 160 || video.readyState < 2 || !video.videoWidth) return; last = ts; busy = true;
                    var sc = Math.min(1, 720 / video.videoWidth), w = Math.round(video.videoWidth * sc), h = Math.round(video.videoHeight * sc);
                    work.width = w; work.height = h; work.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, w, h);
                    decodeSource(work, w, h).then(function (t) { if (t) { if (!done(t)) setTimeout(function () { busy = false; }, 1500); } else busy = false; });
                })(0);
            })
            .catch(function (e) {
                say(e && e.name === 'NotAllowedError' ? 'Bạn chưa cho phép dùng camera. Hãy bật quyền camera hoặc dùng “Chọn ảnh có mã QR”.' : 'Không mở được camera. Hãy dùng “Chọn ảnh có mã QR”.', 'err');
            });
    }
    window.TTDQRScan = { open: open, close: close, extractCode: extractCode };
})();
