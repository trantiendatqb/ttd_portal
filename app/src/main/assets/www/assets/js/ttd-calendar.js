/* TTD Portal — Lịch & Xếp việc. Dữ liệu từ dichvu/congviec.php; cấu hình trong window.TTD_CAL (congviec.php). */
(function () {
    'use strict';
    var C = window.TTD_CAL;
    if (!C) return;
    var HH = 44;                                  // chiều cao 1 giờ trong lưới tuần/ngày
    var PRI = { low: '#64748b', medium: '#0f6cbd', high: '#f59e0b', urgent: '#dc2626' };
    var PRI_L = { low: 'Thấp', medium: 'Trung bình', high: 'Cao', urgent: 'Khẩn cấp' };
    var ST_L = { todo: 'Chưa làm', in_progress: 'Đang làm', completed: 'Hoàn thành', cancelled: 'Đã hủy' };
    var WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    var WD_FULL = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
    var COLORS = ['', '#dc2626', '#f59e0b', '#16a34a', '#0891b2', '#0f6cbd', '#7c3aed', '#be185d', '#64748b'];
    var REC_L = { daily: 'ngày', weekly: 'tuần', monthly: 'tháng', yearly: 'năm' };

    function $(s, r) { return (r || document).querySelector(s); }
    function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    function pd(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
    function fd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
    function addD(s, n) { var d = pd(s); d.setDate(d.getDate() + n); return fd(d); }
    function dow(s) { var g = pd(s).getDay(); return g === 0 ? 7 : g; }
    function monday(s) { return addD(s, 1 - dow(s)); }
    function vn(s) { var a = s.split('-'); return a[2] + '/' + a[1] + '/' + a[0]; }
    function vnShort(s) { var a = s.split('-'); return a[2] + '/' + a[1]; }
    function monthLast(s) { return fd(new Date(+s.slice(0, 4), +s.slice(5, 7), 0)); }
    function diff(a, b) { return Math.round((pd(b) - pd(a)) / 86400000); }
    function mins(t) { var a = t.split(':'); return +a[0] * 60 + +a[1]; }
    function tstr(m) { m = Math.max(0, Math.min(1439, m)); return p2(Math.floor(m / 60)) + ':' + p2(m % 60); }

    var S = {
        view: C.init.view, date: C.init.date, items: [], days: {}, counts: {}, meta: null, range: null, seq: 0, mini: C.init.date.slice(0, 7),
        f: { scope: 'mine', assignee: '', department: '', status: [], priority: [], category: '', q: '', overdue: false }
    };
    var FKEY = 'ttd_cal_filters_' + C.me.id;
    try { var sv = JSON.parse(localStorage.getItem(FKEY) || 'null'); if (sv) { for (var k in S.f) if (k in sv) S.f[k] = sv[k]; var vv = localStorage.getItem('ttd_cal_view'); if (vv && !/[?&](?:view|chitiet|cachxem)=/.test(location.search)) S.view = vv; } } catch (e) {}
    if ((S.f.scope === 'all' && !C.isAdmin) || (S.f.scope === 'dept' && !C.isAdmin && !C.leadDept)) S.f.scope = 'mine';

    /* ---------------- API ---------------- */
    function toast(msg, err) {
        var t = document.createElement('div'); t.className = 'cal-toast' + (err ? ' err' : ''); t.textContent = msg; document.body.appendChild(t);
        setTimeout(function () { t.remove(); }, err ? 4200 : 2200);
    }
    function jsonOrErr(r) { return r.json().catch(function () { return { ok: false, error: 'Lỗi máy chủ (' + r.status + ').' }; }); }
    function get(params) {
        var q = new URLSearchParams(params);
        return fetch(C.api + '?' + q.toString(), { credentials: 'same-origin' }).then(jsonOrErr).then(function (d) { if (!d.ok) throw new Error(d.error || 'Lỗi'); return d; });
    }
    function post(action, body) {
        return fetch(C.api + '?hanhdong=' + action, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': C.csrf }, body: JSON.stringify(body || {}) })
            .then(jsonOrErr).then(function (d) { if (!d.ok) throw new Error(d.error || 'Lỗi'); return d; });
    }
    function filterParams(p) {
        var f = S.f;
        p.scope = f.scope;
        if (f.assignee) p.assignee = f.assignee;
        if (f.department) p.department = f.department;
        if (f.status.length) p.status = f.status.join(',');
        if (f.priority.length) p.priority = f.priority.join(',');
        if (f.category) p.category = f.category;
        if (f.q) p.q = f.q;
        if (f.overdue) p.overdue = 1;
        return p;
    }
    function calcRange() {
        var d = S.date;
        if (S.view === 'month') { var from = monday(d.slice(0, 8) + '01'); return [from, addD(from, 41)]; }
        if (S.view === 'week') { var m = monday(d); return [m, addD(m, 6)]; }
        if (S.view === 'day') return [d, d];
        if (S.view === 'agenda') return [d, addD(d, 59)];
        return [d.slice(0, 8) + '01', monthLast(d)];
    }
    function load() {
        var r = calcRange(), seq = ++S.seq;
        S.range = r;
        $('#cLoading').classList.remove('d-none');
        return get(filterParams({ action: 'range', from: r[0], to: r[1] })).then(function (d) {
            if (seq !== S.seq) return;
            S.items = d.items; S.days = d.days; S.counts = d.counts; S.today = d.today;
            render();
        }).catch(function (e) { toast(e.message, true); }).then(function () { if (seq === S.seq) $('#cLoading').classList.add('d-none'); });
    }
    function persist() { try { localStorage.setItem(FKEY, JSON.stringify(S.f)); localStorage.setItem('ttd_cal_view', S.view); } catch (e) {} }

    /* ---------------- Tiện ích hiển thị ---------------- */
    function colorOf(it) { return it.color || PRI[it.priority] || PRI.medium; }
    function dayInfo(ds) { return S.days[ds] || { ld: '', lm: '', sp: [] }; }
    function isHoliday(ds) { return (dayInfo(ds).sp || []).some(function (x) { return x.type === 'holiday'; }) && !(dayInfo(ds).sp || []).some(function (x) { return x.type === 'workday'; }); }
    function lunarLabel(ds) { var i = dayInfo(ds); if (!i.ld) return ''; return (i.ld === 1 || i.ld === 15 ? '<span class="m-l big">' : '<span class="m-l">') + (i.ld === 1 ? i.ld + '/' + i.lm : i.ld) + '</span>'; }
    function spLabels(ds, max) {
        var sp = dayInfo(ds).sp || [], out = '';
        sp.slice(0, max || 2).forEach(function (x) { out += '<div class="m-sp ' + esc(x.type) + '" title="' + esc(x.t) + '">' + esc(x.t) + '</div>'; });
        return out;
    }
    function timeTxt(it) { return it.all_day || !it.st ? '' : it.st + (it.et ? '–' + it.et : ''); }
    function tip(it) {
        return it.title + '\n' + (timeTxt(it) ? timeTxt(it) + ' · ' : '') + ST_L[it.status] + ' · ' + PRI_L[it.priority] + '\nNgười thực hiện: ' + it.assignee + (it.location ? '\nĐịa điểm: ' + it.location : '') + (it.department ? '\nPhòng: ' + it.department : '');
    }
    function icons(it) {
        return (it.recurring ? '<i class="bi bi-arrow-repeat" title="Lặp lại"></i>' : '') + (it.private ? '<i class="bi bi-lock-fill" title="Riêng tư"></i>' : '') +
            (it.chk[1] ? '<i class="bi bi-check2-square" title="' + it.chk[0] + '/' + it.chk[1] + '"></i>' : '');
    }
    function chip(it) {
        return '<div class="cal-chip st-' + it.status + (it.overdue ? ' overdue' : '') + '" draggable="' + (it.can_edit ? 'true' : 'false') + '" data-id="' + it.id + '" data-occ="' + it.occ + '" style="--c:' + colorOf(it) + '" title="' + esc(tip(it)) + '">'
            + (it.all_day || !it.st ? '' : '<b>' + it.st + '</b> ') + icons(it) + esc(it.title) + '</div>';
    }
    function itemsOn(ds) { return S.items.filter(function (it) { return it.start <= ds && it.end >= ds; }); }
    function titleOf() {
        var d = pd(S.date), sub = '';
        if (S.view === 'month') {
            var mid = S.date.slice(0, 8) + '15', L = dayInfo(mid);
            sub = L.lt ? 'Âm lịch giữa tháng: ' + L.lt : '';
            return ['Tháng ' + (d.getMonth() + 1) + ' / ' + d.getFullYear(), sub];
        }
        if (S.view === 'week') { var m = monday(S.date); return ['Tuần ' + vnShort(m) + ' – ' + vn(addD(m, 6)), '']; }
        if (S.view === 'day') { var i = dayInfo(S.date); return [WD_FULL[d.getDay()] + ', ' + vn(S.date), i.lt ? 'Âm lịch: ' + i.lt : '']; }
        if (S.view === 'agenda') return ['Lịch trình 60 ngày từ ' + vn(S.date), 'đến ' + vn(addD(S.date, 59))];
        return ['Bảng công việc tháng ' + (d.getMonth() + 1) + ' / ' + d.getFullYear(), 'Kéo thẻ giữa các cột để đổi trạng thái'];
    }

    /* ---------------- Render ---------------- */
    function render() {
        var t = titleOf();
        $('#cTitle').textContent = t[0]; $('#cSub').textContent = t[1];
        $$('#cViews button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-view') === S.view); });
        $('#cJump').value = S.date;
        var main = $('#calMain');
        main.innerHTML = S.view === 'month' ? renderMonth() : (S.view === 'week' || S.view === 'day') ? renderGrid(S.view === 'week' ? 7 : 1) : S.view === 'agenda' ? renderAgenda() : renderBoard();
        if (S.view === 'week' || S.view === 'day') {
            var body = $('.tg-body', main); if (body) body.scrollTop = Math.max(0, (S.view === 'day' || S.range[0] <= S.today && S.today <= S.range[1] ? new Date().getHours() - 2 : 7) * HH);
        }
        renderMini(); renderStats(); renderLoad();
        if (window.TTDExport && TTDExport.refresh) TTDExport.refresh();
    }

    function renderMonth() {
        var h = '<div class="m-head">' + ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div><div class="m-grid">';
        var curM = S.date.slice(0, 7), ds = S.range[0];
        for (var i = 0; i < 42; i++, ds = addD(ds, 1)) {
            var its = itemsOn(ds), isOther = ds.slice(0, 7) !== curM, d = dow(ds), cls = 'm-cell' + (isOther ? ' o' : '') + (ds === S.today ? ' today' : '') + (isHoliday(ds) ? ' hol' : '');
            h += '<div class="' + cls + '" data-date="' + ds + '"><div class="m-top"><span class="m-n' + (d === 7 || isHoliday(ds) ? ' sun' : '') + '" data-day="' + ds + '">' + +ds.slice(8) + '</span>' + lunarLabel(ds) + '</div>' + spLabels(ds, 2)
                + '<div class="m-chips">' + its.slice(0, 3).map(chip).join('') + '</div>' + (its.length > 3 ? '<span class="more-link" data-day="' + ds + '">+' + (its.length - 3) + ' việc khác</span>' : '')
                + '<button class="m-add" data-add="' + ds + '" title="Thêm việc ngày này" aria-label="Thêm việc">+</button></div>';
        }
        return h + '</div>';
    }

    function layoutDay(list) {
        list = list.slice().sort(function (a, b) { return mins(a.st) - mins(b.st) || a.id - b.id; });
        var lanes = [], placed = list.map(function (it) {
            var s = mins(it.st), e = it.et ? Math.max(mins(it.et), s + 30) : s + 60, l = 0;
            while (lanes[l] !== undefined && lanes[l] > s) l++;
            lanes[l] = e;
            return { it: it, s: s, e: e, lane: l };
        });
        var n = Math.max(1, lanes.length);
        placed.forEach(function (p) { p.n = n; });
        return placed;
    }
    function renderGrid(n) {
        var start = n === 7 ? monday(S.date) : S.date, days = [], i;
        for (i = 0; i < n; i++) days.push(addD(start, i));
        var h = '<div class="tg" style="--n:' + n + ';--hh:' + HH + 'px"><div class="tg-head"><div></div>';
        days.forEach(function (ds) { var d = pd(ds).getDay(); h += '<div class="th' + (ds === S.today ? ' today' : '') + '" data-day="' + ds + '"><small>' + WD[d] + '</small><b>' + +ds.slice(8) + '</b><small>' + (dayInfo(ds).lt || '') + '</small>' + spLabels(ds, 2) + '</div>'; });
        h += '</div><div class="tg-all"><div class="lbl">Cả ngày</div>';
        days.forEach(function (ds) {
            h += '<div class="ac" data-date="' + ds + '">' + itemsOn(ds).filter(function (it) { return it.all_day || !it.st || it.start !== it.end; }).map(chip).join('') + '</div>';
        });
        h += '</div><div class="tg-body"><div class="tg-hours">';
        for (i = 0; i < 24; i++) h += '<div>' + (i ? p2(i) + ':00' : '') + '</div>';
        h += '</div><div class="tg-cols">';
        var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
        days.forEach(function (ds) {
            var timed = itemsOn(ds).filter(function (it) { return !it.all_day && it.st && it.start === it.end; });
            h += '<div class="tg-col' + (ds === S.today ? ' today' : '') + '" data-date="' + ds + '">';
            layoutDay(timed).forEach(function (p) {
                var it = p.it, w = 100 / p.n;
                h += '<div class="tg-ev st-' + it.status + (it.overdue ? ' overdue' : '') + '" draggable="' + (it.can_edit ? 'true' : 'false') + '" data-id="' + it.id + '" data-occ="' + it.occ + '" style="--c:' + colorOf(it) + ';top:' + (p.s / 60 * HH) + 'px;height:' + Math.max(20, (p.e - p.s) / 60 * HH - 2) + 'px;left:calc(' + (p.lane * w) + '% + 1px);width:calc(' + w + '% - 3px)" title="' + esc(tip(it)) + '"><b>' + it.st + '</b> ' + icons(it) + esc(it.title) + '</div>';
            });
            if (ds === S.today) h += '<div class="tg-now" style="top:' + (nowMin / 60 * HH) + 'px"></div>';
            h += '</div>';
        });
        return h + '</div></div></div>';
    }

    function renderAgenda() {
        var h = '', ds = S.range[0], any = false;
        for (var i = 0; i < 60; i++, ds = addD(ds, 1)) {
            var its = itemsOn(ds), sp = dayInfo(ds).sp || [];
            if (!its.length && !sp.length) continue;
            if (!its.length && ds !== S.today) { if (!sp.some(function (x) { return x.type === 'holiday' || x.type === 'company'; })) continue; }
            any = true;
            h += '<div class="ag-day' + (ds === S.today ? ' today' : '') + '"><div class="ag-date"><b>' + WD[pd(ds).getDay()] + ', ' + vnShort(ds) + '</b><small>Âm lịch ' + esc(dayInfo(ds).lt || '') + '</small>' + spLabels(ds, 3) + '</div><div>';
            if (!its.length) h += '<div class="text-muted small">Không có công việc.</div>';
            its.forEach(function (it) {
                h += '<div class="ag-row st-' + it.status + '" data-id="' + it.id + '" data-occ="' + it.occ + '" style="--c:' + colorOf(it) + '">' +
                    '<input type="checkbox" data-done="1" ' + (it.status === 'completed' ? 'checked' : '') + (it.can_update ? '' : ' disabled') + ' title="Đánh dấu hoàn thành">' +
                    '<div class="t"><b>' + icons(it) + esc(it.title) + '</b><small>' + (timeTxt(it) ? timeTxt(it) + ' · ' : it.start !== it.end ? vnShort(it.start) + ' → ' + vnShort(it.end) + ' · ' : '') + esc(it.assignee) + (it.location ? ' · ' + esc(it.location) : '') + '</small></div>' +
                    '<span class="badge" style="background:' + PRI[it.priority] + '">' + PRI_L[it.priority] + '</span>' + (it.progress ? '<span class="small text-muted">' + it.progress + '%</span>' : '') + '</div>';
            });
            h += '</div></div>';
        }
        return any ? h : '<div class="text-center text-muted py-5"><i class="bi bi-calendar-check fs-1 d-block mb-2"></i>Không có công việc nào trong 60 ngày tới theo bộ lọc hiện tại.</div>';
    }

    function renderBoard() {
        var cols = [['todo', 'Chưa làm', '#64748b'], ['in_progress', 'Đang làm', '#f59e0b'], ['completed', 'Hoàn thành', '#16a34a'], ['cancelled', 'Đã hủy', '#94a3b8']];
        var seen = {}, h = '<div class="kb">';
        cols.forEach(function (c) {
            var list = S.items.filter(function (it) { return it.status === c[0]; });
            h += '<div class="kb-col" data-status="' + c[0] + '"><h6><span style="color:' + c[2] + '">● ' + c[1] + '</span><span class="badge bg-secondary">' + list.length + '</span></h6>';
            list.forEach(function (it) {
                h += '<div class="kb-card' + (it.overdue ? ' overdue' : '') + '" draggable="' + (it.can_update ? 'true' : 'false') + '" data-id="' + it.id + '" data-occ="' + it.occ + '" style="--c:' + colorOf(it) + '"><b>' + icons(it) + esc(it.title) + '</b><div class="meta"><span><i class="bi bi-person"></i> ' + esc(it.assignee) + '</span><span><i class="bi bi-calendar-event"></i> ' + vnShort(it.end) + (it.st && !it.all_day ? ' ' + it.st : '') + '</span></div>' +
                    '<div class="meta"><span style="color:' + PRI[it.priority] + '">' + PRI_L[it.priority] + '</span>' + (it.chk[1] ? '<span>' + it.chk[0] + '/' + it.chk[1] + ' việc con</span>' : '') + (it.cmt ? '<span><i class="bi bi-chat"></i> ' + it.cmt + '</span>' : '') + '</div>' +
                    (it.progress ? '<div class="pbar"><i style="width:' + it.progress + '%"></i></div>' : '') + '</div>';
            });
            h += '</div>';
        });
        return h + '</div>';
    }

    function renderMini() {
        var m = S.mini, y = +m.slice(0, 4), mo = +m.slice(5, 7), first = m + '-01', ds = monday(first), h = '<div class="mini-h"><button data-mm="-1" aria-label="Tháng trước"><i class="bi bi-chevron-left"></i></button><span>Tháng ' + mo + ' / ' + y + '</span><button data-mm="1" aria-label="Tháng sau"><i class="bi bi-chevron-right"></i></button></div><div class="mini-g">';
        ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].forEach(function (x) { h += '<div class="w">' + x + '</div>'; });
        for (var i = 0; i < 42; i++, ds = addD(ds, 1)) {
            var cls = 'd' + (ds.slice(0, 7) !== m ? ' o' : '') + (ds === S.today ? ' t' : '') + (ds === S.date ? ' s' : '') + (dow(ds) === 7 || isHoliday(ds) ? ' h' : '');
            h += '<div class="' + cls + '" data-go="' + ds + '">' + +ds.slice(8) + '</div>';
        }
        $('#miniCal').innerHTML = h + '</div>';
    }
    function renderStats() {
        var c = S.counts || {}, td = S.items.filter(function (it) { return it.start <= S.today && it.end >= S.today && (it.status === 'todo' || it.status === 'in_progress'); }).length;
        $('#statBox').innerHTML = '<div class="cal-h"><i class="bi bi-bar-chart"></i> Trong khoảng đang xem</div><div class="stat-row">' +
            '<div class="stat-pill" data-stat="todo"><b>' + (c.todo || 0) + '</b><small>Chưa làm</small></div><div class="stat-pill pg" data-stat="in_progress"><b>' + (c.in_progress || 0) + '</b><small>Đang làm</small></div>' +
            '<div class="stat-pill dn" data-stat="completed"><b>' + (c.completed || 0) + '</b><small>Hoàn thành</small></div><div class="stat-pill od" data-stat="overdue"><b>' + (c.overdue || 0) + '</b><small>Quá hạn</small></div>' +
            '<div class="stat-pill td" style="flex-basis:100%"><b>' + td + '</b><small>Việc đang mở hôm nay</small></div></div>';
    }
    function renderLoad() {
        var box = $('#loadBox');
        if (S.f.scope !== 'dept' && S.f.scope !== 'all') { box.classList.add('d-none'); return; }
        var by = {};
        S.items.forEach(function (it) { var o = by[it.assignee] = by[it.assignee] || { t: 0, d: 0, o: 0, od: 0 }; o.t++; if (it.status === 'completed') o.d++; else if (it.status !== 'cancelled') o.o++; if (it.overdue) o.od++; });
        var names = Object.keys(by).sort(function (a, b) { return by[b].o - by[a].o; }).slice(0, 12), max = 1;
        names.forEach(function (n) { max = Math.max(max, by[n].t); });
        box.classList.remove('d-none');
        box.innerHTML = '<div class="cal-h"><i class="bi bi-people"></i> Khối lượng theo nhân sự</div>' + (names.length ? names.map(function (n) {
            var o = by[n];
            return '<div class="ld-row"><div class="d-flex justify-content-between"><span>' + esc(n) + '</span><span class="text-muted">' + o.o + ' mở' + (o.od ? ' · <b class="text-danger">' + o.od + ' quá hạn</b>' : '') + '</span></div><div class="ld-bar" style="width:' + (o.t / max * 100) + '%"><i style="width:' + (o.d / o.t * 100) + '%;background:#16a34a"></i><i style="flex:1;background:' + (o.od ? '#ef4444' : '#0f6cbd') + '"></i></div></div>';
        }).join('') : '<div class="small text-muted">Chưa có dữ liệu.</div>');
    }

    /* ---------------- Điều hướng ---------------- */
    function go(view, date) { if (view) S.view = view; if (date) { S.date = date; S.mini = date.slice(0, 7); } persist(); load(); }
    function step(dir) {
        var d = S.date;
        if (S.view === 'month' || S.view === 'board') { var o = pd(d.slice(0, 8) + '01'); o.setMonth(o.getMonth() + dir); d = fd(o); }
        else if (S.view === 'week') d = addD(d, 7 * dir); else if (S.view === 'day') d = addD(d, dir); else d = addD(d, 30 * dir);
        go(null, d);
    }

    /* ---------------- Bộ lọc ---------------- */
    function syncFilterUi() {
        $('#fScope').value = S.f.scope;
        var multi = S.f.scope === 'dept' || S.f.scope === 'all' || S.f.scope === 'created';
        $('#fAssWrap').classList.toggle('d-none', !multi);
        var dw = $('#fDeptWrap'); if (dw) dw.classList.toggle('d-none', !(S.f.scope === 'dept' || S.f.scope === 'all'));
        $$('#fStatus input').forEach(function (i) { i.checked = S.f.status.indexOf(i.value) >= 0; });
        $$('#fPrio input').forEach(function (i) { i.checked = S.f.priority.indexOf(i.value) >= 0; });
        $('#fQ').value = S.f.q; $('#fOver').checked = !!S.f.overdue;
        if (S.meta) { $('#fAssignee').value = S.f.assignee || ''; $('#fCat').value = S.f.category || ''; var fd2 = $('#fDept'); if (fd2) fd2.value = S.f.department || ''; }
    }
    function readFilterUi() {
        S.f.scope = $('#fScope').value; S.f.assignee = $('#fAssignee').value; var d = $('#fDept'); S.f.department = d ? d.value : '';
        S.f.status = $$('#fStatus input:checked').map(function (i) { return i.value; });
        S.f.priority = $$('#fPrio input:checked').map(function (i) { return i.value; });
        S.f.category = $('#fCat').value; S.f.overdue = $('#fOver').checked; S.f.q = $('#fQ').value.trim();
        if (S.f.scope === 'mine') { S.f.assignee = ''; S.f.department = ''; }
        syncFilterUi(); persist(); load();
    }
    function loadMeta() {
        return get({ action: 'meta' }).then(function (m) {
            S.meta = m;
            var opts = m.users.map(function (u) { return '<option value="' + u.id + '">' + esc(u.full_name) + ' (' + esc(u.department) + ')</option>'; }).join('');
            $('#fAssignee').innerHTML = '<option value="">Tất cả</option>' + opts;
            $('#tfAssignee').innerHTML = opts;
            $('#tfMemSel').innerHTML = '<option value="">+ Thêm người tham gia…</option>' + opts;
            var fdp = $('#fDept'); if (fdp) fdp.innerHTML = '<option value="">Tất cả</option>' + m.departments.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
            $('#fCat').innerHTML = '<option value="">Tất cả</option>' + m.categories.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
            $('#catList').innerHTML = m.categories.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
            syncFilterUi();
        });
    }

    /* ---------------- Modal ---------------- */
    var M = {};
    function modal(id) { return M[id] || (M[id] = new bootstrap.Modal(document.getElementById(id))); }
    var tf = { members: [], chk: [], color: '', recDays: [] };

    function renderMembers() {
        $('#tfMemList').innerHTML = tf.members.map(function (id) {
            var u = S.meta.users.filter(function (x) { return +x.id === +id; })[0];
            return '<span>' + esc(u ? u.full_name : '#' + id) + '<button type="button" data-rm="' + id + '" aria-label="Bỏ">×</button></span>';
        }).join('');
    }
    function renderChk() {
        $('#tfChk').innerHTML = tf.chk.map(function (c, i) {
            return '<div class="chk-row"><input type="checkbox" data-ci="' + i + '" ' + (c.done ? 'checked' : '') + '><input type="text" class="form-control form-control-sm" data-cl="' + i + '" value="' + esc(c.label) + '" maxlength="255"><button type="button" class="btn btn-sm btn-outline-danger" data-cd="' + i + '" aria-label="Xóa mục"><i class="bi bi-x"></i></button></div>';
        }).join('');
    }
    function renderColors() {
        $('#tfColors').innerHTML = COLORS.map(function (c) { return '<button type="button" data-col="' + c + '" class="' + (tf.color === c ? 'on' : '') + '" style="background:' + (c || 'conic-gradient(#dc2626,#f59e0b,#16a34a,#0f6cbd,#7c3aed,#dc2626)') + '" title="' + (c || 'Theo mức ưu tiên') + '"></button>'; }).join('');
    }
    function renderRecDays() {
        $('#tfRecDays').innerHTML = [1, 2, 3, 4, 5, 6, 7].map(function (n) { return '<button type="button" class="btn btn-outline-primary' + (tf.recDays.indexOf(n) >= 0 ? ' active' : '') + '" data-rd="' + n + '">' + (n === 7 ? 'CN' : 'T' + (n + 1)) + '</button>'; }).join('');
    }
    function toggleFormParts() {
        var allDay = $('#tfAllDay').checked; $$('.tf-time').forEach(function (e) { e.classList.toggle('d-none', allDay); });
        var rec = $('#tfRec').value; $$('.tf-rec').forEach(function (e) { e.classList.toggle('d-none', rec === 'none'); }); $$('.tf-recw').forEach(function (e) { e.classList.toggle('d-none', rec !== 'weekly'); });
        var d = $('#tfDue').value, i = S.days[d]; $('#tfLunar').textContent = i && i.lt ? 'Âm lịch: ' + i.lt : '';
    }
    function fillForm(t, extra) {
        t = t || {};
        $('#tfId').value = t.id || '';
        $('#tfTitle').textContent = t.id ? 'Sửa công việc #' + t.id : 'Thêm công việc';
        $('#tfName').value = t.title || ''; $('#tfKind').value = t.kind || 'task';
        $('#tfAssignee').value = t.assignee_id || C.me.id;
        tf.members = (extra && extra.members || []).map(function (m) { return +m.id; });
        $('#tfStart').value = t.start_date && t.start_date !== t.due_date ? t.start_date : '';
        $('#tfDue').value = t.due_date || S.today;
        $('#tfAllDay').checked = t.id ? !!+t.all_day : (t.all_day === undefined ? true : !!t.all_day);
        $('#tfSt').value = t.start_time ? t.start_time.slice(0, 5) : ''; $('#tfEt').value = t.end_time ? t.end_time.slice(0, 5) : '';
        $('#tfPrio').value = t.priority || 'medium'; $('#tfStatus').value = t.status || 'todo';
        $('#tfCat').value = t.category || ''; $('#tfLoc').value = t.location || '';
        $('#tfProg').value = t.progress || 0; $('#tfProgV').textContent = t.progress || 0;
        tf.color = t.color || ''; $('#tfDesc').value = t.description || '';
        tf.chk = (extra && extra.checklist || []).map(function (c) { return { label: c.label, done: !!+c.is_done }; });
        $('#tfRec').value = t.recurrence || 'none'; $('#tfRecN').value = t.recur_interval || 1; $('#tfRecUntil').value = t.recur_until || '';
        tf.recDays = (t.recur_days || '').split(',').filter(Boolean).map(Number);
        $('#tfRem').value = t.remind_minutes === null || t.remind_minutes === undefined ? '' : String(t.remind_minutes);
        $('#tfTags').value = t.tags || ''; $('#tfPriv').checked = !!+t.is_private;
        $('#tfErr').classList.add('d-none');
        $('#tfDel').classList.toggle('d-none', !t.id); $('#tfDup').classList.toggle('d-none', !t.id);
        renderMembers(); renderChk(); renderColors(); renderRecDays(); toggleFormParts();
    }
    function openNew(pre) {
        pre = pre || {};
        fillForm({ due_date: pre.date || S.today, all_day: pre.time ? 0 : 1, start_time: pre.time || '', end_time: pre.time ? tstr(mins(pre.time) + 60) : '', assignee_id: C.me.id }, {});
        modal('modTask').show();
        setTimeout(function () { $('#tfName').focus(); }, 300);
    }
    function openEdit(id, occ) {
        get({ action: 'task', id: id, occ: occ || '' }).then(function (d) {
            if (!d.can_edit) { toast('Bạn không có quyền sửa công việc này.', true); return; }
            fillForm(d.task, d); modal('modView').hide(); modal('modTask').show();
        }).catch(function (e) { toast(e.message, true); });
    }
    function collectForm() {
        var rec = $('#tfRec').value, allDay = $('#tfAllDay').checked;
        return {
            id: +$('#tfId').value || 0, title: $('#tfName').value.trim(), kind: $('#tfKind').value, assignee_id: +$('#tfAssignee').value, members: tf.members,
            start_date: $('#tfStart').value, due_date: $('#tfDue').value, all_day: allDay ? 1 : 0, start_time: allDay ? '' : $('#tfSt').value, end_time: allDay ? '' : $('#tfEt').value,
            priority: $('#tfPrio').value, status: $('#tfStatus').value, category: $('#tfCat').value.trim(), location: $('#tfLoc').value.trim(), progress: +$('#tfProg').value,
            color: tf.color, description: $('#tfDesc').value, checklist: tf.chk.filter(function (c) { return c.label.trim() !== ''; }), recurrence: rec, recur_interval: +$('#tfRecN').value || 1,
            recur_days: tf.recDays, recur_until: $('#tfRecUntil').value, remind_minutes: $('#tfRem').value, tags: $('#tfTags').value.trim(), is_private: $('#tfPriv').checked ? 1 : 0
        };
    }

    function statusButtons(d, occ) {
        var cur = d.occ_state ? (d.occ_state === 'completed' ? 'completed' : 'cancelled') : (d.task.recurrence !== 'none' ? 'todo' : d.task.status);
        return ['todo', 'in_progress', 'completed', 'cancelled'].filter(function (s) { return !(d.task.recurrence !== 'none' && s === 'in_progress'); }).map(function (s) {
            return '<button type="button" class="btn btn-sm btn-outline-secondary' + (cur === s ? ' on' : '') + '" data-setst="' + s + '" ' + (d.can_update ? '' : 'disabled') + '>' + ST_L[s] + '</button>';
        }).join(' ');
    }
    function recText(t) {
        if (t.recurrence === 'none') return '';
        var s = 'Mỗi ' + (t.recur_interval > 1 ? t.recur_interval + ' ' : '') + REC_L[t.recurrence];
        if (t.recurrence === 'weekly' && t.recur_days) s += ' (' + t.recur_days.split(',').map(function (n) { return n === '7' ? 'CN' : 'T' + (+n + 1); }).join(', ') + ')';
        return s + (t.recur_until ? ' đến hết ' + vn(t.recur_until) : '');
    }
    var cur = { id: 0, occ: '' };
    function renderView(d) {
        var t = d.task, occ = cur.occ || t.due_date, col = t.color || PRI[t.priority];
        var rem = t.remind_minutes === null || t.remind_minutes === '' ? '' : (+t.remind_minutes === 0 ? 'Đúng giờ bắt đầu' : +t.remind_minutes >= 1440 ? 'Trước ' + (t.remind_minutes / 1440) + ' ngày' : +t.remind_minutes >= 60 ? 'Trước ' + (t.remind_minutes / 60) + ' giờ' : 'Trước ' + t.remind_minutes + ' phút');
        var h = '<div class="vw-head" style="--c:' + col + '"><div><h5>' + esc(t.title) + '</h5><span class="badge" style="background:' + PRI[t.priority] + '">' + PRI_L[t.priority] + '</span> <span class="badge bg-secondary">' + esc(C.kinds[t.kind] || t.kind) + '</span>' +
            (t.category ? ' <span class="badge bg-light text-dark border">' + esc(t.category) + '</span>' : '') + (+t.is_private ? ' <span class="badge bg-dark"><i class="bi bi-lock-fill"></i> Riêng tư</span>' : '') + '</div><button type="button" class="btn-close no-print" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="vw-body">';
        h += '<div class="vw-st mb-3 no-print">' + statusButtons(d, occ) + '</div><dl class="vw-grid">' +
            '<dt>Người thực hiện</dt><dd>' + esc(t.assignee_name) + (t.department ? ' <span class="text-muted">(' + esc(t.department) + ')</span>' : '') + '</dd>' +
            (d.members.length ? '<dt>Cùng tham gia</dt><dd>' + d.members.map(function (m) { return esc(m.full_name); }).join(', ') + '</dd>' : '') +
            '<dt>Người giao</dt><dd>' + esc(t.creator_name) + '</dd>' +
            '<dt>Thời gian</dt><dd>' + (t.start_date && t.start_date !== t.due_date ? vn(t.start_date) + ' → ' : '') + vn(t.due_date) + (+t.all_day ? ' (cả ngày)' : ' · ' + (t.start_time || '').slice(0, 5) + (t.end_time ? '–' + t.end_time.slice(0, 5) : '')) + ' <span class="text-muted">· Âm lịch ' + esc(d.lunar_due) + '</span></dd>' +
            (cur.occ && t.recurrence !== 'none' ? '<dt>Lần đang xem</dt><dd>' + vn(cur.occ) + '</dd>' : '') +
            (recText(t) ? '<dt>Lặp lại</dt><dd>' + esc(recText(t)) + '</dd>' : '') + (t.location ? '<dt>Địa điểm</dt><dd>' + esc(t.location) + '</dd>' : '') +
            (rem ? '<dt>Nhắc việc</dt><dd>' + rem + '</dd>' : '') + (t.tags ? '<dt>Thẻ</dt><dd>' + esc(t.tags) + '</dd>' : '') + '</dl>';
        if (t.description) h += '<div class="mb-3" style="white-space:pre-wrap">' + esc(t.description) + '</div>';
        if (t.recurrence === 'none') h += '<div class="mb-3"><label class="small fw-semibold">Tiến độ: <span id="vwPv">' + t.progress + '</span>%</label><input type="range" class="form-range no-print" id="vwProg" min="0" max="100" step="5" value="' + t.progress + '" ' + (d.can_update ? '' : 'disabled') + '><div class="pbar d-none d-print-block"><i style="width:' + t.progress + '%"></i></div></div>';
        h += '<div class="mb-3"><div class="fw-semibold small mb-1"><i class="bi bi-check2-square"></i> Việc con (' + d.checklist.filter(function (c) { return +c.is_done; }).length + '/' + d.checklist.length + ')</div>' +
            d.checklist.map(function (c) { return '<div class="chk-row"><input type="checkbox" data-vc="' + c.id + '" ' + (+c.is_done ? 'checked' : '') + (d.can_update ? '' : ' disabled') + '><span style="flex:1;' + (+c.is_done ? 'text-decoration:line-through;color:#94a3b8' : '') + '">' + esc(c.label) + '</span>' + (d.can_update ? '<button class="btn btn-sm btn-link text-danger no-print" data-vcd="' + c.id + '"><i class="bi bi-x"></i></button>' : '') + '</div>'; }).join('') +
            (d.can_update ? '<div class="input-group input-group-sm mt-1 no-print"><input class="form-control" id="vcNew" placeholder="Thêm việc con…" maxlength="255"><button class="btn btn-outline-secondary" id="vcAdd">Thêm</button></div>' : '') + '</div>';
        h += '<div><div class="fw-semibold small mb-2"><i class="bi bi-chat-dots"></i> Trao đổi & lịch sử</div>' + (d.can_update ? '<div class="input-group input-group-sm mb-3 no-print"><input class="form-control" id="cmNew" placeholder="Viết bình luận…" maxlength="4000"><button class="btn btn-primary" id="cmAdd">Gửi</button></div>' : '') +
            d.comments.map(function (c) {
                var nm = c.full_name || 'Hệ thống', when = (c.created_at || '').slice(8, 10) + '/' + (c.created_at || '').slice(5, 7) + ' ' + (c.created_at || '').slice(11, 16);
                return c.kind === 'system' ? '<div class="cm sys"><div class="bd"><small>' + when + '</small> · ' + esc(nm) + ': ' + esc(c.body) + '</div></div>'
                    : '<div class="cm"><div class="av">' + esc(nm.split(' ').slice(-2).map(function (x) { return x.charAt(0); }).join('').toUpperCase()) + '</div><div class="bd"><b>' + esc(nm) + '</b> <small>' + when + '</small>' + ((+c.user_id === C.me.id || d.can_edit) ? ' <a href="#" data-cmdel="' + c.id + '" class="small text-danger no-print">xóa</a>' : '') + '<div style="white-space:pre-wrap">' + esc(c.body) + '</div></div></div>';
            }).join('') + '</div></div>';
        h += '<div class="modal-footer no-print"><button class="btn btn-outline-secondary btn-sm me-auto" id="vwPrint"><i class="bi bi-printer"></i> In</button>' +
            (d.can_edit ? '<button class="btn btn-outline-secondary btn-sm" id="vwDup"><i class="bi bi-files"></i> Nhân bản</button><button class="btn btn-outline-danger btn-sm" id="vwDel"><i class="bi bi-trash"></i> Xóa</button><button class="btn btn-primary btn-sm" id="vwEdit"><i class="bi bi-pencil"></i> Sửa</button>' : '') +
            '<button class="btn btn-light btn-sm" data-bs-dismiss="modal">Đóng</button></div>';
        $('#viewBody').innerHTML = h;
        $('#viewBody').setAttribute('data-ttd-print', 'Chi tiết: ' + t.title);
        $('#viewBody').dataset.d = '1';
        S._detail = d;
    }
    function openView(id, occ) {
        cur = { id: id, occ: occ || '' };
        return get({ action: 'task', id: id, occ: occ || '' }).then(function (d) { renderView(d); modal('modView').show(); }).catch(function (e) { toast(e.message, true); });
    }
    function reloadView() { return get({ action: 'task', id: cur.id, occ: cur.occ }).then(renderView).catch(function (e) { toast(e.message, true); }); }
    function refreshAll() { return load(); }

    function openDay(ds) {
        var its = itemsOn(ds), sp = dayInfo(ds).sp || [];
        var h = '<div class="modal-header"><h5 class="modal-title">' + WD_FULL[pd(ds).getDay()] + ', ' + vn(ds) + '<small class="d-block text-muted fs-6">Âm lịch ' + esc(dayInfo(ds).lt || '') + '</small></h5><button class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body">';
        sp.forEach(function (x) { h += '<div class="m-sp ' + esc(x.type) + '" style="white-space:normal;font-size:12.5px">' + (x.type === 'holiday' ? '🎌 ' : x.type === 'workday' ? '💼 ' : '★ ') + esc(x.t) + '</div>'; });
        h += its.length ? its.map(chip).join('') : '<div class="text-muted small mt-2">Không có công việc.</div>';
        h += '</div><div class="modal-footer"><button class="btn btn-primary btn-sm" data-addday="' + ds + '"><i class="bi bi-plus-lg"></i> Thêm việc ngày này</button></div>';
        $('#dayBody').innerHTML = h; modal('modDay').show();
    }

    /* ---------------- Ngày nghỉ & sự kiện ---------------- */
    var SP_L = { holiday: 'Nghỉ', workday: 'Làm bù', company: 'Sự kiện công ty', note: 'Ghi chú' };
    function loadSpecial() {
        var y = +$('#spYear').value || new Date().getFullYear();
        return get({ action: 'special', year: y }).then(function (d) {
            $('#spRows').innerHTML = d.rows.length ? d.rows.map(function (r) {
                return '<tr><td>' + vn(r.day_date) + '</td><td>' + esc(r.title) + '</td><td>' + (SP_L[r.day_type] || r.day_type) + '</td><td>' + (+r.repeat_yearly ? 'Hằng năm' : '') + '</td><td class="text-end"><button class="btn btn-sm btn-outline-danger" data-spdel="' + r.id + '"><i class="bi bi-trash"></i></button></td></tr>';
            }).join('') : '<tr><td colspan="5" class="text-muted text-center">Chưa có.</td></tr>';
            $('#spForm').style.display = d.can_manage ? '' : 'none';
        }).catch(function (e) { toast(e.message, true); });
    }

    /* ---------------- Kéo thả ---------------- */
    var drag = null;
    function moveTo(id, occ, to, extra) {
        var it = S.items.filter(function (x) { return x.id === id && x.occ === occ; })[0];
        if (it && it.recurring && !confirm('Đây là việc lặp lại: thao tác sẽ dời cả chuỗi lặp. Tiếp tục?')) return;
        var body = { id: id, occ: occ, to: to };
        if (extra) for (var k in extra) body[k] = extra[k];
        post('move', body).then(function () { toast('Đã dời lịch.'); refreshAll(); }).catch(function (e) { toast(e.message, true); });
    }
    function setStatus(id, occ, st) {
        return post('status', { id: id, occ: occ, status: st }).then(function () { toast('Đã cập nhật trạng thái.'); });
    }

    document.addEventListener('dragstart', function (e) {
        var el = e.target.closest && e.target.closest('.cal-chip,.tg-ev,.kb-card');
        if (!el || !$('#calMain').contains(el) || el.getAttribute('draggable') !== 'true') return;
        drag = { id: +el.dataset.id, occ: el.dataset.occ, el: el, kind: el.classList.contains('kb-card') ? 'kb' : 'cal' };
        el.classList.add('dragging');
        try { e.dataTransfer.setData('text/plain', 'task'); e.dataTransfer.effectAllowed = 'move'; } catch (x) {}
    });
    document.addEventListener('dragend', function () { if (drag) drag.el.classList.remove('dragging'); drag = null; $$('.drop').forEach(function (x) { x.classList.remove('drop'); }); });
    document.addEventListener('dragover', function (e) {
        if (!drag) return;
        var t = drag.kind === 'kb' ? e.target.closest('.kb-col') : e.target.closest('.m-cell,.tg-col,.ac');
        if (!t) return;
        e.preventDefault(); $$('.drop').forEach(function (x) { if (x !== t) x.classList.remove('drop'); }); t.classList.add('drop');
    });
    document.addEventListener('drop', function (e) {
        if (!drag) return;
        var d = drag; drag = null;
        $$('.drop').forEach(function (x) { x.classList.remove('drop'); });
        if (d.kind === 'kb') {
            var col = e.target.closest('.kb-col'); if (!col) return; e.preventDefault();
            setStatus(d.id, d.occ, col.dataset.status).then(refreshAll).catch(function (er) { toast(er.message, true); });
            return;
        }
        var cell = e.target.closest('.m-cell,.tg-col,.ac'); if (!cell) return; e.preventDefault();
        if (cell.classList.contains('tg-col')) {
            var r = cell.getBoundingClientRect(), m = Math.round((e.clientY - r.top) / HH * 2) * 30;
            moveTo(d.id, d.occ, cell.dataset.date, { st: tstr(Math.min(m, 23 * 60 + 30)) });
        } else if (cell.classList.contains('ac')) moveTo(d.id, d.occ, cell.dataset.date, { all_day: 1 });
        else moveTo(d.id, d.occ, cell.dataset.date);
    });

    /* ---------------- Sự kiện giao diện ---------------- */
    $('#cToday').onclick = function () { go(null, S.today); };
    $('#cPrev').onclick = function () { step(-1); };
    $('#cNext').onclick = function () { step(1); };
    $('#cJump').onchange = function () { if (this.value) go(null, this.value); };
    $('#cViews').onclick = function (e) { var b = e.target.closest('button[data-view]'); if (b) go(b.dataset.view); };
    $('#cNew').onclick = function () { openNew({ date: S.view === 'day' ? S.date : S.today }); };
    $('#cFilterBtn').onclick = function () { $('#calSide').classList.toggle('open'); };
    $('#cExcel').onclick = function () { var r = calcRange(); location.href = C.api + '?' + new URLSearchParams(filterParams({ action: 'export', from: r[0], to: r[1] })).toString(); };
    $('#cPrint').onclick = function () {
        if (!window.TTDExport) { window.print(); return; }
        var t = titleOf();
        TTDExport.printElement($('#calMain'), { title: 'Lịch công việc — ' + t[0], orientation: 'landscape', sign: false, css: [C.api.replace(/api\/tasks\.php.*$/, 'assets/css/ttd-calendar.css')] });
    };
    var sp = $('#cSpecial'); if (sp) sp.onclick = function () { $('#spYear').value = pd(S.date).getFullYear(); loadSpecial(); modal('modSpecial').show(); };
    $('#spYear').onchange = loadSpecial;
    $('#spForm').onsubmit = function (e) {
        e.preventDefault();
        post('special_save', { id: +$('#spId').value || 0, date: $('#spDate').value, title: $('#spTitle').value, type: $('#spType').value, yearly: $('#spYearly').checked ? 1 : 0 })
            .then(function () { $('#spTitle').value = ''; toast('Đã lưu.'); loadSpecial(); refreshAll(); }).catch(function (er) { toast(er.message, true); });
    };
    $('#spRows').onclick = function (e) {
        var b = e.target.closest('[data-spdel]'); if (!b || !confirm('Xóa mục này?')) return;
        post('special_delete', { id: +b.dataset.spdel }).then(function () { loadSpecial(); refreshAll(); }).catch(function (er) { toast(er.message, true); });
    };
    ['fScope', 'fAssignee', 'fCat', 'fOver'].forEach(function (id) { $('#' + id).addEventListener('change', readFilterUi); });
    var fDeptEl = $('#fDept'); if (fDeptEl) fDeptEl.addEventListener('change', readFilterUi);
    $('#fStatus').addEventListener('change', readFilterUi); $('#fPrio').addEventListener('change', readFilterUi);
    var qt; $('#fQ').addEventListener('input', function () { clearTimeout(qt); qt = setTimeout(readFilterUi, 350); });
    $('#fReset').onclick = function (e) { e.preventDefault(); S.f = { scope: 'mine', assignee: '', department: '', status: [], priority: [], category: '', q: '', overdue: false }; syncFilterUi(); persist(); load(); };
    $('#statBox').onclick = function (e) {
        var p = e.target.closest('[data-stat]'); if (!p) return; var s = p.dataset.stat;
        if (s === 'overdue') S.f.overdue = !S.f.overdue; else S.f.status = S.f.status.length === 1 && S.f.status[0] === s ? [] : [s];
        syncFilterUi(); persist(); load();
    };
    $('#miniCal').onclick = function (e) {
        var b = e.target.closest('[data-mm]');
        if (b) { var o = pd(S.mini + '-01'); o.setMonth(o.getMonth() + +b.dataset.mm); S.mini = fd(o).slice(0, 7); renderMini(); return; }
        var g = e.target.closest('[data-go]'); if (g) go(S.view === 'month' || S.view === 'board' ? null : null, g.dataset.go);
    };

    $('#calMain').addEventListener('click', function (e) {
        var done = e.target.closest('[data-done]');
        if (done) {
            var row = done.closest('.ag-row'); e.stopPropagation();
            setStatus(+row.dataset.id, row.dataset.occ, done.checked ? 'completed' : 'todo').then(refreshAll).catch(function (er) { toast(er.message, true); refreshAll(); });
            return;
        }
        var it = e.target.closest('.cal-chip,.tg-ev,.kb-card,.ag-row');
        if (it) { openView(+it.dataset.id, it.dataset.occ); return; }
        var add = e.target.closest('[data-add]'); if (add) { openNew({ date: add.dataset.add }); return; }
        var more = e.target.closest('.more-link,.m-n,.th[data-day]'); if (more) { openDay(more.dataset.day); return; }
        var col = e.target.closest('.tg-col');
        if (col) { var r = col.getBoundingClientRect(), m = Math.floor((e.clientY - r.top) / HH * 2) * 30; openNew({ date: col.dataset.date, time: tstr(m) }); return; }
        var ac = e.target.closest('.ac'); if (ac) { openNew({ date: ac.dataset.date }); return; }
        var cell = e.target.closest('.m-cell'); if (cell) openNew({ date: cell.dataset.date });
    });
    $('#dayBody').addEventListener('click', function (e) {
        var a = e.target.closest('[data-addday]'); if (a) { modal('modDay').hide(); openNew({ date: a.dataset.addday }); return; }
        var it = e.target.closest('.cal-chip'); if (it) { modal('modDay').hide(); openView(+it.dataset.id, it.dataset.occ); }
    });

    /* form */
    $('#tfAllDay').onchange = toggleFormParts; $('#tfRec').onchange = toggleFormParts; $('#tfDue').onchange = toggleFormParts;
    $('#tfProg').oninput = function () { $('#tfProgV').textContent = this.value; };
    $('#tfMemSel').onchange = function () { var v = +this.value; if (v && tf.members.indexOf(v) < 0 && v !== +$('#tfAssignee').value) { tf.members.push(v); renderMembers(); } this.value = ''; };
    $('#tfMemList').onclick = function (e) { var b = e.target.closest('[data-rm]'); if (b) { tf.members = tf.members.filter(function (x) { return x !== +b.dataset.rm; }); renderMembers(); } };
    $('#tfColors').onclick = function (e) { var b = e.target.closest('[data-col]'); if (b) { tf.color = b.dataset.col; renderColors(); } };
    $('#tfRecDays').onclick = function (e) { var b = e.target.closest('[data-rd]'); if (!b) return; var n = +b.dataset.rd, i = tf.recDays.indexOf(n); if (i >= 0) tf.recDays.splice(i, 1); else tf.recDays.push(n); renderRecDays(); };
    $('#tfChkAdd').onclick = function () { tf.chk.push({ label: '', done: false }); renderChk(); var l = $$('#tfChk [data-cl]'); if (l.length) l[l.length - 1].focus(); };
    $('#tfChk').addEventListener('input', function (e) { var i = e.target.dataset.cl; if (i !== undefined) tf.chk[+i].label = e.target.value; });
    $('#tfChk').addEventListener('change', function (e) { var i = e.target.dataset.ci; if (i !== undefined) tf.chk[+i].done = e.target.checked; });
    $('#tfChk').addEventListener('click', function (e) { var b = e.target.closest('[data-cd]'); if (b) { tf.chk.splice(+b.dataset.cd, 1); renderChk(); } });
    $('#tfChk').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.dataset.cl !== undefined) { e.preventDefault(); $('#tfChkAdd').click(); } });
    $('#taskForm').onsubmit = function (e) {
        e.preventDefault();
        var btn = $('#tfSave'); btn.disabled = true;
        post('save', collectForm()).then(function (d) {
            modal('modTask').hide(); toast('Đã lưu công việc.'); refreshAll();
            if (cur.id && modalOpen('modView')) reloadView();
        }).catch(function (er) { var b = $('#tfErr'); b.textContent = er.message; b.classList.remove('d-none'); }).then(function () { btn.disabled = false; });
    };
    function modalOpen(id) { return document.getElementById(id).classList.contains('show'); }
    $('#tfDel').onclick = function () { var id = +$('#tfId').value; if (id && confirm('Xóa công việc này (kể cả lịch sử trao đổi)?')) post('delete', { id: id }).then(function () { modal('modTask').hide(); toast('Đã xóa.'); refreshAll(); }).catch(function (er) { toast(er.message, true); }); };
    $('#tfDup').onclick = function () { var id = +$('#tfId').value; post('duplicate', { id: id }).then(function (d) { modal('modTask').hide(); toast('Đã nhân bản.'); refreshAll().then(function () { openEdit(d.id); }); }).catch(function (er) { toast(er.message, true); }); };

    /* chi tiết */
    $('#viewBody').addEventListener('click', function (e) {
        var t = e.target, b;
        if ((b = t.closest('[data-setst]'))) { setStatus(cur.id, cur.occ, b.dataset.setst).then(function () { reloadView(); refreshAll(); }).catch(function (er) { toast(er.message, true); }); return; }
        if (t.closest('#vwEdit')) { openEdit(cur.id, cur.occ); return; }
        if (t.closest('#vwDel')) { if (confirm('Xóa công việc này?')) post('delete', { id: cur.id }).then(function () { modal('modView').hide(); toast('Đã xóa.'); refreshAll(); }).catch(function (er) { toast(er.message, true); }); return; }
        if (t.closest('#vwDup')) { post('duplicate', { id: cur.id }).then(function (d) { toast('Đã nhân bản.'); refreshAll(); openView(d.id); }).catch(function (er) { toast(er.message, true); }); return; }
        if (t.closest('#vwPrint')) { if (window.TTDExport) { var clone = $('#viewBody'); TTDExport.printElement(clone, { title: 'Chi tiết công việc: ' + S._detail.task.title, orientation: 'portrait' }); } else window.print(); return; }
        if (t.closest('#vcAdd')) { var v = $('#vcNew').value.trim(); if (v) post('checklist_add', { id: cur.id, label: v }).then(function () { reloadView(); refreshAll(); }).catch(function (er) { toast(er.message, true); }); return; }
        if ((b = t.closest('[data-vcd]'))) { post('checklist_delete', { cid: +b.dataset.vcd }).then(function () { reloadView(); refreshAll(); }).catch(function (er) { toast(er.message, true); }); return; }
        if (t.closest('#cmAdd')) { var c = $('#cmNew').value.trim(); if (c) post('comment_add', { id: cur.id, body: c }).then(function () { reloadView(); }).catch(function (er) { toast(er.message, true); }); return; }
        if ((b = t.closest('[data-cmdel]'))) { e.preventDefault(); if (confirm('Xóa bình luận?')) post('comment_delete', { cid: +b.dataset.cmdel }).then(reloadView).catch(function (er) { toast(er.message, true); }); }
    });
    $('#viewBody').addEventListener('change', function (e) {
        var t = e.target;
        if (t.dataset.vc) post('checklist_toggle', { cid: +t.dataset.vc, done: t.checked ? 1 : 0 }).then(function () { reloadView(); refreshAll(); }).catch(function (er) { toast(er.message, true); });
        if (t.id === 'vwProg') post('progress', { id: cur.id, progress: +t.value }).then(function () { reloadView(); refreshAll(); }).catch(function (er) { toast(er.message, true); });
    });
    $('#viewBody').addEventListener('input', function (e) { if (e.target.id === 'vwProg') $('#vwPv').textContent = e.target.value; });
    $('#viewBody').addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        if (e.target.id === 'vcNew') $('#vcAdd').click(); if (e.target.id === 'cmNew') $('#cmAdd').click();
    });

    /* Esc đóng hộp thoại (focus có thể đã mất sau khi dựng lại nội dung) */
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        var open = document.querySelector('.modal.show');
        if (open && !open.contains(document.activeElement)) { var inst = bootstrap.Modal.getInstance(open); if (inst) inst.hide(); }
    });

    /* phím tắt */
    document.addEventListener('keydown', function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea|select/i.test((e.target.tagName || '')) || document.querySelector('.modal.show')) return;
        var k = e.key.toLowerCase(), map = { m: 'month', w: 'week', d: 'day', a: 'agenda', b: 'board' };
        if (map[k]) go(map[k]); else if (k === 't') go(null, S.today); else if (k === 'n') { e.preventDefault(); openNew({ date: S.today }); } else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
    });

    /* khởi động */
    syncFilterUi();
    loadMeta().then(load).then(function () { if (C.init.task) openView(C.init.task); });
})();
