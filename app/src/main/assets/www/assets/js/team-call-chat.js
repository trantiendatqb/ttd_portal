/**
 * Phía trang Team chat: hỏi máy chủ xem nhóm nào đang có cuộc gọi, hiện banner "cuộc gọi đến" (kèm chuông tự tạo),
 * thanh "đang gọi" dưới tiêu đề khung chat và mở cửa sổ gọi (cuocgoi.php). Dùng cùng API báo hiệu với cửa sổ gọi.
 */
(function () {
    'use strict';
    var G = {}; // cấu hình: api, callUrl, me, activeId
    var calls = [], seen = {}, dismissed = {}, timer = null, ringCtx = null, ringTimer = null, titleTimer = null, baseTitle = document.title;
    try { dismissed = JSON.parse(sessionStorage.getItem('ttdcall:dismissed') || '{}') || {}; } catch (e) { dismissed = {}; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function saveDismissed() { try { sessionStorage.setItem('ttdcall:dismissed', JSON.stringify(dismissed)); } catch (e) {} }

    /* ---- mở cửa sổ gọi (cùng một cửa sổ có tên, nên không thể mở hai cuộc gọi song song trong một trình duyệt) ---- */
    function openCall(o) {
        var url = G.callUrl + (o.call_id ? '?macuocgoi=' + encodeURIComponent(o.call_id) : '?manhom=' + encodeURIComponent(o.team_id) + '&kieu=' + (o.type === 'audio' ? 'audio' : 'video'));
        var w = 1000, h = 680, l = Math.max(0, (screen.width - w) / 2), t = Math.max(0, (screen.height - h) / 2);
        var win = null;
        try { win = window.open(url, 'ttdcall', 'popup=yes,width=' + w + ',height=' + h + ',left=' + l + ',top=' + t); } catch (e) {}
        if (!win) { location.href = url; return; } // bị chặn cửa sổ bật lên: mở ngay trong tab này
        try { win.focus(); } catch (e) {}
    }

    /* ---- chuông ---- */
    function ringOnce() {
        if (!ringCtx) return;
        var t = ringCtx.currentTime + 0.02;
        [0, 0.55].forEach(function (d) {
            [523, 659].forEach(function (f) {
                var o = ringCtx.createOscillator(), g = ringCtx.createGain();
                o.type = 'sine'; o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.10, t + d + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.42);
                o.connect(g); g.connect(ringCtx.destination); o.start(t + d); o.stop(t + d + 0.45);
            });
        });
    }
    function ringStart() {
        if (ringTimer) return;
        try { ringCtx = ringCtx || new (window.AudioContext || window.webkitAudioContext)(); if (ringCtx.state === 'suspended') ringCtx.resume(); } catch (e) { return; }
        ringOnce(); ringTimer = setInterval(ringOnce, 3200);
        if (!titleTimer) { var on = false; titleTimer = setInterval(function () { on = !on; document.title = on ? '📞 Cuộc gọi đến…' : baseTitle; }, 1000); }
    }
    function ringStop() {
        clearInterval(ringTimer); ringTimer = null; clearInterval(titleTimer); titleTimer = null; document.title = baseTitle;
    }

    /* ---- giao diện ---- */
    function names(c) { return c.people.map(function (p) { return p.name; }).join(', '); }
    function render() {
        var incoming = calls.filter(function (c) { return !c.joined && !dismissed[c.id] && c.starter_id !== G.me; });
        var box = document.getElementById('tccIn');
        if (!box) { box = document.createElement('div'); box.id = 'tccIn'; box.className = 'tcc-in'; document.body.appendChild(box); }
        box.innerHTML = incoming.map(function (c) {
            return '<div class="tcc-card" data-id="' + c.id + '"><div class="tcc-row"><div class="tcc-ic"><i class="bi ' + (c.type === 'audio' ? 'bi-telephone-fill' : 'bi-camera-video-fill') + '"></i></div>' +
                '<div class="tcc-t"><b>' + esc(c.starter) + ' đang gọi ' + (c.type === 'audio' ? 'thoại' : 'video') + '</b><small>' + esc(c.team_name) + ' · ' + c.people.length + ' người đang trong cuộc gọi</small></div></div>' +
                '<div class="tcc-btns"><button type="button" class="no" data-act="no">Từ chối</button><button type="button" class="yes" data-act="yes">Tham gia</button></div></div>';
        }).join('');
        if (incoming.some(function (c) { return !seen[c.id]; })) ringStart();
        incoming.forEach(function (c) { seen[c.id] = 1; });
        if (!incoming.length) ringStop();

        // thanh trạng thái trong khung chat của nhóm đang xem
        var bar = document.getElementById('tccBar');
        var cur = calls.filter(function (c) { return c.team_id === G.activeId; })[0];
        if (!cur) { if (bar) bar.remove(); return; }
        if (!bar) {
            bar = document.createElement('div'); bar.id = 'tccBar'; bar.className = 'tcc-bar';
            var head = document.querySelector('.zl-head');
            if (head) head.insertAdjacentElement('afterend', bar); else return;
        }
        bar.innerHTML = '<i class="bi ' + (cur.type === 'audio' ? 'bi-telephone-fill' : 'bi-camera-video-fill') + '"></i>' +
            '<span class="tx">' + (cur.joined ? 'Bạn đang trong cuộc gọi · ' : 'Cuộc gọi ' + (cur.type === 'audio' ? 'thoại' : 'video') + ' đang diễn ra · ') + esc(names(cur)) + '</span>' +
            '<button type="button" data-act="bar" data-id="' + cur.id + '">' + (cur.joined ? 'Mở lại cửa sổ' : 'Tham gia') + '</button>';
    }

    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-act]'); if (!b) return;
        var act = b.getAttribute('data-act');
        if (act === 'bar') { openCall({ call_id: b.getAttribute('data-id') }); return; }
        var card = b.closest('.tcc-card'); if (!card) return;
        var id = card.getAttribute('data-id');
        if (act === 'yes') { ringStop(); openCall({ call_id: id }); dismissed[id] = 1; saveDismissed(); render(); setTimeout(poll, 2500); }
        if (act === 'no') { dismissed[id] = 1; saveDismissed(); render(); }
    });

    function poll() {
        clearTimeout(timer);
        fetch(G.api + '?giaotiepgoi=1&thaotac=state', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (d) { if (d && d.ok) { calls = d.calls || []; render(); } })
            .catch(function () {})
            .then(function () { timer = setTimeout(poll, document.hidden ? 10000 : 4000); });
    }

    window.TTDCallChat = {
        init: function (cfg) { G = cfg; poll(); document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); }); },
        openCall: openCall
    };
})();
