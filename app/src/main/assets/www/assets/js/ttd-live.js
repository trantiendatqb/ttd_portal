/*!
 * TTD Portal – TRANG LUÔN SỐNG: tự cập nhật nội dung mới mà không cần tải lại trang.
 *
 * Cách hoạt động (chạy cho MỌI trang đã đăng nhập qua render_app_header):
 *   1. Sau khi trang nạp xong, lấy một "ảnh chụp" HTML của chính trang này từ máy chủ (baseline).
 *   2. Định kỳ (10 giây khi đang xem tab; tạm dừng khi tab bị ẩn; kiểm tra ngay khi quay lại tab / có mạng lại)
 *      lấy lại HTML trang, so sánh với bản đã áp dụng và CHỈ thay đúng phần thay đổi (một dòng bảng, một thẻ, một khối...).
 *   3. Không bao giờ phá thao tác của người dùng: bỏ qua khi đang gõ / có ô nhập chưa lưu / đang mở hộp thoại,
 *      menu, hoặc vừa bấm chuột. Phần nào chưa thay được sẽ tự thử lại ở lần kế tiếp.
 *   4. Khối có script / biểu đồ / video / tab-bootstrap (không thay tại chỗ an toàn được) -> dùng "soft reload"
 *      của ttd-soft-nav.js (giữ vị trí cuộn) khi người dùng đã rảnh tay.
 *
 * Tắt cho một trang:      <body data-live="off">
 * Tắt cho một vùng:       thêm data-live-skip (vùng đó không bao giờ bị thay)
 * Đổi chu kỳ (giây):      <body data-live-interval="15">
 * Sự kiện:                document 'ttd:live-updated' (detail.changed = số khối đã thay) -> trang tự vẽ lại phần của mình nếu cần.
 * API:                    window.ttdLive.check() / .stop() / .start()
 */
