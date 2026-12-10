/*!
 * TTD Portal – chuyển trang / gửi form KHÔNG tải lại toàn bộ trang ("soft navigation").
 *
 * Cách hoạt động: bấm tab / liên kết / gửi form -> fetch trang mới ở nền -> thay nội dung <body> tại chỗ,
 * cập nhật URL + nút Back/Forward, chạy lại script của trang mới. Header/CSS/Bootstrap (CDN) không phải tải lại.
 * Trước khi thay trang, mọi listener (document/window), timer, requestAnimationFrame, MutationObserver
 * do script của trang CŨ tạo ra đều được gỡ để không bị chạy trùng.
 *
 * Áp dụng cho MỌI trang .php của website (hộp thư, soạn thư, chat, media, hồ sơ, đăng nhập, quản trị...).
 * Chỉ loại trừ những địa chỉ không phải trang HTML (tải file, API, đăng xuất, trang gọi video WebRTC) -> tải bình thường.
 * Khi gặp lỗi mạng / script khai báo trùng / chuyển hướng ra ngoài website: tự quay về cách tải trang bình thường.
 *
 * Tắt cho một liên kết / form: thêm thuộc tính data-no-soft.   API: window.ttdSoft.go(url) / .reload()
 */
(function () {
    'use strict';
    if (window.__ttdSoft) return;                       // bản chạy lại trong <body> mới: bỏ qua
    var self = document.currentScript;
    if (!self || !self.src || !window.fetch || !window.DOMParser || !window.URL || !window.history || !history.pushState) return;

    var BASE = new URL('../../', self.src);             // gốc website (thư mục chứa assets/)
    // Không phải trang HTML thông thường (tải file / API / đăng xuất) hoặc trang giữ thiết bị âm thanh-hình ảnh (gọi video WebRTC).
    var EXCLUDE = /(^|\/)(api|storage|SQL|config|includes|assets)\//i;
    var EXCLUDE_FILES = /(^|\/)(taixuong|truyenthong_tep|tep_trangchu|tep_giaodien|quydinhbot|sodotrang|dangxuat|cuocgoi|database|tracuu|tracuu_in)\.(php|sql)$/i;
    function eligible(u) {
        if (u.origin !== location.origin || u.pathname.indexOf(BASE.pathname) !== 0) return false;
        var rel = u.pathname.slice(BASE.pathname.length);
        if (rel === '' ) return true;                                   // trang chủ "/"
        if (EXCLUDE.test(rel) || EXCLUDE_FILES.test(rel)) return false;
        return /\.php$/i.test(rel) || rel.charAt(rel.length - 1) === '/';
    }
    // Trang hiện tại bị loại trừ (vd. gọi video) -> không can thiệp gì
    if (!eligible(new URL(location.href))) return;
    window.__ttdSoft = true;

    /* ------------------------------------------------------------------ theo dõi tài nguyên của trang */
    var reg = { ls: [], to: {}, iv: {}, raf: {}, mo: [] };
    var swapping = false, pendingReady = [];
    var nativeAdd = EventTarget.prototype.addEventListener;
    var nativeRemove = EventTarget.prototype.removeEventListener;
    var nativeSetTimeout = window.setTimeout, nativeSetInterval = window.setInterval, nativeRaf = window.requestAnimationFrame;

    // Script từ CDN (Bootstrap, Chart.js...) chạy 1 lần duy nhất cho cả phiên -> không bị gỡ khi đổi trang.
    function fromLibrary() {
        var cs = document.currentScript;
        if (!cs || !cs.src) return false;
        try { return new URL(cs.src, location.href).origin !== location.origin; } catch (e) { return false; }
    }
    function patchTarget(t) {
        t.addEventListener = function (type, fn, opts) {
            if (swapping && ((t === document && type === 'DOMContentLoaded') || (t === window && type === 'load'))) {
                if (typeof fn === 'function') pendingReady.push([t, fn]);
                else if (fn && typeof fn.handleEvent === 'function') pendingReady.push([t, fn.handleEvent.bind(fn)]);
                return;
            }
            if (!fromLibrary()) reg.ls.push({ t: t, type: type, fn: fn, opts: opts });
            return nativeAdd.call(t, type, fn, opts);
        };
    }
    // Cho phép script "sống xuyên trang" (hiệu ứng pháo hoa/hoa rơi) dùng bản gốc, không bị gỡ khi đổi trang.
    window.__ttdNative = {
        raf: nativeRaf ? nativeRaf.bind(window) : null,
        caf: window.cancelAnimationFrame ? window.cancelAnimationFrame.bind(window) : null,
        add: function (t, type, fn, o) { return nativeAdd.call(t, type, fn, o); },
        remove: function (t, type, fn, o) { return nativeRemove.call(t, type, fn, o); }
    };
    patchTarget(document);
    patchTarget(window);
    window.setTimeout = function (fn, ms) {
        var lib = fromLibrary(), args = Array.prototype.slice.call(arguments), id;
        if (typeof fn === 'function' && !lib) {
            args[0] = function () { delete reg.to[id]; return fn.apply(this, arguments); };
        }
        id = nativeSetTimeout.apply(window, args);
        if (!lib) reg.to[id] = 1;
        return id;
    };
    window.setInterval = function () {
        var id = nativeSetInterval.apply(window, arguments);
        if (!fromLibrary()) reg.iv[id] = 1;
        return id;
    };
    if (nativeRaf) window.requestAnimationFrame = function (fn) {
        var lib = fromLibrary(), id;
        var cb = lib ? fn : function (t) { delete reg.raf[id]; return fn(t); };
        id = nativeRaf.call(window, cb);
        if (!lib) reg.raf[id] = 1;
        return id;
    };
    if (window.MutationObserver) {
        var NativeMO = window.MutationObserver;
        var MO = function (cb) { var o = new NativeMO(cb); if (!fromLibrary()) reg.mo.push(o); return o; };
        MO.prototype = NativeMO.prototype;
        window.MutationObserver = MO;
    }
    ['IntersectionObserver', 'ResizeObserver'].forEach(function (nm) {
        var N = window[nm];
        if (!N) return;
        var W = function (cb, o) { var ob = new N(cb, o); if (!fromLibrary()) reg.mo.push(ob); return ob; };
        W.prototype = N.prototype;
        window[nm] = W;
    });
    function dispose() {
        reg.ls.forEach(function (r) { try { nativeRemove.call(r.t, r.type, r.fn, r.opts); } catch (e) {} });
        Object.keys(reg.to).forEach(function (k) { clearTimeout(+k); });
        Object.keys(reg.iv).forEach(function (k) { clearInterval(+k); });
        Object.keys(reg.raf).forEach(function (k) { cancelAnimationFrame(+k); });
        reg.mo.forEach(function (o) { try { o.disconnect(); } catch (e) {} });
        reg = { ls: [], to: {}, iv: {}, raf: {}, mo: [] };
    }

    /* ------------------------------------------------------------------ giao diện chờ */
    var bar = null, barTimer = 0;
    function barStart() {
        if (!bar) { bar = document.createElement('div'); bar.id = 'ttd-soft-bar'; document.documentElement.appendChild(bar); }
        clearInterval(barTimer);
        bar.style.opacity = '1'; bar.style.width = '12%';
        var w = 12;
        barTimer = nativeSetInterval(function () { w += (90 - w) * 0.12; bar.style.width = w + '%'; }, 200);
        document.documentElement.classList.add('ttd-soft-loading');
    }
    function barDone() {
        clearInterval(barTimer);
        document.documentElement.classList.remove('ttd-soft-loading');
        if (!bar) return;
        bar.style.width = '100%';
        nativeSetTimeout(function () { if (bar) { bar.style.opacity = '0'; nativeSetTimeout(function () { if (bar) bar.style.width = '0'; }, 260); } }, 180);
    }

    /* ------------------------------------------------------------------ nạp trang */
    var navId = 0, ctrl = null, curKey = location.pathname + location.search;
    var loadedLibs = {};
    function scanLibs() {   // thư viện CDN đã có trong tài liệu hiện tại (quét lúc đổi trang vì script này nạp trước chúng)
        Array.prototype.forEach.call(document.querySelectorAll('script[src]'), function (s) {
            try { var a = new URL(s.getAttribute('src'), location.href); if (a.origin !== location.origin) loadedLibs[a.href] = 1; } catch (e) {}
        });
    }
    var headKeys = [];                                   // phần tử <link rel=stylesheet>/<style> do soft-nav quản lý
    function styleKey(el, base) {
        if (el.tagName === 'LINK') {
            if ((el.getAttribute('rel') || '').toLowerCase() !== 'stylesheet' || !el.getAttribute('href')) return null;
            return 'L:' + new URL(el.getAttribute('href'), base).href;
        }
        return el.tagName === 'STYLE' ? 'S:' + el.textContent : null;
    }
    Array.prototype.forEach.call(document.head.children, function (el) {
        var k = styleKey(el, location.href);
        if (k) headKeys.push({ el: el, key: k });
    });

    (function css() {
        var st = document.createElement('style');
        st.textContent = '#ttd-soft-bar{position:fixed;left:0;top:0;height:3px;width:0;z-index:99999;background:linear-gradient(90deg,#0f6cbd,#4338ca);' +
            'box-shadow:0 0 8px rgba(15,108,189,.6);opacity:0;pointer-events:none;transition:width .25s ease,opacity .25s ease}' +
            'html.ttd-soft-loading,html.ttd-soft-loading *{cursor:progress!important}';
        document.head.appendChild(st);
    })();
    function hard(url) { barDone(); location.assign(typeof url === 'string' ? url : url.href); }
    function same(a, b) { return a.pathname === b.pathname && a.search === b.search; }

    function mergeHead(doc, base) {
        var want = {}, have = {};
        headKeys.forEach(function (h) { have[h.key] = h; });
        Array.prototype.forEach.call(doc.head.children, function (el) {
            var k = styleKey(el, base);
            if (!k) return;
            want[k] = 1;
            if (have[k]) return;
            var n = document.createElement(el.tagName);
            Array.prototype.forEach.call(el.attributes, function (a) { n.setAttribute(a.name, a.value); });
            if (el.tagName === 'LINK') n.setAttribute('href', new URL(el.getAttribute('href'), base).href); else n.textContent = el.textContent;
            document.head.appendChild(n);
            headKeys.push({ el: n, key: k });
        });
        headKeys = headKeys.filter(function (h) {
            if (want[h.key]) return true;
            if (h.el.parentNode) h.el.parentNode.removeChild(h.el);
            return false;
        });
    }
    function syncAttrs(to, from) {
        Array.prototype.slice.call(to.attributes).forEach(function (a) { if (!from.hasAttribute(a.name)) to.removeAttribute(a.name); });
        Array.prototype.forEach.call(from.attributes, function (a) { if (to.getAttribute(a.name) !== a.value) to.setAttribute(a.name, a.value); });
    }

    /* Script nội tuyến chạy lại ở trang mới: đổi const/let/class ở cấp cao nhất thành var để không báo "already been declared". */
    function lexToVar(code) {
        var out = '', i = 0, n = code.length, br = 0, pa = 0, bk = 0, last = '', nl = true, c, d, j, w;
        var REG = '(,=:[!&|?{};+-*%<>~^';
        while (i < n) {
            c = code.charAt(i); d = code.charAt(i + 1);
            if (c === '\n') { nl = true; out += c; i++; continue; }
            if (c === ' ' || c === '\t' || c === '\r') { out += c; i++; continue; }
            if (c === '/' && d === '/') { j = code.indexOf('\n', i); if (j < 0) j = n; out += code.slice(i, j); i = j; continue; }
            if (c === '/' && d === '*') { j = code.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; out += code.slice(i, j); i = j; continue; }
            if (c === '"' || c === "'") { j = i + 1; while (j < n && code.charAt(j) !== c) { if (code.charAt(j) === '\\') j++; j++; } j++; out += code.slice(i, j); i = j; last = 'a'; nl = false; continue; }
            if (c === '`') {
                var td = 0; j = i + 1;
                while (j < n) {
                    var ch = code.charAt(j);
                    if (ch === '\\') { j += 2; continue; }
                    if (td === 0 && ch === '`') break;
                    if (ch === '$' && code.charAt(j + 1) === '{') { td++; j += 2; continue; }
                    if (td > 0 && ch === '}') { td--; j++; continue; }
                    if (td > 0 && ch === '`') { j++; while (j < n && code.charAt(j) !== '`') { if (code.charAt(j) === '\\') j++; j++; } }
                    j++;
                }
                j++; out += code.slice(i, j); i = j; last = 'a'; nl = false; continue;
            }
            if (c === '/' && (last === '' || REG.indexOf(last) >= 0)) {   // biểu thức chính quy
                j = i + 1; var cls = false;
                while (j < n) { var q = code.charAt(j); if (q === '\\') { j += 2; continue; } if (q === '[') cls = true; else if (q === ']') cls = false; else if (q === '/' && !cls) break; else if (q === '\n') break; j++; }
                j++; while (j < n && /[a-z]/i.test(code.charAt(j))) j++;
                out += code.slice(i, j); i = j; last = 'a'; nl = false; continue;
            }
            if (/[A-Za-z_$]/.test(c)) {
                j = i; while (j < n && /[\w$]/.test(code.charAt(j))) j++;
                w = code.slice(i, j);
                var top = br === 0 && pa === 0 && bk === 0 && last !== '.' && (nl || last === '' || last === ';' || last === '}');
                if (top && (w === 'const' || w === 'let') && /^\s+[\w$\[{]/.test(code.slice(j, j + 40))) w = 'var';
                else if (top && w === 'class' && /^\s+[A-Za-z_$][\w$]*/.test(code.slice(j, j + 60))) {
                    var m = /^\s+([A-Za-z_$][\w$]*)/.exec(code.slice(j, j + 60)); w = 'var ' + m[1] + ' = class';
                }
                out += w; i = j; last = 'a'; nl = false; continue;
            }
            if (c === '{') br++; else if (c === '}') br--; else if (c === '(') pa++; else if (c === ')') pa--; else if (c === '[') bk++; else if (c === ']') bk--;
            out += c; i++; last = c; nl = false;
        }
        return out;
    }

    function runScripts(base) {
        // Chạy tuần tự đúng thứ tự tài liệu. Script do DOMParser/importNode tạo ra bị đánh dấu "không chạy" nên phải dựng lại.
        var list = Array.prototype.slice.call(document.body.querySelectorAll('script'));
        var redecl = false;
        function onErr(ev) { if (/already been declared/i.test(String(ev.message || ''))) redecl = true; }
        nativeAdd.call(window, 'error', onErr);
        function step(i) {
            if (i >= list.length) return Promise.resolve();
            var old = list[i], type = (old.getAttribute('type') || '').toLowerCase();
            if (type && type !== 'text/javascript' && type !== 'application/javascript' && type !== 'module') return step(i + 1);   // JSON, template...
            var n = document.createElement('script');
            Array.prototype.forEach.call(old.attributes, function (a) { n.setAttribute(a.name, a.value); });
            var src = old.getAttribute('src');
            if (src) {
                var abs = new URL(src, base);
                if (/ttd-soft-nav\.js/.test(abs.pathname)) { old.parentNode.removeChild(old); return step(i + 1); }   // chính script này đã nạp rồi
                if (abs.origin !== location.origin) {
                    if (loadedLibs[abs.href]) { old.parentNode.removeChild(old); return step(i + 1); }   // thư viện CDN đã nạp
                    loadedLibs[abs.href] = 1;
                }
                n.setAttribute('src', abs.href);
                n.async = false;
                return new Promise(function (res) {
                    n.onload = n.onerror = function () { res(); };
                    old.parentNode.replaceChild(n, old);
                }).then(function () { return step(i + 1); });
            }
            n.textContent = type === 'module' ? old.textContent : lexToVar(old.textContent);
            old.parentNode.replaceChild(n, old);                 // chạy đồng bộ ngay khi chèn
            return step(i + 1);
        }
        return step(0).then(function () { nativeRemove.call(window, 'error', onErr); return redecl; },
                            function () { nativeRemove.call(window, 'error', onErr); return redecl; });
    }

    function swap(html, final, o) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        if (!doc.body || !doc.querySelector('body > *')) return hard(final);
        scanLibs();
        dispose();
        Array.prototype.forEach.call(document.querySelectorAll('video,audio'), function (m) {   // tránh tiếng/hình còn chạy ngầm sau khi đổi trang
            try { m.pause(); m.removeAttribute('src'); m.load(); } catch (e) {}
        });
        // Đổi URL TRƯỚC khi chèn nội dung để đường dẫn tương đối (../assets/...) tính đúng theo trang mới.
        if (o.push === false) { /* popstate: URL đã đổi sẵn */ }
        else if (final.href === location.href) history.replaceState({ ttdSoft: 1, y: 0 }, '', final.href);
        else history.pushState({ ttdSoft: 1, y: 0 }, '', final.href);
        curKey = final.pathname + final.search;
        mergeHead(doc, final);
        document.title = doc.title || document.title;
        syncAttrs(document.body, doc.body);
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        // <script> trong <head> của trang mới (cấu hình, thư viện) cũng phải chạy: chuyển lên đầu <body>.
        Array.prototype.slice.call(doc.head.querySelectorAll('script')).reverse().forEach(function (hs) { doc.body.insertBefore(hs, doc.body.firstChild); });
        Array.prototype.slice.call(doc.body.childNodes).forEach(function (n) { document.body.appendChild(document.importNode(n, true)); });
        swapping = true; pendingReady = [];
        return runScripts(final).then(function (redecl) {
            swapping = false;
            if (redecl) return hard(final);                      // script khai báo trùng: nạp lại bình thường cho chắc
            var q = pendingReady; pendingReady = [];
            q.forEach(function (p) { try { p[1].call(p[0], new Event(p[0] === document ? 'DOMContentLoaded' : 'load')); } catch (e) { console.error(e); } });
            if (final.hash && document.getElementById(decodeURIComponent(final.hash.slice(1)))) {
                document.getElementById(decodeURIComponent(final.hash.slice(1))).scrollIntoView();
            } else {
                window.scrollTo(0, o.keepScroll ? (o.y || 0) : 0);
            }
            barDone();
            document.dispatchEvent(new CustomEvent('ttd:soft-nav', { detail: { url: final.href } }));
        });
    }

    function download(resp) {
        var cd = resp.headers.get('content-disposition') || '', name = 'download';
        var m = /filename\*=UTF-8''([^;]+)/i.exec(cd) || /filename="?([^";]+)"?/i.exec(cd);
        if (m) { try { name = decodeURIComponent(m[1]); } catch (e) { name = m[1]; } }
        return resp.blob().then(function (b) {
            var a = document.createElement('a'), u = URL.createObjectURL(b);
            a.href = u; a.download = name; document.body.appendChild(a); a.click();
            nativeSetTimeout(function () { URL.revokeObjectURL(u); a.parentNode && a.parentNode.removeChild(a); }, 1500);
            barDone();
        });
    }

    /** o = { method, body, push (false khi Back/Forward), keepScroll, y } */
    function go(url, o) {
        o = o || {};
        var u = new URL(url, location.href), method = (o.method || 'GET').toUpperCase();
        if (!eligible(u)) { if (method === 'GET') return hard(u); return false; }
        try { history.replaceState(Object.assign({}, history.state || {}, { ttdSoft: 1, y: window.pageYOffset }), ''); } catch (e) {}
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        ctrl = window.AbortController ? new AbortController() : null;
        var my = ++navId;
        barStart();
        var init = { method: method, credentials: 'same-origin', cache: 'no-cache', redirect: 'follow', headers: { 'X-TTD-Soft': '1' } };
        if (ctrl) init.signal = ctrl.signal;
        if (method !== 'GET' && o.body) init.body = o.body;
        return fetch(u.href, init).then(function (resp) {
            if (my !== navId) return;
            var final = new URL(resp.url || u.href), ct = resp.headers.get('content-type') || '';
            if (/attachment/i.test(resp.headers.get('content-disposition') || '') || (ct && !/html/i.test(ct))) {
                return method === 'GET' ? hard(final) : download(resp);   // xuất Excel/PDF qua form POST: tải file, ở lại trang
            }
            if (resp.status === 503 || !eligible(final)) return hard(final);   // bảo trì / chuyển hướng sang đăng nhập, hộp thư...
            return resp.text().then(function (html) {
                if (my !== navId) return;
                var sameUrl = same(final, new URL(location.href)), back = o.push === false;
                // Back/Forward: về vị trí cuộn cũ; nạp lại đúng trang đang xem (gửi form xong chuyển về chính nó): giữ vị trí; còn lại: lên đầu trang
                return swap(html, final, { push: o.push, keepScroll: back || sameUrl, y: back ? (o.y || 0) : window.pageYOffset });
            });
        }).catch(function (err) {
            if (my !== navId || (err && err.name === 'AbortError')) return;
            barDone();
            if (method === 'GET') return hard(u);
            alert('Không gửi được yêu cầu (lỗi mạng). Vui lòng kiểm tra kết nối rồi thử lại.');
        });
    }

    /* ------------------------------------------------------------------ chặn click liên kết / submit form */
    nativeAdd.call(document, 'click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('data-no-soft') || a.hasAttribute('data-bs-toggle')) return;
        var h = a.getAttribute('href');
        if (!h || h.charAt(0) === '#' || /^(javascript|mailto|tel|blob|data):/i.test(h)) return;
        var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
        if (!eligible(u)) return;
        if (u.hash && same(u, new URL(location.href))) return;           // neo trong cùng trang
        e.preventDefault();
        go(u.href, { push: true });
    });

    function softSubmit(f, sub) {
        if (!f || f.hasAttribute('data-no-soft') || (f.target && f.target !== '_self') || (sub && sub.hasAttribute && sub.hasAttribute('formtarget'))) return false;
        var method = ((sub && sub.getAttribute && sub.getAttribute('formmethod')) || f.getAttribute('method') || 'GET').toUpperCase();
        var action = (sub && sub.getAttribute && sub.getAttribute('formaction')) || f.getAttribute('action') || location.href;
        var u; try { u = new URL(action, location.href); } catch (x) { return false; }
        if (!eligible(u) || (method !== 'GET' && method !== 'POST')) return false;
        var fd;
        try { fd = new FormData(f, sub || undefined); }
        catch (x) { fd = new FormData(f); if (sub && sub.name) fd.append(sub.name, sub.value); }
        if (method === 'GET') {
            var qs = new URLSearchParams();
            fd.forEach(function (v, k) { if (typeof v === 'string') qs.append(k, v); });
            u.search = qs.toString();
            go(u.href, { push: true });
        } else {
            go(u.href, { method: 'POST', body: fd, push: true });
        }
        return true;
    }
    nativeAdd.call(document, 'submit', function (e) {
        if (e.defaultPrevented || !(e.target instanceof HTMLFormElement)) return;
        if (softSubmit(e.target, e.submitter)) { e.target.__ttdSoft = true; e.preventDefault(); }
    });
    // form.submit() gọi từ script (vd. onchange="this.form.submit()") không phát sinh sự kiện submit
    var nativeFormSubmit = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () { if (!softSubmit(this, null)) nativeFormSubmit.call(this); };

    nativeAdd.call(window, 'popstate', function () {
        var u = new URL(location.href), key = u.pathname + u.search;
        if (key === curKey) return;                                       // chỉ đổi #hash
        var y = (history.state && history.state.y) || 0;
        if (!eligible(u)) return location.reload();
        go(u.href, { push: false, y: y });
    });
    try { history.scrollRestoration = 'manual'; history.replaceState(Object.assign({}, history.state || {}, { ttdSoft: 1, y: 0 }), ''); } catch (e) {}

    window.ttdSoft = {
        go: function (url) { return go(url, { push: true }); },
        reload: function () { return go(location.href, { push: true }); },
        eligible: function (url) { return eligible(new URL(url, location.href)); }
    };
})();
