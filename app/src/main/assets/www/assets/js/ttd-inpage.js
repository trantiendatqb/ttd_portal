/*!
 * TTD Portal – MỌI liên kết / cửa sổ bật lên đều mở NGAY TRONG PORTAL, không đưa ra tab hay cửa sổ ngoài.
 *
 *  1. Liên kết target="_blank" tới trang của portal  -> chuyển trang tức thời (soft-nav) ngay trong tab hiện tại.
 *  2. Liên kết tới trang không đi qua soft-nav (trang khách tra cứu, phiếu in, xem trước...) hoặc ra website ngoài
 *     -> mở trong KHUNG XEM của portal (iframe tải ngầm, thanh tiến độ, nút Quay lại / Tải lại / Sao chép liên kết).
 *  3. window.open(...) (trình phát nhỏ, cuộc gọi nhóm...) -> bảng nổi kéo thả được, thu nhỏ được, SỐNG XUYÊN TRANG:
 *     đổi trang trong portal (soft-nav) thì nhạc/video/cuộc gọi vẫn chạy tiếp.
 *  Khung xem gắn vào <html> (không phải <body>) nên không bị soft-nav thay mất.
 *
 *  Thuộc tính HTML:  data-ttd-view  = ép mở trong khung xem (giữ nguyên trang đang làm việc, vd. xem trước trang công khai)
 *                    data-ttd-float = mở thành bảng nổi    data-no-inpage = không can thiệp liên kết này
 *  API: ttdInpage.open(url, {title}) · ttdInpage.float(url, {name,width,height,title,confirmClose}) · ttdInpage.close(name)
 *  Cấu hình (tuỳ chọn, đặt trước khi nạp script): window.TTD_INPAGE = { externalFallback: false }
 *     externalFallback = true thì khung xem hiện thêm nút "Mở tab ngoài" cho trang bên ngoài chặn nhúng (mặc định TẮT).
 */
