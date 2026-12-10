/* TTD Portal — giao diện theo mùa: áp dụng CSS, biểu ngữ, dải trang trí và hiệu ứng động (hoa/tuyết rơi, pháo hoa).
 * Cấu hình do máy chủ chèn vào window.TTD_THEME (includes/theme.php). API cho trang chọn giao diện: window.TTDTheme. */
(function () {
    'use strict';
    /* Script này "sống xuyên trang": khi ttd-soft-nav.js đổi trang không tải lại, bản chạy lại chỉ cập nhật biểu ngữ / dải trang trí
       và GIỮ NGUYÊN hiệu ứng đang chạy (pháo hoa không bị giật hay khởi động lại). */
    if (window.TTDTheme && window.TTDTheme.__persist) { window.TTDTheme.reinit(window.TTD_THEME); return; }
    var NAT = window.__ttdNative || null;
    function RAF(fn) { return NAT && NAT.raf ? NAT.raf(fn) : window.requestAnimationFrame(fn); }
    function CAF(id) { if (NAT && NAT.caf) NAT.caf(id); else window.cancelAnimationFrame(id); }
    function onWin(type, fn) { if (NAT) NAT.add(window, type, fn); else window.addEventListener(type, fn); }
    function offWin(type, fn) { if (NAT) NAT.remove(window, type, fn); else window.removeEventListener(type, fn); }
    var ORIG = window.TTD_THEME || { key: 'default', fx: { mode: 'none' }, banner: '', deco: false };
    var cur = ORIG;
    var styleEl = null, bannerEl = null, decoEl = null, fabEl = null, ctl = null;

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
    function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
    function fxEnabled() { return true; }   // bật/tắt do Admin quản lý (quantri/giaodien.php → "Cho phép hiệu ứng động"); người dùng không còn tự tắt
    function reduced() { return false; }   // hiệu ứng luôn chạy, kể cả khi hệ điều hành tắt hiệu ứng
    function rnd(a, b) { return a + Math.random() * (b - a); }

    function ensureStyle() {
        styleEl = document.getElementById('ttd-theme-css');
        if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'ttd-theme-css'; document.head.appendChild(styleEl); }
        return styleEl;
    }


    /* ---------------- Cụm nút trên thanh tiêu đề (cùng kiểu nút ✨ ở trang chủ): hiệu ứng, in/xuất ---------------- */
    function hdrTools() {
        var mount = document.getElementById('ttdBellMount');
        if (!mount || !mount.parentNode) return null;
        if (!document.getElementById('ttd-hdr-css')) {
            var st = document.createElement('style'); st.id = 'ttd-hdr-css';
            st.textContent = '.ttd-hdr-tools{display:inline-flex;align-items:center;gap:6px;flex:none}.ttd-hdr-tools [hidden]{display:none!important}' +
                '.ttd-hdr-btn{width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(255,255,255,.14);color:#fff;font-size:17px;cursor:pointer;display:inline-grid;place-items:center;padding:0;line-height:1;transition:background .2s,transform .2s}' +
                '.ttd-hdr-btn:hover{background:rgba(255,255,255,.28);transform:scale(1.08)}.ttd-hdr-btn.off{opacity:.7}' +
                '@media (min-width:992px){.ttd-hdr-btn{width:40px;height:40px;font-size:18px}}';
            document.head.appendChild(st);
        }
        var box = document.getElementById('ttdHdrTools');
        if (!box || !box.isConnected) {
            box = document.createElement('span'); box.id = 'ttdHdrTools'; box.className = 'ttd-hdr-tools no-print';
            mount.parentNode.insertBefore(box, mount);
        }
        return box;
    }
    window.ttdHdrAdd = function (node, order) {   // thêm nút vào cụm theo thứ tự (số nhỏ đứng trước)
        var box = hdrTools();
        if (!box) return false;
        node.setAttribute('data-o', order);
        var ref = null;
        Array.prototype.forEach.call(box.children, function (c) { if (!ref && +c.getAttribute('data-o') > order) ref = c; });
        box.insertBefore(node, ref);
        return true;
    };

    /* ---------------- Biểu ngữ & dải trang trí ---------------- */
    function setBanner(p) {
        if (bannerEl && bannerEl.parentNode) bannerEl.parentNode.removeChild(bannerEl);
        bannerEl = null;
        // Lời chúc chạy chung trên dải thông báo đầu trang (như trang chủ) -> không vẽ thêm khung nổi.
        if (document.getElementById('ttdTk')) return;
        if (!p.banner || ssGet('ttd_banner_off_' + p.key) === '1') return;
        bannerEl = document.createElement('div');
        bannerEl.className = 'ttd-theme-banner no-print';
        bannerEl.setAttribute('role', 'status');
        var bar = document.querySelector('.ttd-appbar');
        var base = 'z-index:1039;display:flex;align-items:center;justify-content:center;gap:10px;font-size:13px;font-weight:600;text-align:center;line-height:1.35;';
        if (bar) bannerEl.style.cssText = base + 'position:relative;padding:5px 40px 5px 14px';
        else { bannerEl = null; return; }   // không vẽ khung nổi ở góc dưới: lời chúc chỉ hiện ở dải thông báo trên cùng (page_boot.php tự thêm dải nếu trang chưa có)
        var span = document.createElement('span');
        span.textContent = p.banner;
        bannerEl.appendChild(span);
        var x = document.createElement('button');
        x.type = 'button'; x.setAttribute('aria-label', 'Ẩn thông điệp'); x.textContent = '×';
        x.style.cssText = 'position:absolute;right:8px;top:50%;transform:translateY(-50%);border:0;background:transparent;font-size:20px;line-height:1;color:inherit;opacity:.6;cursor:pointer;padding:0 6px';
        x.onclick = function () { ssSet('ttd_banner_off_' + p.key, '1'); if (bannerEl && bannerEl.parentNode) bannerEl.parentNode.removeChild(bannerEl); };
        bannerEl.appendChild(x);
        if (bar) bar.insertAdjacentElement('afterend', bannerEl);
        else document.body.insertBefore(bannerEl, document.body.firstChild);
    }

    function setDeco(p) {
        if (decoEl && decoEl.parentNode) decoEl.parentNode.removeChild(decoEl);
        decoEl = null;
        if (!p.deco) return;
        decoEl = document.createElement('div');
        decoEl.className = 'ttd-deco-strip no-print';
        decoEl.setAttribute('aria-hidden', 'true');
        var host = document.querySelector('.ttd-appbar') || document.querySelector('.top-bar');
        if (host) {
            if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
            host.appendChild(decoEl);
        } else {
            decoEl.className += ' fixed';
            document.body.appendChild(decoEl);
        }
    }

    /* Không còn nút bật/tắt hiệu ứng cho người dùng: Admin quản lý ở quantri/giaodien.php. Chỉ dọn nút cũ nếu còn sót. */
    function setFab(p) {
        if (fabEl && fabEl.parentNode) fabEl.parentNode.removeChild(fabEl);
        fabEl = null;
        var old = document.getElementById('ttdFxBtn'); if (old && old.parentNode) old.parentNode.removeChild(old);
    }

    /* ---------------- Sprite hạt ---------------- */
    function sprite(token, size, cfg) {
        var s = Math.ceil(size * 2), c = document.createElement('canvas');
        c.width = c.height = s;
        var g = c.getContext('2d'), m = s / 2;
        function flower(petal, center) {
            var pr = s * 0.19, rr = s * 0.2;
            g.fillStyle = petal;
            for (var i = 0; i < 5; i++) {
                var a = -Math.PI / 2 + i * 2 * Math.PI / 5;
                g.beginPath(); g.arc(m + Math.cos(a) * rr, m + Math.sin(a) * rr, pr, 0, 6.2832); g.fill();
            }
            g.fillStyle = center; g.beginPath(); g.arc(m, m, s * 0.1, 0, 6.2832); g.fill();
        }
        function petalPath(len) {
            g.beginPath(); g.moveTo(0, 0);
            g.bezierCurveTo(-0.62 * len, -0.25 * len, -0.62 * len, -0.95 * len, -0.14 * len, -len);
            g.lineTo(0, -0.86 * len); g.lineTo(0.14 * len, -len);
            g.bezierCurveTo(0.62 * len, -0.95 * len, 0.62 * len, -0.25 * len, 0, 0); g.closePath();
        }
        function dao() {
            var len = s * 0.4, i;
            g.save(); g.translate(m, m); g.rotate(Math.random() * 6.28);
            for (i = 0; i < 5; i++) {
                g.save(); g.rotate(i * 2 * Math.PI / 5);
                var gr2 = g.createLinearGradient(0, 0, 0, -len);
                gr2.addColorStop(0, '#ec4f86'); gr2.addColorStop(0.55, '#f9a8c4'); gr2.addColorStop(1, '#fcd2e0');
                g.fillStyle = gr2; petalPath(len); g.fill();
                g.strokeStyle = 'rgba(214,51,108,.45)'; g.lineWidth = Math.max(0.6, s * 0.012); g.stroke();
                g.restore();
            }
            g.strokeStyle = '#d6336c'; g.lineWidth = Math.max(0.6, s * 0.015); g.fillStyle = '#fbbf24';
            for (i = 0; i < 7; i++) {
                var an = i * 0.8976, x = Math.cos(an) * len * 0.42, y = Math.sin(an) * len * 0.42;
                g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); g.stroke();
                g.beginPath(); g.arc(x, y, Math.max(1, s * 0.022), 0, 6.2832); g.fill();
            }
            g.fillStyle = '#f59e0b'; g.beginPath(); g.arc(0, 0, len * 0.1, 0, 6.2832); g.fill();
            g.restore();
        }
        function petal() {
            var len = s * 0.4;
            g.save(); g.translate(m, m + len * 0.5); g.rotate(rnd(-0.6, 0.6));
            var gr3 = g.createLinearGradient(0, 0, 0, -len);
            gr3.addColorStop(0, '#f472a0'); gr3.addColorStop(1, '#fcd2e0');
            g.fillStyle = gr3; petalPath(len); g.fill(); g.restore();
        }
        switch (token) {
            case 'dao': dao(); break;
            case 'petal': petal(); break;
            case 'snow':
                var gr = g.createRadialGradient(m, m, 0, m, m, m * 0.7);
                gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(235,245,255,.95)'); gr.addColorStop(1, 'rgba(200,225,245,0)');
                g.fillStyle = gr; g.beginPath(); g.arc(m, m, m * 0.7, 0, 6.2832); g.fill();
                break;
            case 'flake':
                g.strokeStyle = '#8fb8d8'; g.lineWidth = Math.max(1.4, s * 0.05); g.lineCap = 'round';
                for (var k = 0; k < 3; k++) {
                    var a2 = k * Math.PI / 3, dx = Math.cos(a2) * m * 0.78, dy = Math.sin(a2) * m * 0.78;
                    g.beginPath(); g.moveTo(m - dx, m - dy); g.lineTo(m + dx, m + dy); g.stroke();
                }
                break;
            case 'mai': flower('#f6c026', '#e67e22'); break;
            case 'star':
                g.fillStyle = '#f6c026'; g.beginPath();
                for (var i = 0; i < 10; i++) {
                    var rad = i % 2 ? m * 0.36 : m * 0.82, a3 = -Math.PI / 2 + i * Math.PI / 5;
                    g[i ? 'lineTo' : 'moveTo'](m + Math.cos(a3) * rad, m + Math.sin(a3) * rad);
                }
                g.closePath(); g.fill(); break;
            case 'heart':
                g.fillStyle = (cfg && cfg.primary) || '#e11d48'; g.translate(m, m); g.scale(s / 28, s / 28);
                g.beginPath(); g.moveTo(0, 7); g.bezierCurveTo(-14, -3, -8, -13, 0, -5); g.bezierCurveTo(8, -13, 14, -3, 0, 7); g.fill(); break;
            case 'confetti':
                var cols = [(cfg && cfg.primary) || '#e11d48', (cfg && cfg.accent) || '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'];
                g.fillStyle = cols[Math.floor(Math.random() * cols.length)]; g.fillRect(m - s * 0.18, m - s * 0.08, s * 0.36, s * 0.16); break;
            default:
                g.font = Math.round(s * 0.72) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",serif';
                g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillText(token, m, m + s * 0.04);
        }
        return c;
    }

    /* ---------------- Hiệu ứng ---------------- */
    function makeCanvas(z) {
        var c = document.createElement('canvas');
        c.setAttribute('aria-hidden', 'true');
        c.className = 'ttd-fx-canvas no-print';
        c.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:' + z;
        (document.documentElement || document.body).appendChild(c);   // gắn vào <html> để không bị xoá khi đổi nội dung <body>
        return c;
    }

    function startFx(p) {
        stopFx();
        var cfg = p.fx;
        if (!cfg || cfg.mode === 'none' || !fxEnabled() || reduced()) return;
        var dpr = Math.min(window.devicePixelRatio || 1, 2), W = 0, H = 0;
        var wantFall = cfg.mode === 'fall' || cfg.mode === 'both';
        var wantFw = cfg.mode === 'fireworks' || cfg.mode === 'both';
        var cF = wantFall ? makeCanvas(1035) : null, cW = wantFw ? makeCanvas(1034) : null;
        var gF = cF && cF.getContext('2d'), gW = cW && cW.getContext('2d');
        var speed = Math.max(10, cfg.speed || 50) / 50;
        var dens = Math.max(5, cfg.density || 40);
        var glyphs = (cfg.glyphs && cfg.glyphs.length) ? cfg.glyphs : ['snow'];
        var sprites = [], parts = [], sparks = [], nextFw = 0, raf = 0, last = 0, alive = true;

        function size() {
            W = window.innerWidth || document.documentElement.clientWidth || 1280; H = window.innerHeight || document.documentElement.clientHeight || 720;
            // Màn hình PC lớn / 4K: giới hạn số điểm ảnh của canvas (~2,6 triệu) để hiệu ứng luôn mượt, không làm đơ trang.
            var d = dpr, px = W * H * d * d;
            if (px > 2600000) d = Math.sqrt(2600000 / (W * H));
            [[cF, gF], [cW, gW]].forEach(function (a) { if (a[0]) { a[0].width = Math.max(1, Math.round(W * d)); a[0].height = Math.max(1, Math.round(H * d)); a[1].setTransform(d, 0, 0, d, 0, 0); } });
        }
        size();
        onWin('resize', size);

        if (wantFall) {
            glyphs.forEach(function (gl) { for (var v = 0; v < 3; v++) sprites.push({ img: sprite(gl, rnd(14, 26), cfg), tok: gl }); });
            var n = Math.round((6 + dens * 0.9) * Math.min(1, W / 1280) * (W < 600 ? 0.7 : 1));
            n = Math.max(8, n);
            for (var i = 0; i < n; i++) parts.push(spawn(true));
        }
        function spawn(anywhere) {
            var sp = sprites[Math.floor(Math.random() * sprites.length)];
            return { sp: sp, x: rnd(-20, W + 20), y: anywhere ? rnd(-H * 0.1, H) : rnd(-60, -10), vy: rnd(22, 62) * speed, sway: rnd(8, 32), ph: rnd(0, 6.28),
                fr: rnd(0.6, 1.6), rot: rnd(0, 6.28), vr: rnd(-1.2, 1.2), a: rnd(0.55, 0.95), k: rnd(0.55, 0.95) };
        }
        /* Pháo hoa: quả pháo bay lên (vệt vàng) rồi nổ. Màu đỏ - vàng - hồng là chủ đạo như pháo hoa Tết Việt Nam;
           kiểu nổ: cầu (peony), vòng, liễu rủ (willow vàng), nổ kép. Vẽ bằng nét đậm để nhìn rõ trên nền sáng. */
        var rockets = [], later = [], fwDirty = false;
        var pal = [cfg.primary, cfg.accent, '#ffb800', '#ff2d55', '#ff7a45', '#ffd24a'];
        function pick() { return pal[Math.floor(Math.random() * pal.length)]; }
        function launch() {
            var tx = rnd(W * 0.12, W * 0.88), ty = rnd(H * 0.10, H * 0.42);
            rockets.push({ x: tx + rnd(-30, 30), y: H + 8, tx: tx, ty: ty, v: rnd(380, 520), px: 0, py: 0, type: ['peony', 'peony', 'ring', 'willow', 'double'][Math.floor(Math.random() * 5)], col: pick() });
        }
        function add(x, y, ang, v, col, max, grav, drag, w) {
            if (sparks.length > 700) return;
            sparks.push({ x: x, y: y, px: x, py: y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: 0, max: max, col: col, g: grav, d: drag, w: w || 2 });
        }
        function explode(r) {
            var small = W < 600, k = small ? 0.7 : 1, i, n, a, v, c1 = r.col, c2 = pick();
            if (r.type === 'ring') {
                n = Math.round(46 * k);
                for (i = 0; i < n; i++) add(r.tx, r.ty, i / n * 6.2832, 175, c1, rnd(1.1, 1.4), 40, 0.975, 2.2);
                n = Math.round(22 * k);
                for (i = 0; i < n; i++) add(r.tx, r.ty, i / n * 6.2832 + 0.1, 80, '#ffd24a', rnd(0.9, 1.2), 40, 0.975, 2);
            } else if (r.type === 'willow') {
                n = Math.round(64 * k);
                for (i = 0; i < n; i++) add(r.tx, r.ty, rnd(0, 6.2832), rnd(70, 190), Math.random() < 0.8 ? '#f2a900' : '#ffd24a', rnd(2.0, 3.0), 55, 0.982, 1.8);
            } else {
                n = Math.round(80 * k);
                for (i = 0; i < n; i++) { a = rnd(0, 6.2832); v = 70 + 150 * Math.sqrt(Math.random()); add(r.tx, r.ty, a, v, i % 3 ? c1 : c2, rnd(1.2, 1.9), 62, 0.978, 2.2); }
                if (r.type === 'double') later.push({ t: 0.28, x: r.tx, y: r.ty, col: c2 });
            }
        }
        function burst() { launch(); if (Math.random() < 0.3) launch(); }

        function frame(ts) {
            if (!alive) return;
            raf = RAF(frame);
            var dt = Math.min(0.05, (ts - (last || ts)) / 1000);
            last = ts;
            if (wantFall) {
                gF.clearRect(0, 0, W, H);
                for (var i = 0; i < parts.length; i++) {
                    var q = parts[i];
                    q.y += q.vy * dt; q.ph += q.fr * dt; q.rot += q.vr * dt;
                    var x = q.x + Math.sin(q.ph) * q.sway;
                    if (q.y > H + 30) { parts[i] = spawn(false); continue; }
                    gF.save(); gF.globalAlpha = q.a; gF.translate(x, q.y); gF.rotate(q.rot); gF.scale(q.k, q.k);
                    gF.drawImage(q.sp.img, -q.sp.img.width / 2, -q.sp.img.height / 2); gF.restore();
                }
            }
            if (wantFw) {
                gW.globalCompositeOperation = 'destination-out';
                gW.fillStyle = 'rgba(0,0,0,0.16)'; gW.fillRect(0, 0, W, H);
                gW.globalCompositeOperation = 'source-over';
                gW.lineCap = 'round';
                nextFw -= dt;
                if (nextFw <= 0) { burst(); nextFw = rnd(1.1, 2.6) * (60 / Math.max(10, dens)) * 0.9; }
                for (var q2 = rockets.length - 1; q2 >= 0; q2--) {
                    var rk = rockets[q2], dx = rk.tx - rk.x, dy = rk.ty - rk.y, dist = Math.sqrt(dx * dx + dy * dy), stp = rk.v * dt;
                    rk.px = rk.x; rk.py = rk.y;
                    if (dist <= stp) { explode(rk); rockets.splice(q2, 1); continue; }
                    rk.x += dx / dist * stp; rk.y += dy / dist * stp;
                    gW.strokeStyle = '#f2a900'; gW.lineWidth = 2.4; gW.globalAlpha = 0.9;
                    gW.beginPath(); gW.moveTo(rk.px, rk.py); gW.lineTo(rk.x, rk.y); gW.stroke();
                }
                for (var l2 = later.length - 1; l2 >= 0; l2--) {
                    var lt = later[l2]; lt.t -= dt;
                    if (lt.t <= 0) {
                        for (var z = 0; z < 26; z++) add(lt.x, lt.y, rnd(0, 6.2832), rnd(40, 100), lt.col, rnd(0.8, 1.2), 50, 0.97, 1.8);
                        later.splice(l2, 1);
                    }
                }
                for (var j = sparks.length - 1; j >= 0; j--) {
                    var sp2 = sparks[j];
                    sp2.life += dt;
                    if (sp2.life > sp2.max) { sparks.splice(j, 1); continue; }
                    sp2.vx *= sp2.d; sp2.vy = sp2.vy * sp2.d + sp2.g * dt;
                    sp2.px = sp2.x; sp2.py = sp2.y;
                    sp2.x += sp2.vx * dt; sp2.y += sp2.vy * dt;
                    var f = 1 - sp2.life / sp2.max;
                    gW.globalAlpha = Math.max(0, Math.min(1, f * 1.4)) * (f < 0.3 ? 0.55 + Math.random() * 0.45 : 1);
                    gW.strokeStyle = sp2.col; gW.lineWidth = sp2.w * (0.5 + f * 0.6);
                    gW.beginPath(); gW.moveTo(sp2.px, sp2.py); gW.lineTo(sp2.x, sp2.y); gW.stroke();
                }
                gW.globalAlpha = 1;
                // Nền trong suốt khiến lớp mờ dần để lại vệt mờ li ti: khi hết pháo thì xoá sạch canvas.
                if (!rockets.length && !sparks.length && !later.length) { if (fwDirty) { gW.clearRect(0, 0, W, H); fwDirty = false; } }
                else fwDirty = true;
            }
        }
        raf = RAF(frame);
        ctl = { stop: function () { alive = false; CAF(raf); offWin('resize', size); [cF, cW].forEach(function (c) { if (c && c.parentNode) c.parentNode.removeChild(c); }); } };
    }
    function stopFx() { if (ctl) { ctl.stop(); ctl = null; } }
    function restartFx() { startFx(cur); }

    /* ---------------- Áp dụng / xem thử ---------------- */
    function apply(p) {
        cur = p;
        ensureStyle().textContent = p.css || '';
        setBanner(p); setDeco(p); setFab(p); startFx(p);
        document.documentElement.setAttribute('data-ttd-theme', p.key || 'default');
    }

    function reinit(cfg) {
        if (!cfg) return;
        var same = JSON.stringify(cfg.fx || null) === JSON.stringify(ORIG.fx || null) && cfg.key === ORIG.key;
        ORIG = cfg;
        ensureStyle();                                   // <style id="ttd-theme-css"> mới của trang đã có sẵn CSS từ máy chủ
        if (cur !== ORIG && !window.__ttdPreview) cur = ORIG;
        setBanner(ORIG); setDeco(ORIG); setFab(ORIG);
        document.documentElement.setAttribute('data-ttd-theme', ORIG.key || 'default');
        if (!same || !ctl) startFx(ORIG);                // cấu hình hiệu ứng không đổi -> giữ nguyên, không khởi động lại
    }

    window.TTDTheme = {
        __persist: true,
        reinit: reinit,
        apply: function (p) { window.__ttdPreview = true; apply(p); },
        restore: function () { window.__ttdPreview = false; apply(ORIG); },
        current: function () { return cur; },
        fxEnabled: fxEnabled,
        setFx: function () { /* đã bỏ: do Admin quản lý */ }
    };

    function boot() {
        ensureStyle();
        setBanner(ORIG); setDeco(ORIG); setFab(ORIG); startFx(ORIG);
        document.documentElement.setAttribute('data-ttd-theme', ORIG.key || 'default');
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
