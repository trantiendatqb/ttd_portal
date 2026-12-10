/* TTD Portal — Xuất Excel & In có thông tin portal. Cấu hình do máy chủ chèn vào window.TTD_PORTAL (includes/export_kit.php).
 * API: TTDExport.exportTable(el) / exportAll() / exportData({title,tables}) / printTable(el) / printPage() / printElement(el, opts) */
(function () {
    'use strict';
    var P = window.TTD_PORTAL;
    if (!P) return;
    var loadedAt = Date.now();
    var IGNORE_SEL = '.modal,.ttd-no-export,[data-export="off"],.ttd-nav,.ttd-appbar,.ttd-export-panel';

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function clean(s) { return String(s || '').replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); }
    function toast(msg, ms) {
        var t = document.createElement('div'); t.className = 'ttd-export-toast no-print'; t.textContent = msg; document.body.appendChild(t);
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, ms || 2600);
    }
    function two(n) { return (n < 10 ? '0' : '') + n; }
    /* Giờ máy chủ (UTC+7) ngay lúc in, tính từ mốc máy chủ gửi xuống. */
    function serverNow() {
        var d = new Date((P.serverEpoch + (Date.now() - loadedAt) / 1000 + 7 * 3600) * 1000);
        return { d: d, text: two(d.getUTCDate()) + '/' + two(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + two(d.getUTCHours()) + ':' + two(d.getUTCMinutes()),
            stamp: d.getUTCFullYear() + two(d.getUTCMonth() + 1) + two(d.getUTCDate()) + '-' + two(d.getUTCHours()) + two(d.getUTCMinutes()) };
    }
    function docCode() {
        // Dạng Cổng dịch vụ công: 000.00.NN.Hyy-yymmdd-SSSS (NN theo ứng dụng, SSSS = số thứ tự 4 chữ số)
        var n = serverNow(), r = String(1 + Math.floor(Math.random() * 9999)), yy = String(n.d.getUTCFullYear()).slice(2);
        while (r.length < 4) r = '0' + r;
        var APP = { PORTAL: 0, HR: 1, ACCT: 2, IT: 3, MEDIA: 4, EXEC: 5, DASH: 6, TASK: 7, ADMIN: 8 }, k = APP[P.appCode] || 0;
        return { code: '000.00.' + (k < 10 ? '0' : '') + k + '.H' + yy + '-' + yy + two(n.d.getUTCMonth() + 1) + two(n.d.getUTCDate()) + '-' + r, time: n.text };
    }

    /* ---------------- Đọc bảng ---------------- */
    function cellText(td) {
        var c = td.cloneNode(true);
        Array.prototype.forEach.call(c.querySelectorAll('.no-export,script,style,button,.btn,svg,.dropdown-menu,form[data-noexport]'), function (n) { n.remove(); });
        var origIn = td.querySelectorAll('input,select,textarea'), cloneIn = c.querySelectorAll('input,select,textarea');
        Array.prototype.forEach.call(cloneIn, function (n, i) {
            var o = origIn[i], v = '';
            if (o) {
                if (o.type === 'checkbox' || o.type === 'radio') v = o.checked ? '✓' : '';
                else if (o.type === 'hidden' || o.type === 'password') v = '';
                else if (o.tagName === 'SELECT') v = o.options[o.selectedIndex] ? o.options[o.selectedIndex].text : '';
                else v = o.value;
            }
            n.replaceWith(document.createTextNode(v));
        });
        Array.prototype.forEach.call(c.querySelectorAll('br'), function (b) { b.replaceWith(document.createTextNode('\n')); });
        Array.prototype.forEach.call(c.querySelectorAll('p,div,li'), function (b) { b.appendChild(document.createTextNode('\n')); });
        return clean(c.textContent);
    }
    function rowHidden(tr) { return tr.hidden || tr.style.display === 'none' || tr.classList.contains('d-none'); }
    function rowCells(tr) {
        var out = [];
        Array.prototype.forEach.call(tr.children, function (td) {
            if (td.tagName !== 'TD' && td.tagName !== 'TH') return;
            var span = parseInt(td.getAttribute('colspan') || '1', 10) || 1, t = cellText(td), isAct = !!td.querySelector('button,.btn,input[type=checkbox],input[type=radio]');
            for (var i = 0; i < span; i++) out.push({ t: i === 0 ? t : '', act: isAct && t === '' });
        });
        return out;
    }
    function tableName(table, idx) {
        var n = table.getAttribute('data-export-name');
        if (n) return n;
        var card = table.closest('.card,.ttd-card,section');
        if (card) {
            var h = card.querySelector('.card-header,.ttd-section-title,h1,h2,h3,h4,h5,h6');
            if (h && !h.contains(table)) { var t = clean(h.textContent).split('\n')[0]; if (t) return t.slice(0, 60); }
        }
        var p = table.previousElementSibling, guard = 0;
        while (p && guard++ < 4) { if (/^H[1-6]$/.test(p.tagName)) return clean(p.textContent).slice(0, 60); p = p.previousElementSibling; }
        return 'Bảng ' + (idx + 1);
    }
    /** @return {name, headers, rows} hoặc null nếu bảng rỗng */
    function extract(table, idx) {
        var headRows = table.tHead ? Array.prototype.slice.call(table.tHead.rows) : [];
        var bodyRows = [];
        Array.prototype.forEach.call(table.tBodies, function (b) { Array.prototype.forEach.call(b.rows, function (r) { bodyRows.push(r); }); });
        if (table.tFoot) Array.prototype.forEach.call(table.tFoot.rows, function (r) { bodyRows.push(r); });
        if (!headRows.length && bodyRows.length && bodyRows[0].querySelector('th') && !bodyRows[0].querySelector('td')) headRows = [bodyRows.shift()];
        bodyRows = bodyRows.filter(function (r) { return !rowHidden(r); });
        var head = headRows.length ? rowCells(headRows[headRows.length - 1]) : [];
        var data = bodyRows.map(rowCells).filter(function (r) { return r.some(function (c) { return c.t !== ''; }); });
        if (!data.length) return null;
        var nc = Math.max(head.length, data.reduce(function (m, r) { return Math.max(m, r.length); }, 0));
        var drop = [];
        for (var c = 0; c < nc; c++) {
            var h = head[c] ? head[c].t : '';
            var allAct = data.every(function (r) { return !r[c] || r[c].t === ''; }) && data.some(function (r) { return r[c] && r[c].act; });
            if (/^(thao tác|tác vụ|hành động|actions?|chọn)$/i.test(h) || (h === '' && allAct)) drop.push(c);
        }
        function keep(arr) { return arr.filter(function (_, i) { return drop.indexOf(i) < 0; }); }
        var headers = keep(Array.apply(null, Array(nc)).map(function (_, i) { return head[i] ? head[i].t : ''; }));
        var rows = data.map(function (r) { return keep(Array.apply(null, Array(nc)).map(function (_, i) { return r[i] ? r[i].t : ''; })); });
        if (!headers.length) return null;
        return { name: tableName(table, idx), headers: headers, rows: rows };
    }
    function pageTables() {
        var out = [], all = document.querySelectorAll('table');
        Array.prototype.forEach.call(all, function (t, i) {
            if (t.closest(IGNORE_SEL) || t.parentElement.closest('table')) return;
            var x = extract(t, out.length);
            if (x) { x.el = t; out.push(x); }
        });
        return out;
    }
    function pageTitle() {
        var h = document.querySelector('.ttd-page-head h1,.ttd-appbar-title');
        var t = h ? clean(h.textContent) : '';
        return t || clean((document.title || '').replace(/ - TTD Portal$/, '')) || P.app;
    }

    /* ---------------- Excel ---------------- */
    function download(blob, name) {
        var a = document.createElement('a'), url = URL.createObjectURL(blob);
        a.href = url; a.download = name; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    }
    function exportData(payload, btn) {
        payload.page = P.page;
        if (btn) btn.disabled = true;
        toast('Đang tạo file Excel…', 1800);
        return fetch(P.api, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': P.csrf }, body: JSON.stringify(payload) })
            .then(function (r) {
                if (!r.ok) return r.json().catch(function () { return { error: 'Lỗi máy chủ (' + r.status + ').' }; }).then(function (j) { throw new Error(j.error || 'Không xuất được.'); });
                var m = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '');
                return r.blob().then(function (b) { download(b, m ? m[1] : 'TTD_export.xlsx'); toast('Đã xuất file Excel.'); });
            })
            .catch(function (e) { alert('Xuất Excel thất bại: ' + e.message); })
            .then(function () { if (btn) btn.disabled = false; });
    }
    function exportTable(table, btn) {
        var x = extract(table, 0);
        if (!x) { toast('Bảng không có dữ liệu.'); return; }
        return exportData({ title: x.name, tables: [{ name: x.name, title: x.name, headers: x.headers, rows: x.rows }] }, btn);
    }
    function exportAll() {
        var ts = pageTables();
        if (!ts.length) { toast('Trang này chưa có bảng dữ liệu.'); return; }
        return exportData({ title: pageTitle(), tables: ts.map(function (t) { return { name: t.name, title: t.name, headers: t.headers, rows: t.rows }; }) });
    }

    /* ---------------- In ---------------- */
    var PRINT_CSS = '@page{size:A4 {ORI};margin:12mm 10mm 16mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff!important;color:#111;font-family:"Segoe UI",Arial,sans-serif;font-size:11.5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
        + '.ph{display:flex;gap:12px;align-items:center;border-bottom:2.5px solid {ACC};padding-bottom:8px;margin-bottom:10px}.ph img{height:46px;width:auto}.ph .co{flex:1}.ph .co b{font-size:15px;color:{ACC};display:block;text-transform:uppercase}'
        + '.ph .co small{display:block;color:#555;font-size:10px;line-height:1.4}.ph .dc{text-align:right;font-size:10px;color:#444;line-height:1.5}.ph .dc b{color:#111}'
        + 'h1.pt{font-size:18px;text-align:center;margin:8px 0 2px;text-transform:uppercase;letter-spacing:.02em}.psub{text-align:center;color:#555;font-size:10.5px;margin-bottom:10px}'
        + 'table{border-collapse:collapse;width:100%;margin:6px 0 14px}th,td{border:1px solid #9aa3b2;padding:4px 6px;vertical-align:top;text-align:left;word-break:break-word}'
        + 'thead{display:table-header-group}th{background:{TINT}!important;color:#111;font-weight:700;font-size:10.5px}tr{break-inside:avoid}tbody tr:nth-child(even) td{background:#fafbfd}'
        + 'h2.tn{font-size:13px;margin:12px 0 4px;color:{ACC}}.pv{font-weight:600}.badge{border:1px solid #999;border-radius:8px;padding:0 6px;font-size:10px}'
        + '.card{border:1px solid #cfd6e2!important;box-shadow:none!important;border-radius:6px!important;margin-bottom:10px;break-inside:avoid-page}.card-header{background:#f3f6fb!important;font-weight:700;padding:5px 8px}.card-body{padding:8px}'
        + '.table-responsive{overflow:visible!important}.sticky-top,.fixed-top,.fixed-bottom{position:static!important}.row{display:flex;flex-wrap:wrap}.row>*{flex:1 1 0;min-width:0;padding:0 5px}'
        + '.ttd-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px}.ttd-kpi{display:flex;gap:8px;border:1px solid #cfd6e2;border-radius:6px;padding:6px 8px;align-items:center}.ttd-kpi-ic{display:none}.ttd-kpi-v{font-weight:800;font-size:15px}.ttd-kpi-l,.ttd-kpi-s{font-size:10px;color:#555;display:block}'
        + '.ps{display:flex;justify-content:space-around;margin-top:26px;break-inside:avoid}.ps div{text-align:center;width:30%}.ps b{display:block}.ps i{font-size:10px;color:#666}.ps .sp{height:62px}'
        + '.pf{position:fixed;left:0;right:0;bottom:0;border-top:1px solid #aab;padding-top:3px;font-size:9px;color:#555;display:flex;justify-content:space-between;background:#fff}'
        + '@page{@bottom-right{content:"Trang " counter(page) " / " counter(pages);font-size:9px;color:#555}}body{padding-bottom:18px}.tmpimg{max-width:100%}';

    function printHtml(title, bodyHtml, opts) {
        opts = opts || {};
        var dc = docCode();
        var tint = P.accent; // nền tiêu đề cột: màu giao diện nhạt
        function mix(hex, t) { var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; function m(v) { return Math.round(v + (255 - v) * t); } return '#' + [m(r), m(g), m(b)].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''); }
        var css = PRINT_CSS.replace('{ORI}', opts.orientation === 'landscape' ? 'landscape' : 'portrait').replace(/\{ACC\}/g, P.accent).replace('{TINT}', mix(tint, 0.82));
        var contact = [P.address, P.phone ? 'ĐT: ' + P.phone : '', P.email, P.website, P.taxcode ? 'MST: ' + P.taxcode : ''].filter(Boolean).join('  •  ');
        var sign = opts.sign === false ? '' : '<div class="ps">' + (P.sign || []).map(function (s) { return '<div><b>' + esc(s) + '</b><i>(Ký, ghi rõ họ tên)</i><div class="sp"></div></div>'; }).join('') + '</div>';
        var head = '<div class="ph"><img src="' + esc(P.logo) + '" alt=""><div class="co"><b>' + esc(P.company) + '</b>' + (P.slogan ? '<small>' + esc(P.slogan) + '</small>' : '') + (contact ? '<small>' + esc(contact) + '</small>' : '') + '</div>'
            + '<div class="dc">Mã tài liệu: <b>' + esc(dc.code) + '</b><br>Ngày in: <b>' + esc(dc.time) + '</b><br>' + esc(P.app) + '</div></div>'
            + '<h1 class="pt">' + esc(title) + '</h1><div class="psub">Người in: <b>' + esc(P.user) + '</b>' + (P.code ? ' (' + esc(P.code) + ')' : '') + (P.dept ? ' — ' + esc(P.dept) : '') + ' • ' + esc(P.role) + '</div>';
        var foot = '<div class="pf"><span>' + esc(P.footer || '') + '</span><span>' + esc(P.portal) + ' • ' + esc(dc.code) + '</span></div>';
        var base = '<base href="' + esc(location.href) + '">';
        var links = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">'
            + '<link rel="stylesheet" href="' + esc(new URL(P.css, location.href).href) + '">'
            + (opts.css || []).map(function (h) { return '<link rel="stylesheet" href="' + esc(new URL(h, location.href).href) + '">'; }).join('');
        var doc = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>' + esc(dc.code + ' - ' + title) + '</title>' + base + links + '<style>' + css + '</style></head><body>' + head + bodyHtml + sign + foot + '</body></html>';
        var old = document.getElementById('ttd-print-frame'); if (old) old.remove();
        var f = document.createElement('iframe');
        f.id = 'ttd-print-frame'; f.setAttribute('aria-hidden', 'true');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
        document.body.appendChild(f);
        var w = f.contentWindow, d = w.document, fired = false;
        function go() {
            if (fired) return; fired = true;
            var run = function () { try { w.focus(); w.print(); } catch (e) { alert('Không mở được hộp thoại in.'); } };
            (w.document.fonts && w.document.fonts.ready ? w.document.fonts.ready : Promise.resolve()).then(function () { setTimeout(run, 250); });
        }
        d.open(); d.write(doc); d.close();
        f.onload = go; setTimeout(go, 2500);
        try { fetch(P.api + '?hanhdong=print_log', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': P.csrf }, body: JSON.stringify({ page: P.page, title: title, doc_code: dc.code }) }); } catch (e) {}
    }

    function tableHtml(x) {
        return '<h2 class="tn">' + esc(x.name) + '</h2><table><thead><tr>' + x.headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>'
            + x.rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c).replace(/\n/g, '<br>') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
    }
    function printTable(table) {
        var x = extract(table, 0);
        if (!x) { toast('Bảng không có dữ liệu.'); return; }
        printHtml(x.name, tableHtml(x), { orientation: x.headers.length > 6 ? 'landscape' : 'portrait' });
    }
    function printTables(list, title) {
        printHtml(title, list.map(tableHtml).join(''), { orientation: list.some(function (x) { return x.headers.length > 6; }) ? 'landscape' : 'portrait' });
    }
    /** Chụp một vùng DOM (giữ giá trị ô nhập, biểu đồ canvas) rồi in. */
    function printElement(el, opts) {
        opts = opts || {};
        var cvOrig = el.querySelectorAll('canvas'), imgs = [];
        Array.prototype.forEach.call(cvOrig, function (c, i) { try { imgs[i] = c.toDataURL('image/png'); } catch (e) { imgs[i] = ''; } c.setAttribute('data-ttd-cv', i); });
        var inOrig = el.querySelectorAll('input,select,textarea');
        var clone = el.cloneNode(true);
        Array.prototype.forEach.call(clone.querySelectorAll('canvas'), function (c) {
            var i = c.getAttribute('data-ttd-cv'); if (i != null && imgs[i]) { var im = document.createElement('img'); im.src = imgs[i]; im.className = 'tmpimg'; c.replaceWith(im); } else c.remove();
        });
        Array.prototype.forEach.call(cvOrig, function (c) { c.removeAttribute('data-ttd-cv'); });
        Array.prototype.forEach.call(clone.querySelectorAll('input,select,textarea'), function (n, i) {
            var o = inOrig[i]; if (!o) return;
            if (o.type === 'hidden' || o.type === 'password' || o.type === 'submit' || o.type === 'button' || o.type === 'file') { n.remove(); return; }
            var v = (o.type === 'checkbox' || o.type === 'radio') ? (o.checked ? '☑' : '☐') : (o.tagName === 'SELECT' ? (o.options[o.selectedIndex] ? o.options[o.selectedIndex].text : '') : o.value);
            var s = document.createElement('span'); s.className = 'pv'; s.textContent = v; n.replaceWith(s);
        });
        Array.prototype.forEach.call(clone.querySelectorAll('.ttd-appbar,.app-tabs,.ttd-nav,.ttd-nav-backdrop,.ttd-theme-banner,.ttd-deco-strip,.ttd-fx-canvas,.no-print,.ttd-export-fab,.ttd-tbl-tools,script,style,link,noscript,.modal,.offcanvas,.toast,iframe,video,audio,button,.btn,.ttd-export-toast,.fab-compose,#ttdBellMount,.nav-tabs'), function (n) { n.remove(); });
        printHtml(opts.title || pageTitle(), clone.innerHTML, opts);
    }
    function printPage() {
        var root = document.querySelector('[data-print-root]');
        if (!root) { toast('Trang này không có nội dung để in. Hãy in bảng dữ liệu cụ thể.'); return; }
        printElement(root, { title: pageTitle(), orientation: 'portrait' });
    }
    function printAreas() {
        return Array.prototype.map.call(document.querySelectorAll('[data-ttd-print]'), function (el) { return { name: el.getAttribute('data-ttd-print'), el: el }; });
    }

    /* ---------------- Giao diện nút ---------------- */
    function injectTableTools() {
        if (P.tools === false) return;
        pageTables().forEach(function (x) {
            var t = x.el;
            if (t.getAttribute('data-ttd-tools')) return;
            t.setAttribute('data-ttd-tools', '1');
            var bar = document.createElement('div');
            bar.className = 'ttd-tbl-tools no-print';
            bar.innerHTML = '<button type="button" data-act="xl" title="Xuất bảng này ra Excel"><i class="bi bi-file-earmark-excel"></i>Excel</button><button type="button" data-act="pr" title="In bảng này kèm thông tin portal"><i class="bi bi-printer"></i>In</button>';
            bar.addEventListener('click', function (e) {
                var b = e.target.closest('button'); if (!b) return;
                e.preventDefault(); e.stopPropagation();
                if (b.getAttribute('data-act') === 'xl') exportTable(t, b); else printTable(t);
            });
            (t.closest('.table-responsive') || t).insertAdjacentElement('beforebegin', bar);
        });
    }
    /** Nút nổi CHỈ xuất hiện khi trang có thứ đáng in: bảng dữ liệu, vùng khai báo data-ttd-print hoặc data-print-root. */
    function printable() { return pageTables().length > 0 || printAreas().length > 0 || !!document.querySelector('[data-print-root]'); }
    var fabEl = null;
    function buildFab() {
        var fab = document.createElement('div'); fab.className = 'ttd-export-fab no-print'; fab.hidden = true;
        fab.innerHTML = '<div class="ttd-export-panel" role="menu"></div><button type="button" class="main" title="Xuất Excel / In" aria-label="Xuất Excel hoặc in"><i class="bi bi-printer-fill"></i></button>';
        var panel = fab.querySelector('.ttd-export-panel'), main = fab.querySelector('.main');
        // Trên thanh tiêu đề (cạnh nút ✨ và chuông) giống trang chủ; không có thanh tiêu đề thì giữ nút nổi.
        var inHdr = false;
        if (document.getElementById('ttdBellMount') && window.ttdHdrAdd) {
            var hb = document.createElement('button'); hb.type = 'button'; hb.className = 'ttd-hdr-btn ttd-export-hbtn no-print';
            hb.title = 'Xuất Excel / In'; hb.setAttribute('aria-label', 'Xuất Excel hoặc in'); hb.innerHTML = '<i class="bi bi-printer-fill"></i>'; hb.hidden = true;
            if (window.ttdHdrAdd(hb, 10)) { fab.removeChild(main); main = hb; inHdr = true; fab.classList.add('hdr'); fab._main = hb; }
        }
        function render() {
            var ts = pageTables(), areas = printAreas(), hasRoot = !!document.querySelector('[data-print-root]'), h = '';
            if (ts.length) {
                h += '<h6>Xuất Excel</h6><a data-k="xa"><span><i class="bi bi-file-earmark-spreadsheet me-1"></i>Tất cả bảng trên trang</span><small>' + ts.length + ' bảng</small></a>';
                ts.forEach(function (t, i) { h += '<a data-k="x' + i + '"><span>' + esc(t.name) + '</span><small>' + t.rows.length + ' dòng</small></a>'; });
            }
            h += '<h6>In (kèm thông tin portal)</h6>';
            if (hasRoot) h += '<a data-k="pp"><span><i class="bi bi-file-earmark-text me-1"></i>In nội dung trang này</span></a>';
            areas.forEach(function (a, i) { h += '<a data-k="a' + i + '"><span>In: ' + esc(a.name) + '</span></a>'; });
            ts.forEach(function (t, i) { h += '<a data-k="p' + i + '"><span>In bảng: ' + esc(t.name) + '</span><small>' + t.rows.length + ' dòng</small></a>'; });
            h += '<div class="foot">' + esc(P.company) + ' • Tài liệu gắn mã tra cứu. "Lưu thành PDF" ngay trong hộp thoại in.</div>';
            panel.innerHTML = h; panel._ts = ts; panel._areas = areas;
        }
        main.addEventListener('click', function (e) {
            e.stopPropagation();
            if (!panel.classList.contains('open')) render();
            if (inHdr) { var r = main.getBoundingClientRect(); fab.style.top = Math.round(r.bottom + 8) + 'px'; }
            panel.classList.toggle('open');
        });
        panel.addEventListener('click', function (e) {
            var a = e.target.closest('a[data-k]'); if (!a) return;
            var k = a.getAttribute('data-k'), ts = panel._ts, i = parseInt(k.slice(1), 10);
            panel.classList.remove('open');
            if (k === 'xa') exportAll(); else if (k === 'pp') printPage();
            else if (k[0] === 'x') exportData({ title: ts[i].name, tables: [{ name: ts[i].name, title: ts[i].name, headers: ts[i].headers, rows: ts[i].rows }] });
            else if (k[0] === 'p') printTables([ts[i]], ts[i].name);
            else if (k[0] === 'a') printElement(panel._areas[i].el, { title: panel._areas[i].name, orientation: 'landscape', sign: false });
        });
        document.addEventListener('click', function (e) { if (!fab.contains(e.target) && !main.contains(e.target)) panel.classList.remove('open'); });
        document.body.appendChild(fab);
        return fab;
    }
    /** Hiện/ẩn nút nổi theo nội dung hiện tại (gọi lại mỗi khi trang tự cập nhật). */
    function syncFab() {
        if (!P.fab) return;
        if (!fabEl || !fabEl.isConnected || (fabEl._main && !fabEl._main.isConnected)) { if (fabEl && fabEl.parentNode) fabEl.parentNode.removeChild(fabEl); fabEl = buildFab(); }
        var on = printable();
        fabEl.hidden = !on;
        if (fabEl._main) fabEl._main.hidden = !on;
        if (!on) fabEl.querySelector('.ttd-export-panel').classList.remove('open');
    }
    function refresh() { injectTableTools(); syncFab(); }
    function boot() { refresh(); document.addEventListener('ttd:live-updated', refresh); }
    window.TTDExport = { exportTable: exportTable, exportAll: exportAll, exportData: exportData, printTable: printTable, printPage: printPage, printElement: printElement, printHtml: printHtml, tables: pageTables, refresh: refresh };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
