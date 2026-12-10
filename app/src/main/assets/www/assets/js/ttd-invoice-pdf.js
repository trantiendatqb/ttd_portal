/* TTD Portal — xuất "Bản thể hiện của hóa đơn điện tử" ra PDF (A4) ngay trên trình duyệt, không cần thư viện ngoài.
 * Font Times (Liberation Serif, giấy phép SIL OFL) có đủ tiếng Việt, nhúng vào PDF để mở được trên mọi thiết bị / Zalo / email.
 * API:  TTDInvoicePDF.build(data, {base})  -> Promise<Blob>      data = JSON từ dichvu/hoadon_pdf.php
 *       TTDInvoicePDF.words(n)             -> số tiền bằng chữ
 *       TTDInvoicePDF.fileName(data)       -> tên tệp gợi ý                                                                */
(function () {
    'use strict';
    var PW = 595.28, PH = 841.89;
    var enc = new TextEncoder();

    /* ---------------- Tiện ích số / chữ ---------------- */
    function fmtInt(n) {
        n = Math.round(Number(n) || 0);
        var neg = n < 0; if (neg) n = -n;
        return (neg ? '-' : '') + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }
    function fmtQty(q) {
        q = Number(q) || 0;
        if (Math.abs(q - Math.round(q)) < 1e-9) return fmtInt(q);
        var s = q.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
        var p = s.split('.');
        return fmtInt(p[0]) + ',' + p[1];
    }
    var D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
    function triple(n, full) {
        var h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), u = n % 10, s = [];
        if (h > 0 || full) s.push(D[h] + ' trăm');
        if (t > 1) s.push(D[t] + ' mươi'); else if (t === 1) s.push('mười'); else if (u > 0 && (h > 0 || full)) s.push('lẻ');
        if (u > 0) {
            if (u === 1 && t > 1) s.push('mốt'); else if (u === 5 && t > 0) s.push('lăm'); else s.push(D[u]);
        }
        return s.join(' ');
    }
    function words(n) {
        n = Math.round(Number(n) || 0);
        var neg = n < 0; if (neg) n = -n;
        if (n === 0) return 'Không đồng';
        var scale = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'], g = [];
        while (n > 0) { g.push(n % 1000); n = Math.floor(n / 1000); }
        var out = [];
        for (var i = g.length - 1; i >= 0; i--) {
            if (g[i] === 0) continue;
            var t = triple(g[i], i < g.length - 1);
            out.push(t + (scale[i] ? ' ' + scale[i] : ''));
        }
        var s = (neg ? 'âm ' : '') + out.join(' ') + ' đồng';
        return s.charAt(0).toUpperCase() + s.slice(1);
    }
    function dmy(iso) {
        var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
        return m ? { d: m[3], m: m[2], y: m[1], text: m[3] + '/' + m[2] + '/' + m[1] } : { d: '..', m: '..', y: '....', text: '' };
    }
    function safeName(s) { return String(s || '').replace(/[^A-Za-z0-9_\-]+/g, '_'); }
    function fileName(data) { var i = data.invoice || {}; return 'HoaDon_' + safeName(i.series) + '-' + safeName(i.no) + '.pdf'; }

    /* ---------------- Nén / nhị phân ---------------- */
    function concat(parts) {
        var len = 0, i; for (i = 0; i < parts.length; i++) len += parts[i].length;
        var out = new Uint8Array(len), o = 0;
        for (i = 0; i < parts.length; i++) { out.set(parts[i], o); o += parts[i].length; }
        return out;
    }
    function deflate(bytes) {
        if (typeof CompressionStream === 'undefined') return Promise.resolve(null);
        try {
            var cs = new CompressionStream('deflate'), w = cs.writable.getWriter();
            w.write(bytes); w.close();
            return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
        } catch (e) { return Promise.resolve(null); }
    }
    function hex4(n) { return ('0000' + n.toString(16)).slice(-4); }

    /* ---------------- Font ---------------- */
    function Font(key, meta, bin) { this.key = key; this.m = meta; this.bin = bin; this.used = {}; this.ref = null; }
    Font.prototype.gid = function (ch) {
        var cp = ch.codePointAt(0), g = this.m.cmap[cp];
        if (g === undefined) { g = this.m.cmap[63]; cp = 63; }   // ký tự lạ -> '?'
        if (g === undefined) g = 0;
        this.used[g] = cp;
        return g;
    };
    Font.prototype.w1000 = function (g) { var w = this.m.w[g]; return w === undefined ? 500 : w; };
    Font.prototype.width = function (s, size) {
        var t = 0, a = Array.from(String(s).normalize('NFC'));
        for (var i = 0; i < a.length; i++) {
            var g = this.m.cmap[a[i].codePointAt(0)];
            if (g === undefined) g = this.m.cmap[63];
            t += this.w1000(g === undefined ? 0 : g);
        }
        return t * size / 1000;
    };
    Font.prototype.hex = function (s) {
        var a = Array.from(String(s).normalize('NFC')), h = '';
        for (var i = 0; i < a.length; i++) h += hex4(this.gid(a[i]));
        return h;
    };

    /* ---------------- Trình dựng trang ---------------- */
    function Doc(fonts) { this.f = fonts; this.pages = []; this.cur = null; }
    Doc.prototype.addPage = function () { this.cur = { ops: [], wm: false }; this.pages.push(this.cur); return this.cur; };
    Doc.prototype.raw = function (s) { this.cur.ops.push(s); };
    function n2(v) { return (Math.round(v * 100) / 100).toString(); }
    function Y(y) { return PH - y; }
    function col(c) {
        if (!c) return '0 0 0';
        var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
        return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)].map(function (v) { return n2(v / 255); }).join(' ') : '0 0 0';
    }
    // văn bản: (chuỗi, x, y đường cơ sở, {f:'r|b|i', s:cỡ, c:màu, a:'l|c|r'})
    Doc.prototype.text = function (str, x, y, o) {
        o = o || {};
        str = String(str == null ? '' : str);
        if (str === '') return 0;
        var f = this.f[o.f || 'r'], s = o.s || 10, w = f.width(str, s);
        if (o.a === 'c') x -= w / 2; else if (o.a === 'r') x -= w;
        this.raw('BT ' + col(o.c) + ' rg /' + f.key + ' ' + n2(s) + ' Tf 1 0 0 1 ' + n2(x) + ' ' + n2(Y(y)) + ' Tm <' + f.hex(str) + '> Tj ET');
        if (o.u) this.line(x, y + 1.6, x + w, y + 1.6, { c: o.c, w: 0.5 });
        return w;
    };
    Doc.prototype.vtext = function (str, x, y, o) {   // chữ dọc, đọc từ dưới lên
        var f = this.f[o.f || 'i'], s = o.s || 7;
        this.raw('BT ' + col(o.c) + ' rg /' + f.key + ' ' + n2(s) + ' Tf 0 1 -1 0 ' + n2(x) + ' ' + n2(Y(y)) + ' Tm <' + f.hex(str) + '> Tj ET');
    };
    Doc.prototype.line = function (x1, y1, x2, y2, o) {
        o = o || {};
        this.raw('q ' + col(o.c) + ' RG ' + n2(o.w || 0.6) + ' w ' + (o.d ? '[' + o.d + '] 0 d ' : '') + n2(x1) + ' ' + n2(Y(y1)) + ' m ' + n2(x2) + ' ' + n2(Y(y2)) + ' l S Q');
    };
    Doc.prototype.rect = function (x, y, w, h, o) {
        o = o || {};
        this.raw('q ' + (o.fill ? col(o.fill) + ' rg ' : '') + (o.c ? col(o.c) + ' RG ' : '') + n2(o.w || 0.8) + ' w ' + n2(x) + ' ' + n2(Y(y + h)) + ' ' + n2(w) + ' ' + n2(h) + ' re ' + (o.fill && o.c ? 'B' : o.fill ? 'f' : 'S') + ' Q');
    };
    Doc.prototype.wrap = function (str, maxW, fk, size) {
        var f = this.f[fk || 'r'], paras = String(str == null ? '' : str).split(/\r?\n/), out = [];
        paras.forEach(function (p) {
            var words = p.split(/\s+/).filter(Boolean), cur = '';
            if (!words.length) { out.push(''); return; }
            words.forEach(function (w) {
                var t = cur ? cur + ' ' + w : w;
                if (f.width(t, size) <= maxW) { cur = t; return; }
                if (cur) out.push(cur);
                if (f.width(w, size) <= maxW) { cur = w; return; }
                var piece = '';   // từ quá dài -> cắt theo ký tự
                Array.from(w).forEach(function (ch) {
                    if (f.width(piece + ch, size) > maxW && piece) { out.push(piece); piece = ch; } else piece += ch;
                });
                cur = piece;
            });
            if (cur) out.push(cur);
        });
        return out.length ? out : [''];
    };

    /* ---------------- Bố cục hóa đơn ---------------- */
    var FORM_TITLE = { '1': 'HÓA ĐƠN GIÁ TRỊ GIA TĂNG', '2': 'HÓA ĐƠN BÁN HÀNG', '3': 'TEM, VÉ, THẺ ĐIỆN TỬ', '4': 'PHIẾU XUẤT KHO KIÊM VẬN CHUYỂN NỘI BỘ', '5': 'PHIẾU XUẤT KHO HÀNG GỬI BÁN ĐẠI LÝ', '6': 'CHỨNG TỪ ĐIỆN TỬ' };
    var RED = '#c8102e', GRAY = '#7a7a7a';

    function layout(doc, data, logo) {
        var inv = data.invoice || {}, sel = data.seller || {}, buy = data.buyer || {}, items = (data.items || []).slice(), tot = data.totals || {};
        var showPlate = !!data.show_plate;
        var FL = 24, FR = 565, FT = 24, FB = PH - 36, IW = FR - FL;
        var d = dmy(inv.date);
        var pageNo = 0;

        function frame() {
            doc.rect(FL, FT, IW, FB - FT, { c: '#000000', w: 1 });
            doc.vtext('(Xuất bởi TTD Portal — bản thể hiện hóa đơn điện tử)', FR + 11, FB - 4, { f: 'i', s: 7, c: '#222222' });
            if (logo && doc.cur) { /* hình mờ vẽ sau khi biết vị trí bảng */ }
        }
        function newPage() { doc.addPage(); pageNo++; frame(); return pageNo; }

        /* ---- Trang 1: tiêu đề ---- */
        newPage();
        var y = FT + 12;
        if (logo) {
            var lw = Math.min(96, 46 * logo.w / logo.h), lh = lw * logo.h / logo.w;
            doc.raw('q ' + n2(lw) + ' 0 0 ' + n2(lh) + ' ' + n2(FL + 12) + ' ' + n2(Y(y + 8 + lh)) + ' cm /Im1 Do Q');
        }
        var title = inv.title || FORM_TITLE[inv.form] || FORM_TITLE['1'];
        doc.text(title, 300, y + 22, { f: 'b', s: 15, c: RED, a: 'c' });
        doc.text('Ngày ' + d.d + ' tháng ' + d.m + ' năm ' + d.y, 300, y + 39, { s: 10.5, a: 'c' });
        var sub = '(BẢN THỂ HIỆN CỦA HÓA ĐƠN ĐIỆN TỬ)';
        if (inv.status === 'draft') sub = '(BẢN NHÁP — CHƯA PHÁT HÀNH)';
        else if (inv.status === 'cancelled') sub = '(HÓA ĐƠN ĐÃ HỦY)';
        else if (inv.status === 'replaced') sub = '(HÓA ĐƠN ĐÃ BỊ THAY THẾ)';
        doc.text(sub, 300, y + 53, { f: 'i', s: 9.5, a: 'c', c: inv.status === 'issued' || inv.status === 'adjusted' ? '#000000' : RED });
        var rx = 468;
        var w1 = doc.text('Ký hiệu: ', rx, y + 24, { s: 10 });
        doc.text(inv.series || '', rx + w1, y + 24, { f: 'b', s: 10 });
        var w2 = doc.text('Số: ', rx, y + 45, { s: 10.5 });
        doc.text(inv.no || '', rx + w2, y + 45, { s: 15, c: RED });
        y += 70;
        if (inv.cqt_code) { doc.text('Mã của CQT: ' + inv.cqt_code, (FL + FR) / 2, y + 4, { s: 9.5, a: 'c' }); }
        y += 16;
        doc.line(FL, y, FR, y, { w: 0.8 });

        /* ---- Bên bán ---- */
        var LX = FL + 8, CX = 128, VX = 136, LH = 14.2, size = 10;
        function kv(label, val, yy, o) {
            o = o || {};
            doc.text(label, LX, yy, { s: size });
            doc.text(':', CX, yy, { s: size });
            if (val !== '' && val != null) doc.text(val, VX, yy, { f: o.b ? 'b' : 'r', s: size });
        }
        y += 15;
        kv('Đơn vị bán hàng', '', y); doc.text(sel.name || '', VX, y, { f: 'b', s: size });
        y += LH; kv('Mã số thuế', sel.tax || '', y, { b: 1 });
        y += LH;
        var addrLines = doc.wrap(sel.address || '', FR - VX - 8, 'r', size);
        kv('Địa chỉ', addrLines[0], y);
        for (var i = 1; i < addrLines.length; i++) { y += LH; doc.text(addrLines[i], VX, y, { s: size }); }
        y += LH; kv('Điện thoại', sel.phone || '', y);
        if (sel.fax) { doc.text('Fax: ' + sel.fax, 290, y, { s: size }); }
        var banks = (sel.banks || []).filter(Boolean);
        if (!banks.length) banks = [''];
        banks.forEach(function (b, idx) {
            y += LH;
            var bl = doc.wrap(b, FR - VX - 8, 'r', size);
            if (idx === 0) kv('Số tài khoản', bl[0], y); else { doc.text(':', CX, y, { s: size }); doc.text(bl[0], VX, y, { s: size }); }
            for (var k = 1; k < bl.length; k++) { y += LH; doc.text(bl[k], VX, y, { s: size }); }
        });
        y += 8;
        doc.line(FL, y, FR, y, { w: 0.8 });

        /* ---- Bên mua (gạch chấm) ---- */
        function dotted(yy) { doc.line(VX - 4, yy + 3.2, FR - 6, yy + 3.2, { w: 0.6, d: '1.6 1.4' }); }
        function bv(label, val, yy, o) {
            o = o || {};
            var x2 = o.x2 || FR - 6;
            doc.text(label, LX, yy, { s: size });
            doc.text(':', CX, yy, { s: size });
            doc.text(val || '', VX, yy, { f: 'r', s: size });
            doc.line(VX - 4, yy + 3.2, x2, yy + 3.2, { w: 0.6, d: '1.6 1.4' });
        }
        y += 15;
        bv('Người mua hàng', buy.person, y); y += LH;
        bv('CCCD', buy.cccd, y); y += LH;
        bv('Tên đơn vị', buy.name, y); y += LH;
        bv('Mã số thuế', buy.tax, y); y += LH;
        bv('Mã ĐVQHNS', buy.budget, y); y += LH;
        var bAddr = doc.wrap(buy.address || '', FR - VX - 10, 'r', size);
        bv('Địa chỉ', bAddr[0], y);
        for (i = 1; i < bAddr.length; i++) { y += LH; doc.text(bAddr[i], VX, y, { s: size }); dotted(y); }
        y += LH;
        doc.text('Hình thức thanh toán', LX, y, { s: size }); doc.text(':', CX, y, { s: size });
        doc.text(inv.payment || '', VX, y, { s: size }); doc.line(VX - 4, y + 3.2, 300, y + 3.2, { w: 0.6, d: '1.6 1.4' });
        doc.text('Số tài khoản :', 310, y, { s: size }); doc.text(buy.account || '', 384, y, { s: size });
        doc.line(380, y + 3.2, FR - 6, y + 3.2, { w: 0.6, d: '1.6 1.4' });
        y += 8;

        /* ---- Bảng hàng hóa ---- */
        var cols = showPlate
            ? [['STT', 30, 'c'], ['Tên hàng hóa, dịch vụ', 178, 'l'], ['Biển kiểm soát', 78, 'c'], ['Đơn vị tính', 48, 'c'], ['Số lượng', 50, 'r'], ['Đơn giá', 74, 'r'], ['Thành tiền', 0, 'r']]
            : [['STT', 32, 'c'], ['Tên hàng hóa, dịch vụ', 250, 'l'], ['Đơn vị tính', 56, 'c'], ['Số lượng', 56, 'r'], ['Đơn giá', 74, 'r'], ['Thành tiền', 0, 'r']];
        var used = 0; cols.forEach(function (c) { used += c[1]; });
        cols[cols.length - 1][1] = IW - used;
        var xs = [FL]; cols.forEach(function (c) { xs.push(xs[xs.length - 1] + c[1]); });
        var idxLabels = showPlate ? ['1', '2', '3', '4', '5', '6', '7 = 5 x 6'] : ['1', '2', '3', '4', '5', '6 = 4 x 5'];
        var nameCol = 1, cellPad = 4;

        function tableHead(yy) {
            var hh = 28, hdrLines = cols.map(function (c) { return doc.wrap(c[0], c[1] - 6, 'b', 10); });
            doc.line(FL, yy, FR, yy, { w: 0.9 });
            cols.forEach(function (c, ci) {
                var ls = hdrLines[ci], by = yy + (hh - ls.length * 11.5) / 2 + 9;
                ls.forEach(function (l, li) { doc.text(l, (xs[ci] + xs[ci + 1]) / 2, by + li * 11.5, { f: 'b', s: 10, a: 'c' }); });
            });
            doc.line(FL, yy + hh, FR, yy + hh, { w: 0.9 });
            cols.forEach(function (c, ci) { doc.text(idxLabels[ci], (xs[ci] + xs[ci + 1]) / 2, yy + hh + 12, { f: 'b', s: 10, a: 'c' }); });
            doc.line(FL, yy + hh + 17, FR, yy + hh + 17, { w: 0.9 });
            return yy + hh + 17;
        }
        function rowCells(r, idx) {
            return [String(idx), null, r.plate || '', r.unit || '', fmtQty(r.qty), fmtInt(r.price), fmtInt(r.amount)];
        }
        // dựng danh sách dòng
        var rows = items.map(function (r, i) {
            var nl = doc.wrap(r.name || '', cols[nameCol][1] - cellPad * 2, 'r', size);
            return { r: r, idx: i + 1, nl: nl, h: Math.max(17, nl.length * 12 + 5) };
        });
        var FOOT_H = 262;     // tổng tiền + bằng chữ + chữ ký (chưa tính dòng tra cứu dưới đáy)
        var bottomLimit = FB - 6;

        var tableTop = y, bodyTop = tableHead(tableTop), yy = bodyTop, tableStartY = bodyTop;
        var pageSegs = [];   // [yTop, yBottom] của phần thân bảng trên mỗi trang (để vẽ vạch dọc)
        var segTop = bodyTop;
        function closeSeg(yEnd) { pageSegs.push([segTop, yEnd, doc.cur]); }
        function drawVerticals(top, bot, page) {
            var save = doc.cur; doc.cur = page;
            for (var c = 0; c <= cols.length; c++) doc.line(xs[c], top - (c >= 0 ? 17 + 28 : 0) * 0, xs[c], bot, { w: 0.9 });
            doc.cur = save;
        }
        var segTops = [{ page: doc.cur, top: tableTop, head: true }];

        rows.forEach(function (rw) {
            if (yy + rw.h > bottomLimit - 4) {
                doc.line(FL, yy, FR, yy, { w: 0.9 });
                segTops[segTops.length - 1].bot = yy;
                newPage();
                var ty = FT + 10;
                doc.text('Hóa đơn ' + (inv.series || '') + '-' + (inv.no || '') + ' (tiếp theo)', FL + 8, ty + 6, { f: 'i', s: 9 });
                ty += 14;
                segTops.push({ page: doc.cur, top: ty, head: true });
                yy = tableHead(ty);
            }
            var cells = rowCells(rw.r, rw.idx), base = yy + 12.5;
            cols.forEach(function (c, ci) {
                if (ci === nameCol) {
                    rw.nl.forEach(function (l, li) { doc.text(l, xs[ci] + cellPad, base + li * 12, { s: size }); });
                    return;
                }
                var t = cells[showPlate ? ci : (ci < 2 ? ci : ci + 1)], al = c[2];
                var px = al === 'c' ? (xs[ci] + xs[ci + 1]) / 2 : al === 'r' ? xs[ci + 1] - cellPad : xs[ci] + cellPad;
                doc.text(t, px, base, { s: size, a: al === 'l' ? 'l' : al });
            });
            yy += rw.h;
            doc.line(FL, yy, FR, yy, { w: 0.4, c: '#8a8a8a' });
        });
        // đệm dòng trống cho giống mẫu (chỉ khi một trang)
        if (pageNo === 1) {
            while (yy - bodyTop < 190 && yy + 17 < bottomLimit - FOOT_H) {
                yy += 17; doc.line(FL, yy, FR, yy, { w: 0.4, c: '#8a8a8a' });
            }
        }
        doc.line(FL, yy, FR, yy, { w: 0.9 });
        var lastPageNeedsFooter = yy + FOOT_H > bottomLimit;
        segTops[segTops.length - 1].bot = yy;
        // hình mờ + vạch dọc cho từng trang
        segTops.forEach(function (sg) {
            drawVerticals(sg.top, sg.bot, sg.page);
            if (logo) {
                var save = doc.cur; doc.cur = sg.page;
                var ww = Math.min(220, (sg.bot - sg.top) * 0.9 * logo.w / logo.h), hh2 = ww * logo.h / logo.w, cx = (FL + FR) / 2 + 20, cy = sg.top + 18 + (sg.bot - sg.top - 18) / 2;
                if (hh2 > 30) doc.raw('q /GS1 gs ' + n2(ww) + ' 0 0 ' + n2(hh2) + ' ' + n2(cx - ww / 2) + ' ' + n2(Y(cy + hh2 / 2)) + ' cm /Im1 Do Q');
                doc.cur = save;
            }
        });
        if (lastPageNeedsFooter) { newPage(); yy = FT + 14; }

        /* ---- Tổng tiền ---- */
        var RV = FR - 8, rowH = 17;
        function money(v) { return fmtInt(v); }
        doc.text('Cộng tiền hàng:', 400, yy + 12.5, { s: size, a: 'r' });
        doc.text(money(tot.base), RV, yy + 12.5, { s: size, a: 'r' });
        yy += rowH; doc.line(FL, yy, FR, yy, { w: 0.9 });
        doc.text('Thuế suất GTGT:', LX, yy + 12.5, { s: size });
        doc.text(tot.rate_label || '', 168, yy + 12.5, { s: size, a: 'c' });
        doc.text('Tiền thuế GTGT:', 400, yy + 12.5, { s: size, a: 'r' });
        doc.text(money(tot.vat), RV, yy + 12.5, { s: size, a: 'r' });
        yy += rowH; doc.line(FL, yy, FR, yy, { w: 0.9 });
        doc.text('Tổng tiền thanh toán:', 400, yy + 12.5, { f: 'b', s: size, a: 'r' });
        doc.text(money(tot.total), RV, yy + 12.5, { f: 'b', s: size, a: 'r' });
        yy += rowH; doc.line(FL, yy, FR, yy, { w: 0.9 });
        var wtxt = words(tot.total), wl = doc.wrap(wtxt, FR - LX - 120 - 8, 'b', size + 0.5);
        var boxH = Math.max(40, 18 + wl.length * 13);
        doc.text('Số tiền viết bằng chữ:', LX, yy + 15, { s: size });
        wl.forEach(function (l, li) { doc.text(l, LX + 104, yy + 15 + li * 13, { f: 'b', s: size + 0.5 }); });
        yy += boxH; doc.line(FL, yy, FR, yy, { w: 0.9 });

        /* ---- Chữ ký ---- */
        yy += 22;
        doc.text('Người mua hàng', 150, yy, { f: 'b', s: 10.5, a: 'c' });
        doc.text('(Ký, ghi rõ họ tên)', 150, yy + 13, { f: 'i', s: 10, a: 'c' });
        doc.text('Người bán hàng', 420, yy, { f: 'b', s: 10.5, a: 'c' });
        doc.text('(Ký, đóng dấu, ghi rõ họ tên)', 420, yy + 13, { f: 'i', s: 10, a: 'c' });
        if (inv.show_sig) {
            var bx = 322, by = yy + 52, bw = 218, bh = 66;
            doc.rect(bx, by, bw, bh, { c: RED, w: 0.8 });
            doc.text('Signature Valid', bx + 6, by + 12, { s: 8, c: RED });
            var sl = doc.wrap('Ký bởi: ' + (sel.name || '').toUpperCase(), 150, 'r', 8);
            sl.forEach(function (l, li) { doc.text(l, bx + 6, by + 24 + li * 10, { s: 8, c: RED }); });
            doc.text('Ký ngày: ' + (inv.signed_date || d.text), bx + 6, by + 24 + sl.length * 10, { s: 8, c: RED });
            // dấu tích xanh
            var ck = [[bx + bw - 52, by + 38], [bx + bw - 44, by + 44], [bx + bw - 36, by + 30], [bx + bw - 12, by + 12], [bx + bw - 19, by + 8], [bx + bw - 36, by + 22], [bx + bw - 44, by + 31]];
            doc.raw('q 0.30 0.69 0.31 rg ' + ck.map(function (p, k) { return n2(p[0]) + ' ' + n2(Y(p[1])) + (k ? ' l' : ' m'); }).join(' ') + ' h f Q');
        }

        /* ---- Tra cứu (đáy trang cuối) ---- */
        var by0 = FB - 30;
        if (inv.lookup_code) {
            var pre = 'Mã nhận hóa đơn: ', mid = inv.lookup_code, post = '   tra cứu tại: ', url = inv.lookup_url || '';
            var tw = doc.f.r.width(pre, 9.5) + doc.f.b.width(mid, 9.5) + doc.f.r.width(post, 9.5) + (url ? doc.f.r.width(url, 9.5) : 0);
            var sx = (FL + FR) / 2 - tw / 2;
            sx += doc.text(pre, sx, by0, { s: 9.5 }); sx += doc.text(mid, sx, by0, { f: 'b', s: 9.5 });
            sx += doc.text(post, sx, by0, { s: 9.5 }); if (url) doc.text(url, sx, by0, { s: 9.5, c: '#0645ad', u: 1 });
        }
        doc.text('(Cần kiểm tra, đối chiếu khi lập, giao nhận hóa đơn)', (FL + FR) / 2, by0 + 12, { f: 'i', s: 9.5, a: 'c' });

        // số trang
        var total = doc.pages.length;
        doc.pages.forEach(function (pg, i) { doc.cur = pg; doc.text('Trang ' + (i + 1) + '/' + total, FR, PH - 22, { s: 9.5, a: 'r' }); });
    }

    /* ---------------- Xuất PDF ---------------- */
    function loadFont(base, key, file) {
        return Promise.all([
            fetch(base + 'serif-' + file + '.json').then(function (r) { if (!r.ok) throw new Error('Không tải được font (' + file + ')'); return r.json(); }),
            fetch(base + 'serif-' + file + '.ttf').then(function (r) { if (!r.ok) throw new Error('Không tải được font (' + file + ')'); return r.arrayBuffer(); })
        ]).then(function (a) { return new Font(key, a[0], new Uint8Array(a[1])); });
    }
    function loadLogo(url) {
        return new Promise(function (res) {
            if (!url) return res(null);
            var im = new Image();
            im.onload = function () {
                try {
                    var sc = Math.min(1, 420 / im.naturalWidth), w = Math.max(1, Math.round(im.naturalWidth * sc)), h = Math.max(1, Math.round(im.naturalHeight * sc));
                    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
                    var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
                    var px = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3), al = new Uint8Array(w * h);
                    // lấy alpha thật từ ảnh gốc
                    var cv2 = document.createElement('canvas'); cv2.width = w; cv2.height = h;
                    var g2 = cv2.getContext('2d'); g2.drawImage(im, 0, 0, w, h);
                    var p2 = g2.getImageData(0, 0, w, h).data, hasAlpha = false;
                    for (var i = 0, j = 0; i < w * h; i++) {
                        var a = p2[i * 4 + 3];
                        if (a < 255) hasAlpha = true;
                        al[i] = a;
                        // ghép lên nền trắng để màu viền mịn
                        rgb[j++] = Math.round((p2[i * 4] * a + 255 * (255 - a)) / 255);
                        rgb[j++] = Math.round((p2[i * 4 + 1] * a + 255 * (255 - a)) / 255);
                        rgb[j++] = Math.round((p2[i * 4 + 2] * a + 255 * (255 - a)) / 255);
                    }
                    res({ w: w, h: h, rgb: rgb, alpha: hasAlpha ? al : null });
                } catch (e) { res(null); }
            };
            im.onerror = function () { res(null); };
            im.src = url;
        });
    }

    function build(data, opts) {
        opts = opts || {};
        var base = opts.base || data.fonts_base || 'assets/fonts/pdf/';
        return Promise.all([loadFont(base, 'F1', 'regular'), loadFont(base, 'F2', 'bold'), loadFont(base, 'F3', 'italic'), loadLogo(data.logo_url)]).then(function (r) {
            var fonts = { r: r[0], b: r[1], i: r[2] }, logo = r[3];
            var doc = new Doc(fonts);
            layout(doc, data, logo);
            return assemble(doc, fonts, logo, data);
        });
    }

    function assemble(doc, fonts, logo, data) {
        var objs = [], pending = [];
        function alloc() { objs.push(null); return objs.length; }
        function set(id, parts) { objs[id - 1] = parts; }
        var catalog = alloc(), pagesId = alloc();
        var fontIds = {};
        var tasks = [];
        function stream(dict, bytes) {
            return deflate(bytes).then(function (z) {
                var useZ = z && z.length < bytes.length, body = useZ ? z : bytes;
                return [enc.encode('<< ' + dict + (useZ ? ' /Filter /FlateDecode' : '') + ' /Length ' + body.length + ' >>\nstream\n'), body, enc.encode('\nendstream')];
            });
        }
        ['r', 'b', 'i'].forEach(function (k) {
            var f = fonts[k], type0 = alloc(), cid = alloc(), desc = alloc(), file = alloc(), tou = alloc();
            f.ref = type0; fontIds[f.key] = type0;
            var gids = Object.keys(f.used).map(Number).sort(function (a, b) { return a - b; });
            var tag = 'TTD' + f.key + 'A+';
            var wArr = gids.map(function (g) { return g + ' [' + f.w1000(g) + ']'; }).join(' ');
            var name = tag + 'LiberationSerif' + (k === 'b' ? '-Bold' : k === 'i' ? '-Italic' : '');
            set(type0, [enc.encode('<< /Type /Font /Subtype /Type0 /BaseFont /' + name + ' /Encoding /Identity-H /DescendantFonts [' + cid + ' 0 R] /ToUnicode ' + tou + ' 0 R >>')]);
            set(cid, [enc.encode('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /' + name + ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ' + desc + ' 0 R /DW 500 /W [' + wArr + '] /CIDToGIDMap /Identity >>')]);
            set(desc, [enc.encode('<< /Type /FontDescriptor /FontName /' + name + ' /Flags 6 /FontBBox [' + f.m.bbox.join(' ') + '] /ItalicAngle ' + (f.m.italic || 0) + ' /Ascent ' + f.m.asc + ' /Descent ' + f.m.desc + ' /CapHeight ' + f.m.cap + ' /StemV 80 /FontFile2 ' + file + ' 0 R >>')]);
            tasks.push(stream('/Length1 ' + f.bin.length, f.bin).then(function (p) { set(file, p); }));
            var cm = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n';
            for (var s = 0; s < gids.length; s += 100) {
                var chunk = gids.slice(s, s + 100);
                cm += chunk.length + ' beginbfchar\n' + chunk.map(function (g) { var cp = f.used[g]; var u = cp > 0xFFFF ? '' : hex4(cp); return '<' + hex4(g) + '> <' + u + '>'; }).join('\n') + '\nendbfchar\n';
            }
            cm += 'endcmap CMapName currentdict /CMap defineresource pop end end';
            tasks.push(stream('', enc.encode(cm)).then(function (p) { set(tou, p); }));
        });
        var imId = 0, smId = 0;
        if (logo) {
            imId = alloc();
            var imDict = '/Type /XObject /Subtype /Image /Width ' + logo.w + ' /Height ' + logo.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8';
            if (logo.alpha) { smId = alloc(); tasks.push(stream('/Type /XObject /Subtype /Image /Width ' + logo.w + ' /Height ' + logo.h + ' /ColorSpace /DeviceGray /BitsPerComponent 8', logo.alpha).then(function (p) { set(smId, p); })); imDict += ' /SMask ' + smId + ' 0 R'; }
            tasks.push(stream(imDict, logo.rgb).then(function (p) { set(imId, p); }));
        }
        var gsId = alloc(); set(gsId, [enc.encode('<< /Type /ExtGState /ca 0.09 /CA 0.09 >>')]);
        var kids = [];
        doc.pages.forEach(function (pg) {
            var pid = alloc(), cid2 = alloc(); kids.push(pid);
            var res = '/Font << ' + Object.keys(fontIds).map(function (k) { return '/' + k + ' ' + fontIds[k] + ' 0 R'; }).join(' ') + ' >> /ExtGState << /GS1 ' + gsId + ' 0 R >>' + (imId ? ' /XObject << /Im1 ' + imId + ' 0 R >>' : '');
            set(pid, [enc.encode('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << ' + res + ' >> /Contents ' + cid2 + ' 0 R >>')]);
            tasks.push(stream('', enc.encode(pg.ops.join('\n'))).then(function (p) { set(cid2, p); }));
        });
        set(pagesId, [enc.encode('<< /Type /Pages /Kids [' + kids.map(function (k) { return k + ' 0 R'; }).join(' ') + '] /Count ' + kids.length + ' >>')]);
        set(catalog, [enc.encode('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>')]);
        var infoId = alloc(), inv = data.invoice || {};
        function pdfStr(s) { var h = 'FEFF'; Array.from(String(s)).forEach(function (ch) { var c = ch.codePointAt(0); if (c > 0xFFFF) { c -= 0x10000; h += hex4(0xD800 + (c >> 10)) + hex4(0xDC00 + (c & 1023)); } else h += hex4(c); }); return '<' + h + '>'; }
        set(infoId, [enc.encode('<< /Title ' + pdfStr('Hóa đơn ' + (inv.series || '') + '-' + (inv.no || '')) + ' /Creator ' + pdfStr('TTD Portal') + ' /Producer ' + pdfStr('TTD Portal') + ' >>')]);

        return Promise.all(tasks).then(function () {
            var chunks = [enc.encode('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n')], off = chunks[0].length, offsets = [];
            objs.forEach(function (parts, i) {
                offsets.push(off);
                var head = enc.encode((i + 1) + ' 0 obj\n'), tail = enc.encode('\nendobj\n');
                var all = [head].concat(parts, [tail]);
                all.forEach(function (c) { chunks.push(c); off += c.length; });
            });
            var xr = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
            offsets.forEach(function (o) { xr += ('0000000000' + o).slice(-10) + ' 00000 n \n'; });
            xr += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalog + ' 0 R /Info ' + infoId + ' 0 R >>\nstartxref\n' + off + '\n%%EOF\n';
            chunks.push(enc.encode(xr));
            return new Blob(chunks, { type: 'application/pdf' });
        });
    }

    window.TTDInvoicePDF = { build: build, words: words, fileName: fileName, fmtInt: fmtInt };
})();