(function () {
    'use strict';
    if (!window.fetch || !window.DOMParser || !window.WeakMap) return;
    if (window.__ttdLive && window.__ttdLive.stop) { try { window.__ttdLive.stop(); } catch (e) {} }

    var OFF_PAGES = /(^|\/)(hopthu|soanthu|trochuyen|truyenthong_phat|hosocanhan|dangnhap|dangxuat|doimatkhau|taixuong|index)\.php$|\/xacthuc\//i;
    var SKIP_SEL = 'script,style,link,meta,noscript,template,header.ttd-appbar,.ttd-appbar,.ttd-nav,.ttd-nav-backdrop,.ttd-ticker,[class*="ttd-ticker"],' +
        '.ttd-theme-banner,.ttd-deco-strip,.ttd-fx-canvas,.ttd-export-fab,.ttd-export-toast,.ttd-tbl-tools,#ttd-soft-bar,#ttd-print-frame,#ttd-shield,' +
        '#ttdBellMount,.modal,.modal-backdrop,.offcanvas,.offcanvas-backdrop,.toast,.toast-container,.fab-compose,[data-live-skip],.no-live';
    var BASE_MS = 10000, MAX_MS = 40000, MIN_GAP = 3000, RELOAD_IDLE = 15000, RELOAD_GAP = 30000, MAX_DEPTH = 7;

    var me = { stopped: false };
    var gen = {};            // dấu nhận diện phiên bản này (so sánh khi fetch trả về muộn)
    var timer = 0, busy = false, based = false, lastRun = 0, lastReload = 0, lastTouch = Date.now(), lastDown = 0;
    var quiet = 0, fails = 0, scriptText = '';
    var sigCache = new WeakMap();

    function isOff() {
        var b = document.body;
        if (!b || b.getAttribute('data-live') === 'off') return true;
        return OFF_PAGES.test(location.pathname);
    }
    function interval() {
        var b = parseFloat(document.body && document.body.getAttribute('data-live-interval'));
        var base = b > 2 ? b * 1000 : BASE_MS;
        return Math.min(MAX_MS, base * (1 + Math.min(quiet, 8) * 0.4)) + Math.random() * 800;
    }

    /* ---------------------------------------------------------------- chữ ký nội dung */
    var VOLATILE_CLS = /^(show|active|open|opened|collapsed|collapsing|collapse|d-none|fade|in|focus|hover|disabled|selected|is-.+|was-validated|ttd-.*-(on|open|loading))$/;
    function sigOf(n) {   // chữ ký để ghép cặp nút giữa DOM đang chạy và HTML máy chủ
        var cls = (n.getAttribute('class') || '').split(/\s+/).filter(function (c) { return c && !VOLATILE_CLS.test(c); }).sort().join('.');
        return n.tagName + '#' + (n.id || '') + '.' + cls;
    }
    function contentSig(n) {   // chữ ký NỘI DUNG của một nút máy chủ (bỏ phần luôn thay đổi: đồng hồ, token...)
        var c = sigCache.get(n);
        if (c !== undefined) return c;
        var k = n.cloneNode(true);
        if (k.querySelectorAll) {
            Array.prototype.forEach.call(k.querySelectorAll('script,style,noscript,[data-live-skip]'), function (x) { x.remove(); });
            Array.prototype.forEach.call(k.querySelectorAll('.js-realtime-now,#liveClockHeader,[data-live-time]'), function (x) { x.textContent = ''; });
            Array.prototype.forEach.call(k.querySelectorAll('input[name*="csrf" i],input[name*="token" i],input[name*="nonce" i]'), function (x) { x.setAttribute('value', ''); });
            Array.prototype.forEach.call(k.querySelectorAll('[nonce]'), function (x) { x.removeAttribute('nonce'); });
        }
        c = k.outerHTML;
        sigCache.set(n, c);
        return c;
    }

    function kids(p) {
        return Array.prototype.filter.call(p.children || [], function (e) { return !e.matches(SKIP_SEL); });
    }
    /** Ghép các nút con máy chủ (N) với nút con đang chạy (L) theo thứ tự + chữ ký. Trả về null nếu không ghép hết. */
    function pair(L, N) {
        var ls = kids(L), ns = kids(N), out = [], j = 0;
        for (var i = 0; i < ns.length; i++) {
            var want = sigOf(ns[i]), found = -1;
            for (var k = j; k < ls.length && k < j + 8; k++) { if (sigOf(ls[k]) === want) { found = k; break; } }
            if (found < 0) return null;
            out.push([ls[found], ns[i]]);
            j = found + 1;
        }
        return out;
    }

    /** Đánh dấu "nút này khớp với bản máy chủ có chữ ký s" cho cả cây (đến chỗ ghép cặp được). */
    function stamp(L, N, depth) {
        L.__ttdSig = contentSig(N);
        if (depth >= MAX_DEPTH || L.tagName !== N.tagName) return;
        var ps = pair(L, N);
        if (!ps) return;
        ps.forEach(function (p) { stamp(p[0], p[1], depth + 1); });
    }

    /* ---------------------------------------------------------------- an toàn khi thay */
    var STATEFUL = '[data-bs-toggle="tab"],[data-bs-toggle="pill"],[role="tablist"],.nav-tabs,.accordion,[data-bs-toggle="collapse"],.carousel,.dropdown-menu.show,.collapse.show,.tooltip,.popover';
    var HEAVY = 'script,canvas,iframe,video,audio,object,embed,svg[data-chart]';
    function controlsDirty(root) {
        var els = root.querySelectorAll('input,select,textarea,[contenteditable="true"]');
        for (var i = 0; i < els.length; i++) {
            var e = els[i], t = (e.type || '').toLowerCase();
            if (t === 'hidden' || t === 'submit' || t === 'button' || t === 'reset' || t === 'image') continue;
            if (e === document.activeElement) return true;
            if (e.isContentEditable && e.tagName !== 'INPUT') return true;
            if (t === 'checkbox' || t === 'radio') { if (e.checked !== e.defaultChecked) return true; }
            else if (e.tagName === 'SELECT') { for (var o = 0; o < e.options.length; o++) if (e.options[o].selected !== e.options[o].defaultSelected) return true; }
            else if (e.value !== e.defaultValue) return true;
        }
        return false;
    }
    function scriptUsesIds(root) {   // có phần tử nào trong khối được script của trang gọi theo id không?
        if (!scriptText) return false;
        var els = root.querySelectorAll('[id]'), own = root.id ? [root] : [];
        els = own.concat(Array.prototype.slice.call(els));
        for (var i = 0; i < els.length; i++) {
            var id = els[i].id;
            if (id && (scriptText.indexOf("'" + id + "'") >= 0 || scriptText.indexOf('"' + id + '"') >= 0 || scriptText.indexOf('`' + id + '`') >= 0 ||
                scriptText.indexOf('#' + id) >= 0 || scriptText.indexOf('getElementById(' + id) >= 0)) return true;
        }
        return false;
    }
    /** 'ok' thay được; 'busy' người dùng đang thao tác (thử lại sau); 'heavy' phải soft-reload. */
    function judge(L, N) {
        if (L.contains(document.activeElement) && document.activeElement !== document.body && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return 'busy';
        if (controlsDirty(L)) return 'busy';
        if (L.querySelector('.dropdown-menu.show,.collapsing')) return 'busy';
        if (N.querySelector(HEAVY) || L.querySelector(HEAVY) || L.matches(HEAVY)) return 'heavy';
        if (L.querySelector(STATEFUL) || N.querySelector(STATEFUL) || scriptUsesIds(L)) return 'heavy';
        return 'ok';
    }

    /* ---------------------------------------------------------------- so sánh & thay */
    var res = null;   // kết quả một vòng: {changed, busy, heavy}
    function replace(L, N) {
        var v = judge(L, N);
        if (v === 'busy') { res.busy++; return false; }
        if (v === 'heavy') { res.heavy++; return false; }
        var fresh = document.importNode(N, true);
        Array.prototype.forEach.call(fresh.querySelectorAll('script'), function (s) { s.remove(); });
        stamp(fresh, N, 0);
        L.parentNode.replaceChild(fresh, L);
        res.changed++;
        return true;
    }
    function walk(L, N, depth) {
        var s = contentSig(N);
        if (L.__ttdSig === s) return true;                      // đã đúng bản mới nhất
        if (L.__ttdSig === undefined) { stamp(L, N, depth); return true; }   // chưa từng đối chiếu: coi là khớp
        if (depth < MAX_DEPTH && L.tagName === N.tagName) {
            var ps = pair(L, N);
            if (ps && ps.length && ps.every(function (p) { return p[0].__ttdSig !== undefined; })) {
                var allOk = true;
                ps.forEach(function (p) { if (!walk(p[0], p[1], depth + 1)) allOk = false; });
                if (allOk) L.__ttdSig = s;
                return allOk;
            }
        }
        return replace(L, N);
    }
    var lastFull;
    function reconcile(doc, baseline) {
        var body = document.body;
        var full = kids(doc.body).map(contentSig).join('');
        var prevFull = lastFull; lastFull = full;
        var ps = pair(body, doc.body);
        if (!ps) {                                              // không ghép cặp được: chỉ coi là thay đổi khi HTML máy chủ thật sự đổi
            if (!baseline && prevFull !== undefined && prevFull !== full) res.heavy++;
            return;
        }
        ps.forEach(function (p) {
            if (baseline) stamp(p[0], p[1], 1); else walk(p[0], p[1], 1);
        });
    }

    /* ---------------------------------------------------------------- vòng lặp */
    function userBusy() {
        if (document.hidden || !navigator.onLine) return true;
        if (document.querySelector('.modal.show,.offcanvas.show')) return true;
        if (document.querySelector('.ttd-export-panel.open')) return true;
        if (Date.now() - lastDown < 1500) return true;
        return false;
    }
    function fetchDoc() {
        return fetch(location.href, { cache: 'no-store', credentials: 'same-origin', redirect: 'follow', headers: { 'X-TTD-Live': '1', 'X-Requested-With': 'ttd-live' } })
            .then(function (r) {
                var ct = r.headers.get('content-type') || '';
                var final;
                try { final = new URL(r.url); } catch (e) { final = null; }
                if (!r.ok || !/html/i.test(ct) || (final && final.pathname !== location.pathname)) { var er = new Error('skip'); er.status = r.status; er.moved = true; throw er; }
                return r.text();
            })
            .then(function (html) { return new DOMParser().parseFromString(html, 'text/html'); });
    }
    function collectScripts() {
        var t = '';
        Array.prototype.forEach.call(document.querySelectorAll('script:not([src])'), function (s) { t += s.textContent + '\n'; });
        scriptText = t;
    }
    function tick(force) {
        if (me.stopped || busy) return schedule();
        var now = Date.now();
        if (!force && now - lastRun < MIN_GAP) return schedule();
        if (userBusy()) return schedule();
        busy = true; lastRun = now;
        var path = location.pathname + location.search, myGen = gen;
        fetchDoc().then(function (doc) {
            if (me.stopped || myGen !== gen || path !== location.pathname + location.search) return;
            fails = 0;
            if (!doc.body) return;
            collectScripts();
            res = { changed: 0, busy: 0, heavy: 0 };
            if (!based) { reconcile(doc, true); based = true; return; }
            if (userBusy()) return;
            reconcile(doc, false);
            if (res.changed) {
                quiet = 0;
                try { if (window.TTDExport && TTDExport.refresh) TTDExport.refresh(); } catch (e) {}
                document.dispatchEvent(new CustomEvent('ttd:live-updated', { detail: { changed: res.changed } }));
            } else quiet++;
            if (res.heavy && !res.busy) softReload();
            if (res.busy) quiet = 0;   // đang chờ người dùng xong -> kiểm tra dày hơn
        }).catch(function (e) {
            // bị chuyển hướng (hết phiên đăng nhập) / lỗi máy chủ: giãn dần, không làm phiền người dùng
            fails += (e && e.moved) ? 4 : 1;
        }).then(function () { busy = false; schedule(); });
    }
    function softReload() {
        var now = Date.now();
        if (now - lastReload < RELOAD_GAP || now - lastTouch < RELOAD_IDLE) return;
        if (controlsDirty(document.body) || userBusy()) return;
        if (!(window.ttdSoft && ttdSoft.eligible && ttdSoft.eligible(location.href))) return;
        var key = 'ttdLiveRl:' + location.pathname, hist = [];
        try { hist = JSON.parse(sessionStorage.getItem(key) || '[]').filter(function (t) { return now - t < 300000; }); } catch (e) {}
        if (hist.length >= 3) return;   // nội dung đổi liên tục sau mỗi lần nạp (vd. có đồng hồ/ngẫu nhiên): không reload nữa
        hist.push(now);
        try { sessionStorage.setItem(key, JSON.stringify(hist)); } catch (e) {}
        lastReload = now;
        ttdSoft.reload();   // thay thân trang, chạy lại script, giữ vị trí cuộn; instance live mới tự khởi động lại
    }
    function schedule() {
        clearTimeout(timer);
        if (me.stopped) return;
        var wait = fails >= 8 ? 120000 : fails ? Math.min(60000, interval() * (1 + fails)) : interval();
        timer = setTimeout(function () { tick(false); }, wait);
    }
    function onTouch() { lastTouch = Date.now(); quiet = 0; }
    function onDown() { lastDown = Date.now(); lastTouch = lastDown; }
    function onWake() { if (!document.hidden && based) tick(false); }

    function start() {
        if (me.stopped || isOff()) return;
        document.addEventListener('visibilitychange', onWake);
        window.addEventListener('online', onWake);
        window.addEventListener('focus', onWake);
        ['pointerdown', 'touchstart', 'mousedown'].forEach(function (t) { document.addEventListener(t, onDown, { passive: true, capture: true }); });
        ['keydown', 'wheel', 'scroll', 'touchmove'].forEach(function (t) { document.addEventListener(t, onTouch, { passive: true, capture: true }); });
        // baseline sau khi script của trang chạy xong, rồi vào vòng lặp
        setTimeout(function () { collectScripts(); tick(true); }, 1500);
    }
    function stop() { me.stopped = true; clearTimeout(timer); }

    var api = {
        stop: stop,
        start: function () { me.stopped = false; start(); },
        check: function () { tick(true); },
        stats: function () { return { based: based, quiet: quiet, fails: fails }; }
    };
    window.__ttdLive = api;
    window.ttdLive = api;
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
