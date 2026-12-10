/* TTD Portal - Trung tâm thông báo: chuông + số thông báo (thư & tin nhắn Team), số trên tab, âm thanh, thông báo trình duyệt. */
(function () {
    'use strict';
    var cfg = window.TTD_NOTIFY || {};
    if (!cfg.api) return;

    var baseTitle = document.title.replace(/^\(\d+\+?\)\s*/, '');
    var iconLink = document.querySelector('link[rel~="icon"]');
    if (!iconLink) {
        iconLink = document.createElement('link');
        iconLink.rel = 'icon';
        document.head.appendChild(iconLink);
    }
    var iconHref = cfg.favicon || iconLink.href;
    var iconImg = new Image();
    var iconReady = false;
    iconImg.onload = function () { iconReady = true; drawBadge(currentUnread); };
    iconImg.src = iconHref;

    var currentUnread = 0, lastData = null;
    var KEY_MAIL = 'ttd_notified_id', KEY_TEAM = 'ttd_notified_team_id', KEY_DM = 'ttd_notified_dm_id';
    var KEY_SOUND = 'ttd_sound', KEY_VOL = 'ttd_volume', KEY_TONE = 'ttd_tone', KEY_DESK = 'ttd_desktop';

    function store(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }
    function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function soundOn() { return load(KEY_SOUND) !== '0'; }
    function volume() { var v = parseFloat(load(KEY_VOL)); return isNaN(v) ? 0.6 : Math.min(1, Math.max(0, v)); }
    function tone() { return load(KEY_TONE) || 'chime'; }
    function desktopOn() { return load(KEY_DESK) !== '0'; }

    /* ---------- Số trên tab (tiêu đề + favicon) ---------- */
    function drawBadge(n) {
        if (!iconReady) return;
        var size = 64, c = document.createElement('canvas');
        c.width = c.height = size;
        var ctx = c.getContext('2d');
        ctx.drawImage(iconImg, 0, 0, size, size);
        if (n > 0) {
            var label = n > 99 ? '99+' : String(n);
            var r = label.length > 2 ? 22 : (label.length > 1 ? 20 : 17);
            var cx = size - r + 2, cy = size - r + 2;
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff'; ctx.fill();
            ctx.lineWidth = 3; ctx.strokeStyle = '#b3001f'; ctx.stroke();
            ctx.fillStyle = '#b3001f';
            ctx.font = 'bold ' + (label.length > 2 ? 17 : (label.length > 1 ? 21 : 26)) + 'px Arial, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(label, cx, cy + 1);
        }
        iconLink.type = 'image/png';
        iconLink.href = c.toDataURL('image/png');
    }

    /* ---------- Âm thanh (WebAudio, không cần tệp âm thanh) ---------- */
    var audioCtx = null;
    function getCtx() {
        if (!audioCtx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            audioCtx = new AC();
        }
        return audioCtx;
    }
    function unlockAudio() {
        var ctx = getCtx();
        if (ctx && ctx.state === 'suspended') ctx.resume();
        if ('Notification' in window && Notification.permission === 'default' && desktopOn()) {
            try { Notification.requestPermission(); } catch (e) {}
        }
    }
    ['click', 'keydown', 'touchstart'].forEach(function (ev) {
        document.addEventListener(ev, unlockAudio, { once: true, passive: true });
    });

    var TONES = {
        chime: { label: 'Chuông đôi', notes: [[880, 0], [1318.5, 0.16]], type: 'sine', len: 0.55 },
        pop:   { label: 'Tiếng "tít"', notes: [[1046.5, 0]], type: 'triangle', len: 0.25 },
        bell:  { label: 'Chuông ba nốt', notes: [[784, 0], [988, 0.14], [1318.5, 0.28]], type: 'sine', len: 0.5 }
    };
    function playTone(force, toneKey) {
        if (!force && !soundOn()) return;
        var ctx = getCtx();
        if (!ctx) return;
        if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
        var def = TONES[toneKey || tone()] || TONES.chime;
        var peak = Math.max(0.0002, 0.4 * volume());
        var t0 = ctx.currentTime + 0.02;
        def.notes.forEach(function (p) {
            var osc = ctx.createOscillator(), g = ctx.createGain();
            osc.type = def.type;
            osc.frequency.value = p[0];
            g.gain.setValueAtTime(0.0001, t0 + p[1]);
            g.gain.exponentialRampToValueAtTime(peak, t0 + p[1] + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + p[1] + def.len);
            osc.connect(g); g.connect(ctx.destination);
            osc.start(t0 + p[1]);
            osc.stop(t0 + p[1] + def.len + 0.05);
        });
    }

    /* ---------- Giao diện chuông ---------- */
    var css = '' +
        '.ttd-bell{position:relative;display:inline-block}' +
        '.ttd-bell-btn{position:relative;background:transparent;border:0;color:#fff;width:38px;height:38px;border-radius:50%;font-size:19px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}' +
        '.ttd-bell-btn:hover{background:rgba(255,255,255,.16)}' +
        '.ttd-bell-badge{position:absolute;top:1px;right:0;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#e5173f;color:#fff;font-size:11px;font-weight:700;line-height:18px;text-align:center;border:2px solid #115ea3;box-sizing:content-box;display:none}' +
        '.ttd-bell-panel{position:absolute;right:0;top:46px;width:340px;max-width:92vw;background:#fff;color:#1f2328;border-radius:12px;box-shadow:0 12px 36px rgba(0,0,0,.22);border:1px solid #e1dfdd;z-index:3000;display:none;overflow:hidden;text-align:left}' +
        '.ttd-bell-panel.open{display:block}' +
        '.ttd-bell-head{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;font-weight:700;background:#f3f6fb;border-bottom:1px solid #e1dfdd}' +
        '.ttd-bell-list{max-height:320px;overflow-y:auto}' +
        '.ttd-bell-sec{padding:6px 14px 2px;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#6b7280;font-weight:700}' +
        '.ttd-bell-item{display:block;padding:9px 14px;text-decoration:none;color:inherit;border-bottom:1px solid #f0eeec;font-size:13px}' +
        '.ttd-bell-item:hover{background:#eef5fd;color:inherit}' +
        '.ttd-bell-item b{display:flex;justify-content:space-between;gap:8px}' +
        '.ttd-bell-item .cnt{background:#0f6cbd;color:#fff;border-radius:10px;padding:0 7px;font-size:11px;line-height:18px;flex-shrink:0}' +
        '.ttd-bell-item span.pv{display:block;color:#605e5c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}' +
        '.ttd-bell-empty{padding:22px 14px;text-align:center;color:#8a8886;font-size:13px}' +
        '.ttd-bell-set{padding:10px 14px;border-top:1px solid #e1dfdd;background:#fafafa;font-size:13px}' +
        '.ttd-bell-set label{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 8px}' +
        '.ttd-bell-set input[type=range]{width:150px}' +
        '.ttd-bell-set select{font-size:12.5px;padding:2px 6px;border:1px solid #c8c6c4;border-radius:6px}' +
        '.ttd-bell-set button{font-size:12.5px;border:1px solid #0f6cbd;color:#0f6cbd;background:#fff;border-radius:6px;padding:2px 10px;cursor:pointer}' +
        '.ttd-bell-set button:hover{background:#0f6cbd;color:#fff}' +
        '@media (max-width:575.98px){.ttd-bell{position:static}.ttd-bell-panel{position:fixed;left:8px;right:8px;top:calc(58px + env(safe-area-inset-top,0px));width:auto;max-width:none;max-height:calc(100dvh - 76px);z-index:2500}}';
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

    var mount = document.getElementById('ttdBellMount');
    var els = {};
    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }
    function buildBell() {
        if (!mount) return;
        mount.className = 'ttd-bell';
        var btn = el('button', 'ttd-bell-btn');
        btn.type = 'button'; btn.id = 'ttdBellBtn'; btn.setAttribute('aria-label', 'Thông báo');
        els.icon = el('i', 'bi bi-bell-fill');
        els.badge = el('span', 'ttd-bell-badge', '0');
        btn.appendChild(els.icon); btn.appendChild(els.badge);

        var panel = el('div', 'ttd-bell-panel');
        var head = el('div', 'ttd-bell-head');
        head.appendChild(el('span', '', 'Thông báo'));
        els.total = el('span', '', '');
        els.total.style.fontWeight = '500'; els.total.style.fontSize = '12px'; els.total.style.color = '#605e5c';
        head.appendChild(els.total);
        els.list = el('div', 'ttd-bell-list');

        var set = el('div', 'ttd-bell-set');
        var cfgLink = el('a', '', '');
        cfgLink.href = (cfg.profileUrl || 'hosocanhan.php') + '?muc=thongbao';
        cfgLink.innerHTML = '<i class="bi bi-sliders me-1"></i>Cài đặt âm thanh &amp; thông báo';
        cfgLink.style.cssText = 'color:#0f6cbd;text-decoration:none;font-weight:600;display:block;text-align:center';
        set.appendChild(cfgLink);

        panel.appendChild(head); panel.appendChild(els.list); panel.appendChild(set);
        mount.appendChild(btn); mount.appendChild(panel);
        els.panel = panel;

        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            unlockAudio();
            panel.classList.toggle('open');
        });
        panel.addEventListener('click', function (e) { e.stopPropagation(); });
        document.addEventListener('click', function () { panel.classList.remove('open'); });

        refreshIcon();
    }
    function refreshIcon() {
        if (els.icon) els.icon.className = 'bi ' + (soundOn() ? 'bi-bell-fill' : 'bi-bell-slash-fill');
        if (els.icon && els.icon.parentNode) els.icon.parentNode.title = soundOn() ? 'Thông báo (âm thanh BẬT)' : 'Thông báo (âm thanh TẮT)';
    }
    function link(href, title, count, preview) {
        var a = el('a', 'ttd-bell-item'); a.href = href;
        var b = el('b'); b.appendChild(el('span', '', title));
        if (count) b.appendChild(el('span', 'cnt', count > 99 ? '99+' : String(count)));
        a.appendChild(b);
        if (preview) a.appendChild(el('span', 'pv', preview));
        return a;
    }
    function renderList(d) {
        if (!els.list) return;
        els.list.textContent = '';
        var teamItems = d.team_items || [], mailItems = d.mail_items || [], dmItems = d.dm_items || [];
        var tk = d.tasks || {}, tkRem = tk.reminders || [], tkAs = tk.assigned || [], lk = d.lookup || {}, lkItems = lk.items || [];
        var tkUrl = cfg.tasksUrl || 'congviec.php';
        if (!teamItems.length && !dmItems.length && !mailItems.length && !tkRem.length && !tkAs.length && !tk.overdue && !lkItems.length && !lk.overdue && !lk.soon) {
            els.list.appendChild(el('div', 'ttd-bell-empty', 'Không có thông báo mới.'));
            return;
        }
        if (tkRem.length || tkAs.length || tk.overdue) {
            els.list.appendChild(el('div', 'ttd-bell-sec', 'Công việc'));
            tkRem.forEach(function (r) { els.list.appendChild(link(tkUrl + '?congviec=' + r.id, '⏰ ' + r.title, 0, 'Nhắc việc · ' + r.at)); });
            tkAs.forEach(function (r) { els.list.appendChild(link(tkUrl + '?congviec=' + r.id, r.title, 0, 'Được giao bởi ' + r.creator)); });
            if (tk.overdue) els.list.appendChild(link(tkUrl, 'Có ' + tk.overdue + ' việc quá hạn', 0, 'Mở lịch để xử lý'));
        }
        if (lkItems.length || lk.overdue || lk.soon) {
            els.list.appendChild(el('div', 'ttd-bell-sec', 'Tra cứu công khai'));
            lkItems.forEach(function (r) { els.list.appendChild(link(r.url, r.title, 0, r.preview)); });
            if (lk.overdue) els.list.appendChild(link(lk.url, 'Có ' + lk.overdue + ' hồ sơ quá hạn xử lý', 0, 'Mở để xử lý ngay'));
            if (lk.soon) els.list.appendChild(link(lk.url, 'Có ' + lk.soon + ' hồ sơ sắp đến hạn trong 24 giờ', 0, 'Mở để theo dõi'));
        }
        if (dmItems.length) {
            els.list.appendChild(el('div', 'ttd-bell-sec', 'Tin nhắn riêng'));
            dmItems.forEach(function (t) {
                els.list.appendChild(link((cfg.teamUrl || 'trochuyen.php') + '?riengtu=' + t.peer_id, t.sender, t.count, t.preview));
            });
        }
        if (teamItems.length) {
            els.list.appendChild(el('div', 'ttd-bell-sec', 'Tin nhắn Team'));
            teamItems.forEach(function (t) {
                els.list.appendChild(link((cfg.teamUrl || 'trochuyen.php') + '?manhom=' + t.team_id, t.team_name, t.count, t.sender + ': ' + t.preview));
            });
        }
        if (mailItems.length) {
            els.list.appendChild(el('div', 'ttd-bell-sec', 'Thư mới'));
            mailItems.forEach(function (m) {
                els.list.appendChild(link(cfg.mailUrl || 'hopthu.php', m.sender, 0, m.subject));
            });
        }
    }

    function setBadge(mail, team) {
        var n = mail + team;
        currentUnread = n;
        document.title = (n > 0 ? '(' + (n > 99 ? '99+' : n) + ') ' : '') + baseTitle;
        drawBadge(n);
        var sb = document.getElementById('inboxUnreadBadge');
        if (sb) { sb.textContent = mail; sb.style.display = mail > 0 ? '' : 'none'; }
        if (els.badge) {
            els.badge.textContent = n > 99 ? '99+' : n;
            els.badge.style.display = n > 0 ? 'inline-block' : 'none';
        }
        if (els.total) els.total.textContent = n > 0 ? n + ' chưa đọc' : '';
    }

    function desktopNotify(title, body) {
        if (!desktopOn() || !('Notification' in window) || Notification.permission !== 'granted') return;
        try {
            var n = new Notification(title, { body: body, icon: iconHref, tag: 'ttd-notify' });
            n.onclick = function () { window.focus(); n.close(); };
        } catch (e) {}
    }

    /* ---------- Poll ---------- */
    var busy = false, reloadedForMaint = false;
    function poll() {
        if (busy) return;
        busy = true;
        fetch(cfg.api, { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
                if (d.maintenance && !reloadedForMaint) { reloadedForMaint = true; if (window.ttdSoft) window.ttdSoft.reload(); else location.reload(); return; }
                if (!d.logged_in) return;
                lastData = d;
                var tkN = d.tasks ? (d.tasks.reminders || []).length + (d.tasks.assigned || []).length : 0;
                if (d.lookup) tkN += (d.lookup.feedback || 0) + (d.lookup.overdue || 0);
                setBadge(d.unread_count || 0, (d.team_unread || 0) + (d.dm_unread || 0) + tkN);
                renderList(d);

                var newMail = false, newTeam = false, newDm = false;
                var storedM = load(KEY_MAIL), latestM = d.latest_msg_id || 0;
                if (storedM === null) store(KEY_MAIL, latestM);
                else if (latestM > parseInt(storedM, 10)) { store(KEY_MAIL, latestM); newMail = true; }

                var storedT = load(KEY_TEAM), latestT = d.team_latest_id || 0;
                if (storedT === null) store(KEY_TEAM, latestT);
                else if (latestT > parseInt(storedT, 10)) { store(KEY_TEAM, latestT); newTeam = true; }
                else if (latestT < parseInt(storedT, 10)) store(KEY_TEAM, latestT); // tin bị xóa: hạ mốc

                var storedD = load(KEY_DM), latestD = d.dm_latest_id || 0;
                if (storedD === null) store(KEY_DM, latestD);
                else if (latestD > parseInt(storedD, 10)) { store(KEY_DM, latestD); newDm = true; }
                else if (latestD < parseInt(storedD, 10)) store(KEY_DM, latestD);

                // Nhắc việc mới: chỉ báo một lần cho mỗi khóa (lưu localStorage)
                var seenK; try { seenK = JSON.parse(load('ttd_task_seen') || '[]'); } catch (e) { seenK = []; }
                var fresh = [];
                ((d.tasks && d.tasks.reminders) || []).forEach(function (r) { var k = 'r' + r.key; if (seenK.indexOf(k) < 0) { seenK.push(k); fresh.push(['⏰ ' + r.title, 'Nhắc việc lúc ' + r.at]); } });
                ((d.tasks && d.tasks.assigned) || []).forEach(function (r) { var k = 'a' + r.id; if (seenK.indexOf(k) < 0) { seenK.push(k); fresh.push([r.title, 'Bạn được ' + r.creator + ' giao việc mới']); } });
                ((d.lookup && d.lookup.items) || []).forEach(function (r) { var k = 'l' + r.id; if (seenK.indexOf(k) < 0) { seenK.push(k); fresh.push([r.title, r.preview || 'Khách vừa gửi phản hồi']); } });
                if (fresh.length) {
                    store('ttd_task_seen', JSON.stringify(seenK.slice(-200)));
                    if (storedM !== null) { playTone(false); desktopNotify(fresh[0][0], fresh[0][1]); }
                }

                if (newMail || newTeam || newDm) {
                    playTone(false);
                    if (newDm && d.dm_items && d.dm_items[0]) {
                        var dmI = d.dm_items[0];
                        desktopNotify('Tin nhắn riêng — ' + dmI.sender, dmI.preview);
                    } else if (newTeam && d.team_items && d.team_items[0]) {
                        var t = d.team_items[0];
                        desktopNotify('Team ' + t.team_name + ' — ' + t.sender, t.preview);
                    } else if (newMail) {
                        var who = d.latest && d.latest.sender ? d.latest.sender : 'Thư mới';
                        desktopNotify('TTD Portal — ' + who, d.latest && d.latest.subject ? d.latest.subject : 'Bạn vừa nhận được tin nhắn nội bộ mới.');
                    }
                    document.dispatchEvent(new CustomEvent('ttd:newmail', { detail: d }));
                }
            })
            .catch(function () {})
            .then(function () { busy = false; });
    }

    function start() { buildBell(); poll(); setInterval(poll, 5000); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
    window.TTD_NOTIFY_POLL = poll;

    /* API cho tab "Thông báo & âm thanh" trong Hồ sơ cá nhân (hosocanhan.php?muc=thongbao). Cài đặt lưu theo trình duyệt/thiết bị. */
    window.TTD_SOUND = {
        tones: TONES,
        soundOn: soundOn, volume: volume, tone: tone, desktopOn: desktopOn,
        setSound: function (v) { store(KEY_SOUND, v ? '1' : '0'); refreshIcon(); },
        setVolume: function (v) { store(KEY_VOL, Math.min(1, Math.max(0, v))); },
        setTone: function (k) { if (TONES[k]) store(KEY_TONE, k); },
        setDesktop: function (v) { store(KEY_DESK, v ? '1' : '0'); },
        play: function (toneKey) { unlockAudio(); playTone(true, toneKey); },
        permission: function () { return ('Notification' in window) ? Notification.permission : 'unsupported'; },
        requestPermission: function () {
            if (!('Notification' in window)) return Promise.resolve('unsupported');
            try { return Promise.resolve(Notification.requestPermission()); } catch (e) { return Promise.resolve(Notification.permission); }
        },
        testDesktop: function () { desktopNotify('TTD Portal', 'Đây là thông báo thử trên màn hình.'); }
    };
})();