(function () {
    'use strict';
    if (window.__ttdInpage) return;
    window.__ttdInpage = true;

    var D = document, H = D.documentElement, CFG = window.TTD_INPAGE || {};
    var nat = window.__ttdNative;                     // từ ttd-soft-nav.js: listener "sống xuyên trang"
    function on(t, type, fn, o) { if (nat && nat.add) nat.add(t, type, fn, o); else t.addEventListener(type, fn, o); }
    var nativeOpen = window.open;
    var INTERNAL_FILES = /(^|\/)(download|media_file|site_asset|theme_asset|logout|robots|sitemap)\.php$|(^|\/)(api|storage|SQL|config|includes|assets)\//i;

    /* ------------------------------------------------------------------ CSS */
    var css = D.createElement('style');
    css.id = 'ttdv-css';
    css.textContent =
        '.ttdv-wrap{position:fixed;inset:0;z-index:100000;display:none;align-items:center;justify-content:center;background:rgba(10,14,24,.55);backdrop-filter:blur(2px)}' +
        '.ttdv-wrap.open{display:flex}' +
        '.ttdv{display:flex;flex-direction:column;background:#fff;color:#1b2333;border-radius:12px;overflow:hidden;box-shadow:0 18px 60px rgba(0,0,0,.4);font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
        '.ttdv-modal{width:min(1200px,96vw);height:min(92vh,980px)}' +
        '.ttdv-float{position:fixed;z-index:100000;display:none;min-width:260px;min-height:120px;resize:both;border:1px solid rgba(0,0,0,.18)}' +
        '.ttdv-float.open{display:flex}' +
        '.ttdv-bar{display:flex;align-items:center;gap:4px;padding:6px 8px;background:#0f6cbd;color:#fff;flex:0 0 auto;user-select:none}' +
        '.ttdv-float .ttdv-bar{cursor:move;touch-action:none}' +
        '.ttdv-bar button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-width:32px;height:32px;padding:0 8px;border-radius:8px;cursor:pointer;color:#fff;font-size:15px}' +
        '.ttdv-bar button:hover,.ttdv-bar button:focus-visible{background:rgba(255,255,255,.2)}' +
        '.ttdv-bar button[disabled]{opacity:.4;pointer-events:none}' +
        '.ttdv-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;padding:0 6px}' +
        '.ttdv-body{position:relative;flex:1 1 auto;min-height:0;background:#f3f5f9}' +
        '.ttdv-body iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff;opacity:0;transition:opacity .2s}' +
        '.ttdv-body.ready iframe{opacity:1}' +
        '.ttdv.drag iframe,.ttdv.sizing iframe{pointer-events:none}' +
        '.ttdv-prog{position:absolute;left:0;top:0;height:3px;width:0;background:linear-gradient(90deg,#4cc3ff,#fff);z-index:2;transition:width .3s ease,opacity .3s ease}' +
        '.ttdv-hint{display:none;position:absolute;left:0;right:0;bottom:0;z-index:3;padding:8px 12px;background:#fff8e1;color:#5d4500;border-top:1px solid #f0d78a;font-size:13px;align-items:center;gap:8px}' +
        '.ttdv-hint.show{display:flex}.ttdv-hint span{flex:1}' +
        '.ttdv-hint button{all:unset;cursor:pointer;padding:4px 10px;border-radius:6px;background:#0f6cbd;color:#fff;font-size:12.5px}' +
        '.ttdv-min .ttdv-body,.ttdv-min .ttdv-hint{display:none}.ttdv-float.ttdv-min{resize:none;min-height:0;height:auto!important}' +
        '.ttdv-lock{overflow:hidden!important}' +
        '@media (max-width:700px){.ttdv-modal{width:100vw;height:100dvh;border-radius:0}.ttdv-float:not(.ttdv-min){inset:0!important;width:auto!important;height:auto!important;border-radius:0;resize:none}}';
    H.appendChild(css);

    /* ------------------------------------------------------------------ tiện ích */
    function el(tag, cls, html) { var e = D.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
    function btn(icon, label, fn) {
        var b = el('button', '', '<i class="bi ' + icon + '" aria-hidden="true"></i>');
        b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
        b.addEventListener('click', function (e) { e.stopPropagation(); fn(e); });
        return b;
    }
    function copyText(t, done) {
        function fallback() {
            var ta = el('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0;left:-999px';
            D.body.appendChild(ta); ta.select();
            try { D.execCommand('copy'); } catch (e) {}
            ta.remove(); if (done) done();
        }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { if (done) done(); }, fallback);
        else fallback();
    }
    function toUrl(u) { try { return new URL(u, location.href); } catch (e) { return null; } }
    function isInternal(u) { return u.origin === location.origin; }

    // Trang ngoài thường cấm nhúng (X-Frame-Options): đổi sang địa chỉ "embed" chính thức khi có.
    function externalEmbed(u) {
        var h = u.hostname.replace(/^www\./, ''), m;
        if (h === 'youtube.com' || h === 'm.youtube.com') {
            if (u.pathname === '/watch' && (m = u.searchParams.get('v'))) return 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(m) + '?autoplay=1&rel=0';
        } else if (h === 'youtu.be' && u.pathname.length > 1) {
            return 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(u.pathname.slice(1)) + '?autoplay=1&rel=0';
        } else if ((h === 'google.com' || h === 'maps.google.com') && /^\/maps/.test(u.pathname)) {
            var q = u.searchParams.get('query') || u.searchParams.get('q');
            if (q) return 'https://www.google.com/maps?q=' + encodeURIComponent(q) + '&output=embed';
        }
        return u.href;
    }

    /* ------------------------------------------------------------------ bảng / khung xem */
    var panels = {};          // theo tên: 'main' (khung xem) hoặc tên cửa sổ (ttdcall, ttd_media_player...)
    var modalOpen = null, pushed = false, ignorePop = 0, lastFocus = null, topZ = 100000;

    function Panel(name, mode, o) {
        var p = this;
        p.name = name; p.mode = mode; p.o = o || {}; p.url = ''; p.ext = false; p.hist = 0;
        p.root = el('div', 'ttdv ' + (mode === 'modal' ? 'ttdv-modal' : 'ttdv-float'));
        p.root.setAttribute('role', 'dialog'); p.root.setAttribute('aria-label', 'Khung xem trong portal');
        var bar = el('div', 'ttdv-bar');
        p.backB = btn('bi-arrow-left', 'Trang trước trong khung', function () { try { p.frame.contentWindow.history.back(); } catch (e) {} });
        p.reloadB = btn('bi-arrow-clockwise', 'Tải lại', function () { p.load(p.url, true); });
        p.title = el('div', 'ttdv-title');
        p.copyB = btn('bi-link-45deg', 'Sao chép liên kết', function () {
            copyText(p.shownUrl(), function () { p.copyB.title = 'Đã sao chép'; p.copyB.firstChild.className = 'bi bi-check2'; setTimeout(function () { p.copyB.firstChild.className = 'bi bi-link-45deg'; p.copyB.title = 'Sao chép liên kết'; }, 1400); });
        });
        p.minB = btn('bi-dash-lg', 'Thu nhỏ / mở rộng', function () { p.root.classList.toggle('ttdv-min'); });
        p.closeB = btn('bi-x-lg', 'Đóng', function () { p.requestClose(); });
        bar.appendChild(p.backB); bar.appendChild(p.reloadB); bar.appendChild(p.title); bar.appendChild(p.copyB);
        if (mode === 'float') bar.appendChild(p.minB);
        bar.appendChild(p.closeB);
        p.body = el('div', 'ttdv-body');
        p.prog = el('div', 'ttdv-prog');
        p.hint = el('div', 'ttdv-hint', '<span>Trang bên ngoài này có thể không cho hiển thị trong khung (Facebook, Zalo, Google...). Nếu khung đang trống, hãy sao chép liên kết.</span>');
        var hb = el('button', '', 'Sao chép liên kết'); hb.type = 'button'; hb.addEventListener('click', function () { copyText(p.shownUrl()); });
        p.hint.appendChild(hb);
        if (CFG.externalFallback) {   // mặc định tắt: yêu cầu là không mở ra ngoài
            var ob = el('button', '', 'Mở tab ngoài'); ob.type = 'button';
            ob.addEventListener('click', function () { nativeOpen.call(window, p.shownUrl(), '_blank', 'noopener'); });
            p.hint.appendChild(ob);
        }
        p.body.appendChild(p.prog); p.body.appendChild(p.hint);
        p.root.appendChild(bar); p.root.appendChild(p.body);
        if (mode === 'modal') {
            p.wrap = el('div', 'ttdv-wrap');
            p.wrap.appendChild(p.root);
            p.wrap.addEventListener('mousedown', function (e) { if (e.target === p.wrap) p.requestClose(); });
            H.appendChild(p.wrap);
        } else {
            H.appendChild(p.root);
            p.root.addEventListener('mousedown', function () { p.raise(); }, true);
            p.dragSetup(bar);
            if ('ResizeObserver' in window) { // thêm lớp 'sizing' khi đang kéo resize để iframe không nuốt chuột
                p.root.addEventListener('pointerdown', function (e) {
                    var r = p.root.getBoundingClientRect();
                    if (e.clientX > r.right - 22 && e.clientY > r.bottom - 22) {
                        p.root.classList.add('sizing');
                        var up = function () { p.root.classList.remove('sizing'); window.removeEventListener('pointerup', up, true); };
                        window.addEventListener('pointerup', up, true);
                    }
                }, true);
            }
        }
        p.frame = null;
    }
    Panel.prototype.raise = function () { this.root.style.zIndex = ++topZ; };
    Panel.prototype.shownUrl = function () { var u = toUrl(this.url); if (u) { u.searchParams.delete('ttd_embed'); return u.href; } return this.url; };
    Panel.prototype.dragSetup = function (bar) {
        var p = this, sx, sy, ox, oy, on_ = false;
        bar.addEventListener('pointerdown', function (e) {
            if (e.target.closest && e.target.closest('button')) return;
            if (window.innerWidth <= 700) return;
            var r = p.root.getBoundingClientRect();
            sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; on_ = true;
            p.root.classList.add('drag'); try { bar.setPointerCapture(e.pointerId); } catch (x) {}
            e.preventDefault();
        });
        bar.addEventListener('pointermove', function (e) {
            if (!on_) return;
            var x = Math.min(Math.max(-p.root.offsetWidth + 80, ox + e.clientX - sx), window.innerWidth - 80);
            var y = Math.min(Math.max(0, oy + e.clientY - sy), window.innerHeight - 40);
            p.root.style.left = x + 'px'; p.root.style.top = y + 'px'; p.root.style.right = 'auto'; p.root.style.bottom = 'auto';
        });
        function end() { on_ = false; p.root.classList.remove('drag'); }
        bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
    };
    Panel.prototype.progress = function (st) {
        var p = this;
        clearInterval(p.pt);
        if (st === 'start') {
            var w = 10; p.prog.style.opacity = '1'; p.prog.style.width = '10%';
            p.pt = setInterval(function () { w += (88 - w) * .1; p.prog.style.width = w + '%'; }, 250);
        } else {
            p.prog.style.width = '100%';
            setTimeout(function () { p.prog.style.opacity = '0'; setTimeout(function () { p.prog.style.width = '0'; }, 300); }, 200);
        }
    };
    // Tải NGẦM: iframe luôn tạo mới ẩn (opacity 0), tải xong mới hiện -> người dùng vẫn thao tác được trang bên dưới.
    Panel.prototype.load = function (url, force) {
        var p = this, u = toUrl(url);
        if (!u) return;
        p.ext = !isInternal(u);
        var src;
        if (p.ext) src = externalEmbed(u);
        else { u.searchParams.set('ttd_embed', '1'); src = u.href; }
        p.url = p.ext ? u.href : u.href;
        if (!force && p.frame && p.frame.__src === src) { return; }
        if (p.frame) { try { p.frame.src = 'about:blank'; } catch (e) {} p.frame.remove(); }
        var f = el('iframe');
        f.__src = src;
        f.setAttribute('title', p.o.title || 'Nội dung');
        if (p.ext) {
            // Trang ngoài: cấm tự mở cửa sổ mới / điều hướng cả portal; vẫn cho chạy script, form, toàn màn hình.
            f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-presentation');
            f.setAttribute('referrerpolicy', 'no-referrer');
            f.setAttribute('allow', 'fullscreen; autoplay; encrypted-media; picture-in-picture; clipboard-write');
        } else {
            f.setAttribute('allow', 'camera; microphone; display-capture; autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media');
        }
        f.allowFullscreen = true;
        p.body.classList.remove('ready'); p.hint.classList.remove('show');
        p.title.textContent = p.o.title || (p.ext ? u.hostname : 'Đang tải…');
        p.progress('start');
        f.addEventListener('load', function () { p.onLoad(f); });
        p.frame = f; p.hist = 0;
        p.body.insertBefore(f, p.body.firstChild);
        f.src = src;
        p.backB.setAttribute('disabled', '');
    };
    Panel.prototype.onLoad = function (f) {
        var p = this;
        if (f !== p.frame) return;
        p.progress('done'); p.body.classList.add('ready');
        var cw = null, doc = null;
        try { cw = f.contentWindow; doc = f.contentDocument; if (!doc) throw 0; void doc.location.href; } catch (e) { cw = null; doc = null; }
        if (!doc) {                      // trang ngoài (hoặc bị chặn nhúng): không đọc được nội dung
            if (p.ext) p.hint.classList.add('show');
            return;
        }
        // Trang của portal trong khung: sửa hành vi để mọi thứ vẫn ở trong portal
        try {
            if (doc.title && !p.o.title) p.title.textContent = doc.title;
            p.url = cw.location.href;
            cw.close = function () { p.close(); };
            cw.open = function (u, n, ft) { return window.open(u, n, ft); };
            doc.addEventListener('click', function (e) {
                if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
                if (!a || a.hasAttribute('download') || a.hasAttribute('data-bs-toggle')) return;
                var h = a.getAttribute('href');
                if (!h || h.charAt(0) === '#' || /^(javascript|mailto|tel|blob|data|sms):/i.test(h)) return;
                var t = (a.getAttribute('target') || '').toLowerCase(), uu = toUrl(a.href);
                if (!uu || !/^https?:$/.test(uu.protocol)) return;
                if (!isInternal(uu)) { e.preventDefault(); openView(uu.href, {}); return; }   // link ra ngoài: khung xem của portal
                if (t && t !== '_self') a.setAttribute('target', '_self');                     // link trong portal: ở lại trong khung
            }, true);
            if (p.name !== 'main') { /* bảng nổi giữ nguyên */ }
            p.backB.removeAttribute('disabled');
            var hl = 0; try { hl = cw.history.length; } catch (e) {}
            if (hl <= 1) p.backB.setAttribute('disabled', '');
        } catch (e) {}
    };
    Panel.prototype.show = function () {
        var p = this;
        if (p.mode === 'modal') {
            lastFocus = D.activeElement;
            p.wrap.classList.add('open'); H.classList.add('ttdv-lock'); modalOpen = p;
            if (!pushed) { try { history.pushState({ ttdv: 1 }, '', location.href); pushed = true; } catch (e) {} }
            p.closeB.focus();
        } else {
            p.root.classList.add('open'); p.root.classList.remove('ttdv-min'); p.raise();
        }
        p.alive = true;
    };
    Panel.prototype.requestClose = function () {
        var msg = this.o.confirmClose;
        if (msg && !confirm(msg)) return;
        this.close();
    };
    Panel.prototype.close = function (viaPop) {
        var p = this;
        clearInterval(p.pt);
        if (p.frame) { try { p.frame.src = 'about:blank'; } catch (e) {} p.frame.remove(); p.frame = null; }   // dừng nhạc/video/cuộc gọi
        p.alive = false; p.url = '';
        if (p.mode === 'modal') {
            p.wrap.classList.remove('open'); H.classList.remove('ttdv-lock'); modalOpen = null;
            if (pushed && !viaPop) { pushed = false; ignorePop++; try { history.back(); } catch (e) { ignorePop = 0; } } else pushed = false;
            if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
        } else {
            p.root.classList.remove('open');
        }
        p.stubClosed = true;
    };

    function getPanel(name, mode, o) {
        var p = panels[name];
        if (!p) p = panels[name] = new Panel(name, mode, o);
        if (o) { for (var k in o) p.o[k] = o[k]; }
        return p;
    }

    /* ------------------------------------------------------------------ API mở */
    function openView(url, o) {
        o = o || {};
        var p = getPanel('main', 'modal', { title: o.title || '' });
        if (!o.title) p.o.title = '';
        p.load(url, true); p.show();
        return p;
    }
    function openFloat(url, o) {
        o = o || {};
        var name = o.name || 'float' + Date.now();
        var p = getPanel(name, 'float', { title: o.title || '', confirmClose: o.confirmClose || '' });
        var fresh = !p.sized;
        if (fresh) {
            var vw = window.innerWidth, vh = window.innerHeight;
            var w = Math.min(o.width || 440, vw - 24), h = Math.min(o.height || 600, vh - 24);
            p.root.style.width = w + 'px'; p.root.style.height = h + 'px';
            if (w > vw * 0.7) { p.root.style.left = Math.max(8, (vw - w) / 2) + 'px'; p.root.style.top = Math.max(8, (vh - h) / 2) + 'px'; }
            else { p.root.style.right = '16px'; p.root.style.bottom = '16px'; }
            p.sized = true;
        }
        p.load(url, false); p.show();
        return p;
    }
    function closePanel(name) { var p = panels[name || 'main']; if (p && p.alive) p.close(); }

    window.ttdInpage = { open: openView, float: openFloat, close: closePanel, copy: copyText };

    /* ------------------------------------------------------------------ window.open -> bảng nổi / khung xem */
    function stubFor(p) {
        var loc = {};
        Object.defineProperty(loc, 'href', { get: function () { return p.url; }, set: function (v) { p.load(v, true); p.show(); } });
        loc.assign = loc.replace = function (v) { p.load(v, true); p.show(); };
        return {
            get closed() { return !p.alive; },
            focus: function () { if (p.alive) { if (p.mode === 'float') p.raise(); } },
            blur: function () {},
            close: function () { p.close(); },
            location: loc,
            postMessage: function (m, t) { try { if (p.frame) p.frame.contentWindow.postMessage(m, t || '*'); } catch (e) {} },
            document: { write: function () {}, close: function () {}, title: '' }
        };
    }
    window.open = function (url, name, feat) {
        var tgt = name == null ? '_blank' : String(name);
        if (tgt === '_self' || tgt === '_top' || tgt === '_parent') {
            if (url) { var su = toUrl(url); if (su && window.ttdSoft && isInternal(su) && window.ttdSoft.eligible(su.href)) window.ttdSoft.go(su.href); else location.assign(url); }
            return window;
        }
        var f = String(feat || ''), w = (/width=(\d+)/.exec(f) || [])[1], h = (/height=(\d+)/.exec(f) || [])[1];
        var isFloat = /popup/.test(f) || w || h || (tgt !== '_blank' && tgt !== '_new');
        var u = url ? toUrl(url) : null;
        if (!u || !/^https?:$/.test(u.protocol)) {   // open() rỗng / about:blank: tạo bảng chờ, địa chỉ gán sau qua stub.location.href
            if (url && !u) return null;
            if (!url || url === 'about:blank') {
                var pb = isFloat ? getPanel(tgt === '_blank' ? 'float' + Date.now() : tgt, 'float', {}) : getPanel('main', 'modal', {});
                if (isFloat) { openFloat('about:blank', { name: pb.name, width: +w || 440, height: +h || 600 }); } else { pb.show(); }
                return stubFor(pb);
            }
            return nativeOpen.apply(window, arguments);
        }
        var o = { name: tgt === '_blank' || tgt === '_new' ? undefined : tgt, width: +w || 0, height: +h || 0 };
        if (o.name === 'ttdcall') o.confirmClose = 'Đóng khung này sẽ rời cuộc gọi. Tiếp tục?';
        var p = isFloat ? openFloat(u.href, o) : openView(u.href, {});
        return stubFor(p);
    };

    /* ------------------------------------------------------------------ chặn liên kết / form mở cửa sổ ngoài */
    on(D, 'click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!a || a.hasAttribute('download') || a.hasAttribute('data-bs-toggle') || a.hasAttribute('data-no-inpage')) return;
        if (a.closest && a.closest('.ttdv')) return;
        var h = a.getAttribute('href');
        if (!h || h.charAt(0) === '#' || /^(javascript|mailto|tel|blob|data|sms):/i.test(h)) return;
        var u = toUrl(a.href);
        if (!u || !/^https?:$/.test(u.protocol)) return;
        var t = (a.getAttribute('target') || '').toLowerCase();
        var named = t && t !== '_self' && t !== '_top' && t !== '_parent';
        var internal = isInternal(u);
        var rel = internal ? u.pathname.replace(/^.*?\/(?=[^\/]*$)/, '') : '';
        var viewable = internal && !INTERNAL_FILES.test(u.pathname);   // trang HTML của portal (không phải tải file/API)

        if (a.hasAttribute('data-ttd-float')) { e.preventDefault(); e.stopPropagation(); openFloat(u.href, { name: a.getAttribute('data-ttd-float') || undefined, title: a.title || '' }); return; }
        if (a.hasAttribute('data-ttd-view') && (viewable || !internal)) { e.preventDefault(); e.stopPropagation(); openView(u.href, { title: a.getAttribute('data-ttd-view') || '' }); return; }
        if (!internal) { e.preventDefault(); e.stopPropagation(); openView(u.href, {}); return; }                         // website ngoài
        if (!named) return;                                                                                              // liên kết thường: soft-nav lo
        if (!viewable) { a.setAttribute('target', '_self'); return; }                                                    // tải file: ở lại trang
        e.preventDefault(); e.stopPropagation();
        if (window.ttdSoft && window.ttdSoft.eligible(u.href)) window.ttdSoft.go(u.href);                                // trang portal: soft-nav cùng tab
        else openView(u.href, {});                                                                                       // trang khách / phiếu in / xem trước
    }, true);

    on(D, 'submit', function (e) {   // form target=_blank -> gửi trong cùng cửa sổ (form có target là tên iframe thì giữ nguyên)
        var f = e.target;
        if (f && f.tagName === 'FORM' && /^_(blank|new)$/i.test(f.getAttribute('target') || '')) f.setAttribute('target', '_self');
    }, true);

    /* ------------------------------------------------------------------ phím tắt / nút Back */
    on(D, 'keydown', function (e) {
        if (e.key === 'Escape' && modalOpen) { e.stopPropagation(); modalOpen.requestClose(); }
    }, true);
    on(window, 'popstate', function () {
        if (ignorePop > 0) { ignorePop--; return; }
        if (modalOpen) { pushed = false; modalOpen.close(true); }
    });
    // Bảng nổi nằm trên <html>: nếu trình duyệt đổi kích thước nhỏ lại, kéo bảng về trong màn hình
    on(window, 'resize', function () {
        Object.keys(panels).forEach(function (k) {
            var p = panels[k]; if (!p.alive || p.mode !== 'float') return;
            var r = p.root.getBoundingClientRect();
            if (r.left > window.innerWidth - 60) { p.root.style.left = Math.max(0, window.innerWidth - r.width - 12) + 'px'; p.root.style.right = 'auto'; }
            if (r.top > window.innerHeight - 40) { p.root.style.top = Math.max(0, window.innerHeight - r.height - 12) + 'px'; p.root.style.bottom = 'auto'; }
        });
    });
})();
