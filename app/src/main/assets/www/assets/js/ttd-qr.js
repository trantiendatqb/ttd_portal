/* TTD Portal — bộ tạo mã QR nhỏ gọn (chế độ byte, sửa lỗi mức M, phiên bản 1–10, đủ cho liên kết tra cứu).
 * Không phụ thuộc thư viện ngoài, chạy hoàn toàn trên trình duyệt.
 * API:  TTDQR.matrix(text)  -> mảng 2 chiều true/false
 *       TTDQR.svg(text, {scale:6, margin:4, fg:'#000', bg:'#fff'}) -> chuỗi SVG
 *       TTDQR.mount(el, text, opts) -> chèn SVG vào phần tử                                                       */
(function () {
    'use strict';
    var ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];   // mức M, phiên bản 1..10
    var NUM_BLOCKS    = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

    function rawModules(ver) {
        var r = (16 * ver + 128) * ver + 64;
        if (ver >= 2) { var na = Math.floor(ver / 7) + 2; r -= (25 * na - 10) * na - 55; if (ver >= 7) r -= 36; }
        return r;
    }
    function dataCodewords(ver) { return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver]; }

    /* ---- Reed–Solomon trên GF(256), đa thức 0x11D ---- */
    function gfMul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; }
    function rsDivisor(deg) {
        var r = []; for (var i = 0; i < deg - 1; i++) r.push(0); r.push(1);
        var root = 1;
        for (i = 0; i < deg; i++) {
            for (var j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
            root = gfMul(root, 2);
        }
        return r;
    }
    function rsRemainder(data, div) {
        var r = div.map(function () { return 0; });
        data.forEach(function (b) {
            var f = b ^ r.shift(); r.push(0);
            div.forEach(function (c, i) { r[i] ^= gfMul(c, f); });
        });
        return r;
    }

    function toBytes(text) { return Array.prototype.slice.call(new TextEncoder().encode(text)); }

    function encode(text) {
        var bytes = toBytes(text), ver;
        for (ver = 1; ver <= 10; ver++) if (bytes.length <= dataCodewords(ver) - (ver >= 10 ? 3 : 2)) break;
        if (ver > 10) throw new Error('Nội dung quá dài cho mã QR.');
        var bits = [];
        function put(v, n) { for (var i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); }
        put(4, 4); put(bytes.length, ver >= 10 ? 16 : 8); bytes.forEach(function (b) { put(b, 8); });
        var cap = dataCodewords(ver) * 8;
        put(0, Math.min(4, cap - bits.length));
        while (bits.length % 8) bits.push(0);
        for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
        var data = [];
        for (var i = 0; i < bits.length; i += 8) { var b = 0; for (var k = 0; k < 8; k++) b = (b << 1) | bits[i + k]; data.push(b); }

        // chia khối + tính mã sửa lỗi + xen kẽ
        var nb = NUM_BLOCKS[ver], ecc = ECC_PER_BLOCK[ver], total = Math.floor(rawModules(ver) / 8);
        var shortLen = Math.floor(total / nb) - ecc, numShort = nb - total % nb, div = rsDivisor(ecc), blocks = [], pos = 0;
        for (i = 0; i < nb; i++) {
            var len = shortLen + (i < numShort ? 0 : 1), d = data.slice(pos, pos + len); pos += len;
            var e = rsRemainder(d, div);
            if (i < numShort) d.push(0);          // chừa chỗ cho khối ngắn để xen kẽ đều
            blocks.push(d.concat(e));
        }
        var out = [];
        for (i = 0; i < blocks[0].length; i++) blocks.forEach(function (bl, j) { if (i !== shortLen || j >= numShort) out.push(bl[i]); });
        return { ver: ver, codewords: out };
    }

    function build(text) {
        var enc = encode(text), ver = enc.ver, size = ver * 4 + 17;
        var mod = [], fn = [];
        for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
        function setF(x, y, dark) { if (x >= 0 && x < size && y >= 0 && y < size) { mod[y][x] = dark; fn[y][x] = true; } }

        // mẫu định vị, đường timing
        for (var i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
        function finder(cx, cy) {
            for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
                var dist = Math.max(Math.abs(dx), Math.abs(dy));
                setF(cx + dx, cy + dy, dist !== 2 && dist !== 4);
            }
        }
        finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
        // mẫu căn chỉnh
        var align = [];
        if (ver > 1) {
            var na = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2;
            align = [6]; for (var p = size - 7; align.length < na; p -= step) align.splice(1, 0, p);
        }
        align.forEach(function (ax, ia) {
            align.forEach(function (ay, ib) {
                if ((ia === 0 && ib === 0) || (ia === 0 && ib === align.length - 1) || (ia === align.length - 1 && ib === 0)) return;
                for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
            });
        });
        // chừa vùng thông tin định dạng / phiên bản
        function drawFormat(mask) {
            var dataBits = (0 << 3) | mask;       // mức M = 00
            var rem = dataBits; for (var j = 0; j < 10; j++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
            var bitsF = ((dataBits << 10) | rem) ^ 0x5412;
            function bit(n) { return ((bitsF >>> n) & 1) !== 0; }
            for (var j2 = 0; j2 <= 5; j2++) setF(8, j2, bit(j2));
            setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
            for (j2 = 9; j2 < 15; j2++) setF(14 - j2, 8, bit(j2));
            for (j2 = 0; j2 < 8; j2++) setF(size - 1 - j2, 8, bit(j2));
            for (j2 = 8; j2 < 15; j2++) setF(8, size - 15 + j2, bit(j2));
            setF(8, size - 8, true);
        }
        drawFormat(0);
        if (ver >= 7) {
            var r2 = ver; for (i = 0; i < 12; i++) r2 = (r2 << 1) ^ ((r2 >>> 11) * 0x1F25);
            var vb = (ver << 12) | r2;
            for (i = 0; i < 18; i++) {
                var bt = ((vb >>> i) & 1) !== 0, a = size - 11 + i % 3, b2 = Math.floor(i / 3);
                setF(a, b2, bt); setF(b2, a, bt);
            }
        }
        // đặt dữ liệu theo đường zig-zag
        var cw = enc.codewords, bi = 0;
        for (var right = size - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5;
            for (var vert = 0; vert < size; vert++) for (var j3 = 0; j3 < 2; j3++) {
                var x = right - j3, up = ((right + 1) & 2) === 0, yy = up ? size - 1 - vert : vert;
                if (!fn[yy][x] && bi < cw.length * 8) { mod[yy][x] = ((cw[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0; bi++; }
            }
        }
        // chọn mặt nạ có điểm phạt thấp nhất
        function applyMask(m) {
            for (var y2 = 0; y2 < size; y2++) for (var x2 = 0; x2 < size; x2++) {
                if (fn[y2][x2]) continue;
                var inv;
                switch (m) {
                    case 0: inv = (x2 + y2) % 2 === 0; break; case 1: inv = y2 % 2 === 0; break; case 2: inv = x2 % 3 === 0; break;
                    case 3: inv = (x2 + y2) % 3 === 0; break; case 4: inv = (Math.floor(x2 / 3) + Math.floor(y2 / 2)) % 2 === 0; break;
                    case 5: inv = x2 * y2 % 2 + x2 * y2 % 3 === 0; break; case 6: inv = (x2 * y2 % 2 + x2 * y2 % 3) % 2 === 0; break;
                    default: inv = ((x2 + y2) % 2 + x2 * y2 % 3) % 2 === 0;
                }
                if (inv) mod[y2][x2] = !mod[y2][x2];
            }
        }
        function penalty() {
            var res = 0, x2, y2, k;
            for (y2 = 0; y2 < size; y2++) {
                var run = 1;
                for (x2 = 1; x2 < size; x2++) { if (mod[y2][x2] === mod[y2][x2 - 1]) { run++; if (run === 5) res += 3; else if (run > 5) res++; } else run = 1; }
            }
            for (x2 = 0; x2 < size; x2++) {
                run = 1;
                for (y2 = 1; y2 < size; y2++) { if (mod[y2][x2] === mod[y2 - 1][x2]) { run++; if (run === 5) res += 3; else if (run > 5) res++; } else run = 1; }
            }
            for (y2 = 0; y2 < size - 1; y2++) for (x2 = 0; x2 < size - 1; x2++) { var c = mod[y2][x2]; if (c === mod[y2][x2 + 1] && c === mod[y2 + 1][x2] && c === mod[y2 + 1][x2 + 1]) res += 3; }
            var dark = 0; for (y2 = 0; y2 < size; y2++) for (x2 = 0; x2 < size; x2++) if (mod[y2][x2]) dark++;
            k = Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1; res += Math.max(0, k) * 10;
            return res;
        }
        var best = 0, bestP = Infinity;
        for (var m = 0; m < 8; m++) {
            applyMask(m); drawFormat(m);
            var pn = penalty(); if (pn < bestP) { bestP = pn; best = m; }
            applyMask(m);   // hoàn tác
        }
        applyMask(best); drawFormat(best);
        return mod;
    }

    function matrix(text) { return build(String(text)); }
    function svg(text, o) {
        o = o || {};
        var m = matrix(text), n = m.length, q = o.margin == null ? 4 : o.margin, s = o.scale || 6, d = '';
        for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (m[y][x]) d += 'M' + (x + q) + ',' + (y + q) + 'h1v1h-1z';
        var w = (n + q * 2);
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + w + '" width="' + (w * s) + '" height="' + (w * s) + '" shape-rendering="crispEdges" role="img" aria-label="Mã QR tra cứu">'
            + '<rect width="' + w + '" height="' + w + '" fill="' + (o.bg || '#fff') + '"/><path d="' + d + '" fill="' + (o.fg || '#000') + '"/></svg>';
    }
    function mount(el, text, o) { if (el) el.innerHTML = svg(text, o); }
    window.TTDQR = { matrix: matrix, svg: svg, mount: mount };
})();
