/* =====================================================================
   TTD Chat – Tin nhắn riêng cá nhân (1-1) + chuyển tab Nhóm / Cá nhân
   Cấu hình truyền từ trochuyen.php qua window.TTD_DM = { me, api, csrf, startView, peer, team }
   Gọi máy chủ qua trochuyen.php?giaotiepchat=1&riengtu=... (dichvu/trochuyen_rieng.php); gửi POST bằng form ẩn
   (giống chat nhóm) vì tường lửa hosting miễn phí hay chặn POST bằng fetch/XHR.
   ===================================================================== */
(function () {
    'use strict';
    var CFG = window.TTD_DM || {};
    if (!CFG.api || !document.getElementById('zlApp')) return;
    var ME = Number(CFG.me), API = CFG.api, CSRF = CFG.csrf;
    var $ = function (id) { return document.getElementById(id); };
    var app = $('zlApp');
    var isTouch = !!(window.matchMedia && matchMedia('(hover: none)').matches);

    /* ---------- tiện ích ---------- */
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    var PALETTE = [['#2f6bff', '#6aa0ff'], ['#e8467c', '#ff8aa8'], ['#16a34a', '#5ed08a'], ['#f59e0b', '#ffc65c'], ['#7c3aed', '#ab82f7'], ['#0891b2', '#52c7dc'], ['#dc2626', '#ff7b7b'], ['#475569', '#8497ad']];
    function initials(name) { var p = String(name || '?').trim().split(/\s+/); return (p.length > 1 ? p[0][0] + p[p.length - 1][0] : (p[0] || '?').slice(0, 2)).toUpperCase(); }
    function grad(id) { var c = PALETTE[Math.abs(Number(id) || 0) % PALETTE.length]; return 'linear-gradient(135deg,' + c[0] + ',' + c[1] + ')'; }
    function avatar(u) {   // dùng trong .zl-av (khung tròn do CSS quy định kích thước)
        if (u && u.avatar) return '<div class="a"><img src="storage/avatars/' + esc(u.avatar) + '" alt=""></div>';
        return '<div class="a" style="background:' + grad(u && u.id) + '"><span style="font-size:17px">' + esc(initials(u && u.name)) + '</span></div>';
    }
    function smallAv(u, size) {
        if (u && u.avatar) return '<img src="storage/avatars/' + esc(u.avatar) + '" alt="" style="width:' + size + 'px;height:' + size + 'px;border-radius:50%;object-fit:cover">';
        return '<span style="width:' + size + 'px;height:' + size + 'px;border-radius:50%;background:' + grad(u && u.id) + ';color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:13px">' + esc(initials(u && u.name)) + '</span>';
    }
    function parseVN(s) { return new Date(String(s).replace(' ', 'T') + '+07:00'); }
    function nowVN() { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19).replace('T', ' '); }
    function todayVN() { return nowVN().slice(0, 10); }
    function dayLabel(day) {
        if (day === todayVN()) return 'Hôm nay';
        if (day === new Date(Date.now() + 7 * 3600e3 - 86400e3).toISOString().slice(0, 10)) return 'Hôm qua';
        return day.slice(8, 10) + '/' + day.slice(5, 7) + '/' + day.slice(0, 4);
    }
    function relTime(s) {
        if (!s) return '';
        var d = parseVN(s), diff = Math.max(0, (Date.now() - d.getTime()) / 1000);
        if (diff < 60) return 'Vừa xong';
        if (diff < 3600) return Math.floor(diff / 60) + ' phút';
        if (diff < 86400) return Math.floor(diff / 3600) + ' giờ';
        var day = s.slice(8, 10) + '/' + s.slice(5, 7);
        return d.getFullYear() === new Date().getFullYear() ? day : day + '/' + s.slice(2, 4);
    }
    function gap(a, b) { return Math.abs(parseVN(b.created_at) - parseVN(a.created_at)) / 1000; }
    function linkify(escaped) { return escaped.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'); }
    function emojiOnly(s) {
        s = String(s || '').trim();
        if (!s || s.length > 24) return false;
        try {
            if (!/^(?:\p{Extended_Pictographic}[\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]*|\s)+$/u.test(s)) return false;
            return (s.match(/\p{Extended_Pictographic}/gu) || []).length <= 3;
        } catch (e) { return false; }
    }
    function getJson(url) {
        return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
            return r.text().then(function (t) {
                try { return JSON.parse(t); } catch (e) { return { ok: false, error: 'Máy chủ trả về dữ liệu không hợp lệ (HTTP ' + r.status + ').' }; }
            });
        }).catch(function () { return { ok: false, error: 'Mất kết nối tới máy chủ.' }; });
    }
    function post(fields) {   // POST bằng form ẩn + iframe
        return new Promise(function (resolve) {
            var name = 'ttdDmFrame' + Date.now() + Math.floor(Math.random() * 1000);
            var iframe = document.createElement('iframe'); iframe.name = name; iframe.style.display = 'none';
            var form = document.createElement('form'); form.method = 'POST'; form.action = API; form.target = name; form.style.display = 'none';
            var all = Object.assign({ chat_api: '1', csrf_token: CSRF }, fields);
            Object.keys(all).forEach(function (k) { var i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = all[k]; form.appendChild(i); });
            var done = false;
            function finish(r) { if (done) return; done = true; setTimeout(function () { iframe.remove(); form.remove(); }, 50); resolve(r); }
            iframe.addEventListener('load', function () {
                var href = 'about:blank'; try { href = iframe.contentWindow.location.href; } catch (e) {}
                if (href === 'about:blank') return;
                var txt = ''; try { txt = (iframe.contentDocument.body.innerText || iframe.contentDocument.body.textContent || '').trim(); } catch (e) {}
                try { finish(JSON.parse(txt)); } catch (e) { finish({ ok: false, error: 'Máy chủ từ chối yêu cầu (có thể do tường lửa hosting): ' + txt.replace(/\s+/g, ' ').slice(0, 160) }); }
            });
            document.body.appendChild(iframe); document.body.appendChild(form); form.submit();
            setTimeout(function () { finish({ ok: false, error: 'Hết thời gian chờ máy chủ.' }); }, 20000);
        });
    }
    function showErr(msg) {
        var el = $('dmErr'); if (!el) return;
        el.textContent = msg || ''; el.style.display = msg ? 'block' : 'none';
        if (msg) setTimeout(function () { el.style.display = 'none'; }, 6000);
    }

    /* ---------- trạng thái ---------- */
    var view = 'team', convs = [], curPeer = null, msgs = [], lastId = 0, peerReadUpto = 0, loaded = false;
    var fetching = false, convBusy = false, sending = false;
    var dmBox = $('dmMsgs'), input = $('dmInput'), sendBtn = $('dmSend'), downBtn = $('dmDown');

    /* ---------- chuyển tab Nhóm / Cá nhân ---------- */
    function setView(v) {
        view = v;
        app.classList.toggle('view-dm', v === 'dm');
        app.classList.toggle('view-team', v === 'team');
        $('segTeam').classList.toggle('on', v === 'team');
        $('segDm').classList.toggle('on', v === 'dm');
        $('segTeam').setAttribute('aria-selected', v === 'team');
        $('segDm').setAttribute('aria-selected', v === 'dm');
        $('zlList').hidden = (v === 'dm');
        $('dmList').hidden = (v !== 'dm');
        $('zlQ').placeholder = v === 'dm' ? 'Tìm người đã nhắn' : 'Tìm kiếm';
        if (v === 'dm') { renderConvs(); loadConvs(); }
    }
    $('segTeam').addEventListener('click', function () {
        if (view === 'team') return;
        setView('team');
        try { history.replaceState(null, '', 'trochuyen.php' + (CFG.team ? '?manhom=' + CFG.team : '')); } catch (e) {}
    });
    $('segDm').addEventListener('click', function () {
        if (view === 'dm') return;
        setView('dm');
        try { history.replaceState(null, '', 'trochuyen.php?riengtu=' + (curPeer ? curPeer.id : 0)); } catch (e) {}
    });

    /* ---------- danh sách cuộc trò chuyện ---------- */
    function convPreview(c) {
        if (c.last_recalled) return (c.last_mine ? 'Bạn: ' : '') + 'Tin nhắn đã thu hồi';
        var b = String(c.last_body || '').replace(/\s+/g, ' ').trim();
        return (c.last_mine ? 'Bạn: ' : '') + b;
    }
    function renderConvs() {
        var box = $('dmList'); if (!box) return;
        var q = ($('zlQ').value || '').trim().toLowerCase();
        var on = document.querySelector('.zl-tab.on');
        var unreadOnly = on && on.dataset.tab === 'unread';
        var curId = curPeer ? curPeer.id : 0;
        var rows = convs.filter(function (c) {
            if (unreadOnly && (c.peer.id === curId || c.unread === 0)) return false;
            return !q || c.peer.name.toLowerCase().indexOf(q) > -1;
        });
        if (!rows.length) {
            box.innerHTML = convs.length
                ? '<div class="zl-empty-list"><i class="bi bi-search"></i>Không có hội thoại phù hợp.</div>'
                : '<div class="zl-empty-list"><i class="bi bi-chat-heart"></i>Chưa có cuộc trò chuyện riêng nào.<br><button type="button" class="btn-start" data-new="1">Bắt đầu nhắn tin</button></div>';
            return;
        }
        box.innerHTML = rows.map(function (c) {
            var open = c.peer.id === curId, unread = open ? 0 : c.unread;
            return '<a class="zl-row' + (open && view === 'dm' ? ' on' : '') + (unread > 0 ? ' unread' : '') + '" href="trochuyen.php?riengtu=' + c.peer.id + '" data-peer="' + c.peer.id + '">' +
                '<div class="zl-av">' + avatar(c.peer) + '</div><div class="zl-rb">' +
                '<div class="zl-r1"><span class="zl-name">' + esc(c.peer.name) + '</span><span class="zl-time">' + esc(relTime(c.last_at)) + '</span></div>' +
                '<div class="zl-r2"><span class="zl-prev">' + esc(convPreview(c)) + '</span><span class="zl-end">' + (unread > 0 ? '<span class="zl-badge">' + (unread > 99 ? '99+' : unread) + '</span>' : '') + '</span></div></div></a>';
        }).join('');
    }
    function updateBadges() {
        var curId = (view === 'dm' && curPeer) ? curPeer.id : 0;
        var total = convs.reduce(function (n, c) { return n + (c.peer.id === curId ? 0 : c.unread); }, 0);
        var el = $('segDmN'); el.hidden = total === 0; el.textContent = total > 99 ? '99+' : total;
        if (window.__dmUnread !== total) { window.__dmUnread = total; if (typeof window.renderTeams === 'function') window.renderTeams(); }
    }
    function loadConvs() {
        if (convBusy) return Promise.resolve(); convBusy = true;
        return getJson(API + '?giaotiepchat=1&riengtu=list').then(function (d) {
            if (d.ok && Array.isArray(d.convs)) { convs = d.convs; renderConvs(); updateBadges(); }
        }).then(function () { convBusy = false; }, function () { convBusy = false; });
    }
    $('dmList').addEventListener('click', function (e) {
        if (e.target.closest('[data-new]')) { openNew(); return; }
        var a = e.target.closest('a.zl-row'); if (!a) return;
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return;   // cho phép mở tab mới
        e.preventDefault(); openDm(a.dataset.peer);
    });
    $('zlQ').addEventListener('input', function () { if (view === 'dm') renderConvs(); });
    $('zlQClr').addEventListener('click', function () { if (view === 'dm') renderConvs(); });
    document.querySelectorAll('.zl-tab').forEach(function (b) { b.addEventListener('click', function () { if (view === 'dm') renderConvs(); }); });
    $('zlRefresh').addEventListener('click', function () { if (view === 'dm') loadConvs(); });

    /* ---------- mở một cuộc trò chuyện ---------- */
    function showChat() {
        $('dmEmpty').hidden = !!curPeer;
        $('dmChat').hidden = !curPeer;
    }
    function paintHeader() {
        if (!curPeer) return;
        $('dmHeadAv').innerHTML = avatar(curPeer);
        $('dmHeadName').textContent = curPeer.name;
        var sub = [curPeer.department, curPeer.job_title].filter(Boolean).join(' · ');
        $('dmHeadSub').innerHTML = '<i class="bi bi-lock-fill" style="font-size:11px"></i> ' + esc(sub || 'Tin nhắn riêng');
        input.placeholder = 'Nhắn tới ' + curPeer.name;
    }
    function openDm(id, hint, push) {
        id = Number(id); if (!id || id === ME) return;
        var same = curPeer && curPeer.id === id;
        var c = convs.filter(function (x) { return x.peer.id === id; })[0];
        if (!same) {
            curPeer = hint || (c && c.peer) || { id: id, name: 'Đang tải…', avatar: '', department: '', job_title: '' };
            msgs = []; lastId = 0; peerReadUpto = 0; loaded = false; closeSearch(); showErr('');
        }
        setView('dm');
        app.classList.remove('mode-list'); app.classList.add('mode-chat');
        showChat(); paintHeader(); renderMsgs(true); renderConvs();
        if (push !== false) { try { history.replaceState(null, '', 'trochuyen.php?riengtu=' + id); } catch (e) {} }
        fetchMsgs(true);
        if (!isTouch) setTimeout(function () { input.focus(); }, 60);
    }
    $('dmBack').addEventListener('click', function () {
        curPeer = null; msgs = []; lastId = 0; showChat();
        app.classList.remove('mode-chat'); app.classList.add('mode-list');
        try { history.replaceState(null, '', 'trochuyen.php?riengtu=0'); } catch (e) {}
        renderConvs(); updateBadges();
    });

    /* ---------- hiển thị tin nhắn ---------- */
    function renderMsgs(forceBottom) {
        if (!dmBox) return;
        var nearBottom = dmBox.scrollHeight - dmBox.scrollTop - dmBox.clientHeight < 140;
        var html = '', prev = null;
        msgs.forEach(function (m, i) {
            var next = msgs[i + 1], day = m.created_at.slice(0, 10);
            var newDay = !prev || prev.created_at.slice(0, 10) !== day;
            if (newDay) html += '<div class="zl-sep"><span>' + dayLabel(day) + '</span></div>';
            var mine = m.sender_id === ME;
            var first = newDay || !prev || prev.sender_id !== m.sender_id || gap(prev, m) > 300;
            var last = !next || next.sender_id !== m.sender_id || next.created_at.slice(0, 10) !== day || gap(m, next) > 300;
            var content, acts = '';
            if (m.recalled) {
                content = '<div class="zl-tx"><i class="bi bi-arrow-counterclockwise me-1"></i>Tin nhắn đã được thu hồi</div>';
            } else {
                content = '<div class="zl-tx' + (emojiOnly(m.body) ? ' zl-big' : '') + '">' + linkify(esc(m.body)).replace(/\r\n|\r|\n/g, '<br>') + '</div>';
                if (!m.pending) {
                    acts = '<div class="zl-act"><button type="button" data-act="copy" data-id="' + m.id + '" title="Sao chép" aria-label="Sao chép"><i class="bi bi-copy"></i></button>' +
                        (mine ? '<button type="button" class="del" data-act="recall" data-id="' + m.id + '" title="Thu hồi" aria-label="Thu hồi tin nhắn"><i class="bi bi-arrow-counterclockwise"></i></button>' : '') + '</div>';
                }
            }
            html += '<div class="zl-m ' + (mine ? 'me' : 'other') + (first ? ' first' : '') + (last ? ' last' : '') + (m.recalled ? ' recalled' : '') + (m.pending ? ' pending' : '') + '" data-msg-id="' + m.id + '">' +
                (mine ? '' : '<div class="zl-mav">' + (first ? smallAv(curPeer, 36) : '') + '</div>') +
                '<div class="zl-mc"><div class="zl-bw"><div class="zl-b">' + content + '<div class="zl-t">' + esc(m.created_at.slice(11, 16)) + '</div></div>' + acts + '</div></div></div>';
            prev = m;
        });
        var lm = msgs[msgs.length - 1];
        if (lm && lm.sender_id === ME) {
            var st = lm.pending ? '<i class="bi bi-clock"></i> Đang gửi…'
                : (lm.id <= peerReadUpto ? '<i class="bi bi-check2-all"></i> Đã xem' : '<i class="bi bi-check2"></i> Đã gửi');
            html += '<div class="zl-st"><span' + (!lm.pending && lm.id <= peerReadUpto ? ' class="seen"' : '') + '>' + st + '</span></div>';
        }
        if (!msgs.length) {
            html = loaded
                ? '<div class="zl-noti"><i class="bi bi-chat-heart"></i>Chưa có tin nhắn.<br>Hãy gửi lời chào đầu tiên tới <b>' + esc(curPeer ? curPeer.name : '') + '</b>.</div>'
                : '<div class="zl-noti"><i class="bi bi-hourglass-split"></i>Đang tải tin nhắn…</div>';
        }
        dmBox.innerHTML = html;
        if (forceBottom || nearBottom) dmBox.scrollTop = dmBox.scrollHeight;
        applySearch(false); toggleDown();
    }
    function toggleDown() { downBtn.classList.toggle('show', dmBox.scrollHeight - dmBox.scrollTop - dmBox.clientHeight > 240); }
    dmBox.addEventListener('scroll', toggleDown);
    downBtn.addEventListener('click', function () { dmBox.scrollTo({ top: dmBox.scrollHeight, behavior: 'smooth' }); });

    function fetchMsgs(force) {
        if (!curPeer || fetching) return Promise.resolve();
        fetching = true;
        var pid = curPeer.id, after = lastId;
        return getJson(API + '?giaotiepchat=1&riengtu=fetch&mabanchat=' + pid + '&sauma=' + after).then(function (d) {
            if (!curPeer || curPeer.id !== pid) return;     // đã chuyển sang người khác
            if (!d.ok) { if (d.error) showErr(d.error); return; }
            var changed = !loaded, mineNew = false, incoming = false;
            loaded = true;
            if (d.peer && (d.peer.name !== curPeer.name || d.peer.avatar !== curPeer.avatar)) { curPeer = d.peer; paintHeader(); }
            (d.messages || []).forEach(function (m) {
                if (Number(m.id) > lastId) lastId = Number(m.id);
                if (msgs.some(function (x) { return x.id === m.id; })) return;
                if (m.is_mine) {
                    var pi = msgs.findIndex(function (x) { return x.pending && x.body === m.body; });
                    if (pi > -1) msgs.splice(pi, 1);
                    mineNew = true;
                } else incoming = true;
                msgs.push(m); changed = true;
            });
            msgs.sort(function (a, b) { return (a.pending ? 1e18 : a.id) - (b.pending ? 1e18 : b.id); });
            (d.recalled_ids || []).forEach(function (id) {
                var x = msgs.filter(function (z) { return z.id === id; })[0];
                if (x && !x.recalled) { x.recalled = true; x.body = ''; changed = true; }
            });
            if (Number(d.peer_read_upto) > peerReadUpto) { peerReadUpto = Number(d.peer_read_upto); changed = true; }
            if (changed || force) renderMsgs(!!force || mineNew);
            if (incoming) loadConvs();
        }).then(function () { fetching = false; }, function () { fetching = false; });
    }

    /* ---------- gửi tin ---------- */
    function paintSend() {
        var has = input.value.trim().length > 0;
        sendBtn.classList.toggle('has', has);
        sendBtn.querySelector('i').className = has ? 'bi bi-send-fill' : 'bi bi-hand-thumbs-up-fill';
        sendBtn.title = has ? 'Gửi (Enter)' : 'Gửi biểu tượng 👍';
    }
    function autoGrow() { input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px'; }
    function sendText(text) {
        if (!curPeer) return Promise.resolve(false);
        var pid = curPeer.id, tempId = -Date.now();
        msgs.push({ id: tempId, sender_id: ME, is_mine: true, body: text, recalled: false, created_at: nowVN(), read: false, pending: true });
        renderMsgs(true);
        return post({ dm: 'send', peer_id: pid, body: text }).then(function (d) {
            if (!curPeer || curPeer.id !== pid) { return !!d.ok; }
            msgs = msgs.filter(function (x) { return x.id !== tempId; });
            if (d.ok) {
                var realId = Number(d.id);
                if (!msgs.some(function (x) { return x.id === realId; })) {
                    msgs.push({ id: realId, sender_id: ME, is_mine: true, body: text, recalled: false, created_at: d.created_at || nowVN(), read: false });
                    msgs.sort(function (a, b) { return (a.pending ? 1e18 : a.id) - (b.pending ? 1e18 : b.id); });
                }
                showErr(''); renderMsgs(true); loadConvs(); fetchMsgs();
                return true;
            }
            showErr(d.error || 'Gửi tin nhắn thất bại.'); renderMsgs(false);
            return false;
        });
    }
    $('dmForm').addEventListener('submit', function (e) {
        e.preventDefault();
        if (sending || !curPeer) return;
        var text = input.value.trim() || '👍', was = input.value;
        input.value = ''; paintSend(); autoGrow(); closeEmoji();
        sending = true;
        sendText(text).then(function (ok) { if (!ok) { input.value = was; paintSend(); autoGrow(); } }).then(function () { sending = false; if (!isTouch) input.focus(); });
    });
    input.addEventListener('input', function () { paintSend(); autoGrow(); });
    input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('dmForm').requestSubmit(); }
    });
    paintSend();

    /* ---------- emoji ---------- */
    var EMOJIS = '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤗 🤔 😎 🤩 🥳 😏 😞 😢 😭 😤 😡 😱 🤝 👍 👎 👏 🙌 🙏 💪 👌 ✌️ ❤️ 🧡 💛 💚 💙 💜 🖤 💔 🔥 ✨ 🎉 🎂 🌹 ☕ 🍀 ✅ ❌ ⭐ 💯 📞 📎 📌'.split(' ');
    var emojiBox = $('dmEmoji');
    emojiBox.innerHTML = EMOJIS.map(function (x) { return '<button type="button">' + x + '</button>'; }).join('');
    function closeEmoji() { emojiBox.classList.remove('show'); }
    emojiBox.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        var s = input.selectionStart == null ? input.value.length : input.selectionStart, t = input.selectionEnd == null ? s : input.selectionEnd;
        input.value = input.value.slice(0, s) + b.textContent + input.value.slice(t);
        input.focus(); input.selectionStart = input.selectionEnd = s + b.textContent.length; paintSend(); autoGrow();
    });
    $('dmEmojiBtn').addEventListener('click', function (e) { e.stopPropagation(); emojiBox.classList.toggle('show'); });
    document.addEventListener('click', function (e) { if (!e.target.closest('#dmEmoji') && !e.target.closest('#dmEmojiBtn')) closeEmoji(); });

    /* ---------- thao tác trên tin nhắn ---------- */
    dmBox.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-act]'); if (!btn) return;
        var id = Number(btn.dataset.id), m = msgs.filter(function (x) { return x.id === id; })[0]; if (!m) return;
        if (btn.dataset.act === 'copy') {
            if (navigator.clipboard) navigator.clipboard.writeText(m.body).catch(function () {});
        } else if (btn.dataset.act === 'recall') {
            if (!confirm('Thu hồi tin nhắn này? Cả hai bên sẽ không còn thấy nội dung.')) return;
            post({ dm: 'recall', message_id: id }).then(function (d) {
                if (d.ok) { m.recalled = true; m.body = ''; renderMsgs(false); loadConvs(); }
                else showErr(d.error || 'Không thu hồi được tin nhắn.');
            });
        }
    });
    // Màn hình cảm ứng: chạm vào bong bóng để hiện nút thao tác + giờ (dùng chung cho chat nhóm)
    document.addEventListener('click', function (e) {
        if (!isTouch) return;
        var b = e.target.closest && e.target.closest('.zl-msgs .zl-b');
        if (!b || e.target.closest('a')) return;
        var m = b.closest('.zl-m'); if (!m) return;
        var was = m.classList.contains('tap');
        document.querySelectorAll('.zl-m.tap').forEach(function (x) { x.classList.remove('tap'); });
        if (!was) m.classList.add('tap');
    });
    $('dmDelConv').addEventListener('click', function () {
        if (!curPeer) return;
        if (!confirm('Xóa cuộc trò chuyện này khỏi danh sách của bạn? Người kia vẫn giữ tin nhắn phía họ.')) return;
        var pid = curPeer.id;
        post({ dm: 'delete_conv', peer_id: pid }).then(function (d) {
            if (!d.ok) { showErr(d.error || 'Không xóa được cuộc trò chuyện.'); return; }
            $('dmBack').click(); loadConvs();
        });
    });

    /* ---------- tìm trong cuộc trò chuyện ---------- */
    var sbar = $('dmSbar'), sInput = $('dmSInput'), sCnt = $('dmSCnt'), hits = [], hitPos = -1;
    function applySearch(jump) {
        var q = sInput.value.trim().toLowerCase();
        dmBox.querySelectorAll('.zl-b').forEach(function (b) { b.classList.remove('hit', 'cur'); });
        hits = []; hitPos = -1;
        if (q && sbar.classList.contains('show')) {
            dmBox.querySelectorAll('.zl-b').forEach(function (b) { if (b.textContent.toLowerCase().indexOf(q) > -1) { b.classList.add('hit'); hits.push(b); } });
        }
        sCnt.textContent = q ? (hits.length ? hits.length + ' kết quả' : 'Không có') : '';
        if (jump && hits.length) gotoHit(hits.length - 1);
    }
    function gotoHit(i) {
        if (!hits.length) return;
        hitPos = (i + hits.length) % hits.length;
        hits.forEach(function (h) { h.classList.remove('cur'); }); hits[hitPos].classList.add('cur');
        hits[hitPos].scrollIntoView({ block: 'center', behavior: 'smooth' });
        sCnt.textContent = (hitPos + 1) + '/' + hits.length;
    }
    function closeSearch() { sbar.classList.remove('show'); sInput.value = ''; $('dmSearchBtn').classList.remove('on'); if (dmBox) applySearch(false); }
    sInput.addEventListener('input', function () { applySearch(true); });
    sInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); gotoHit(hitPos + (e.shiftKey ? 1 : -1)); }
        if (e.key === 'Escape') closeSearch();
    });
    $('dmSPrev').addEventListener('click', function () { gotoHit(hitPos - 1); });
    $('dmSNext').addEventListener('click', function () { gotoHit(hitPos + 1); });
    $('dmSClose').addEventListener('click', closeSearch);
    $('dmSearchBtn').addEventListener('click', function () {
        if (sbar.classList.contains('show')) { closeSearch(); return; }
        sbar.classList.add('show'); $('dmSearchBtn').classList.add('on'); sInput.focus();
    });

    /* ---------- hộp thoại "Tin nhắn mới" ---------- */
    var newEl = $('dmNewModal'), newQ = $('dmNewQ'), newList = $('dmNewList'), newModal = null, newTimer = 0, newSeq = 0;
    function getModal() { if (!newModal && window.bootstrap) newModal = bootstrap.Modal.getOrCreateInstance(newEl); return newModal; }
    function loadUsers() {
        var seq = ++newSeq;
        newList.innerHTML = '<div class="zl-empty-list" style="padding:24px">Đang tải…</div>';
        getJson(API + '?giaotiepchat=1&riengtu=users&tim=' + encodeURIComponent(newQ.value.trim())).then(function (d) {
            if (seq !== newSeq) return;
            if (!d.ok) { newList.innerHTML = '<div class="zl-empty-list" style="padding:24px">' + esc(d.error || 'Không tải được danh sách.') + '</div>'; return; }
            if (!d.users.length) { newList.innerHTML = '<div class="zl-empty-list" style="padding:24px">Không tìm thấy ai phù hợp.</div>'; return; }
            newList.innerHTML = d.users.map(function (u) {
                var sub = [u.department, u.job_title].filter(Boolean).join(' · ');
                return '<button type="button" class="dm-pick" data-uid="' + u.id + '"><div class="zl-av">' + avatar(u) + '</div><div class="t"><b>' + esc(u.name) + '</b><small>' + esc(sub) + '</small></div><i class="bi bi-chat-dots" style="color:#2f6bff"></i></button>';
            }).join('');
            newList._users = d.users;
        });
    }
    function openNew() { var m = getModal(); if (m) m.show(); }
    newEl.addEventListener('shown.bs.modal', function () { newQ.value = ''; loadUsers(); if (!isTouch) newQ.focus(); });
    newQ.addEventListener('input', function () { clearTimeout(newTimer); newTimer = setTimeout(loadUsers, 250); });
    newList.addEventListener('click', function (e) {
        var b = e.target.closest('.dm-pick'); if (!b) return;
        var u = (newList._users || []).filter(function (x) { return String(x.id) === b.dataset.uid; })[0];
        var m = getModal(); if (m) m.hide();
        openDm(b.dataset.uid, u);
    });
    $('dmNewBtn').addEventListener('click', openNew);
    var emptyNew = $('dmEmptyNew'); if (emptyNew) emptyNew.addEventListener('click', openNew);

    /* ---------- vòng cập nhật ---------- */
    (function tickMsgs() { if (view === 'dm' && curPeer && !document.hidden) fetchMsgs(); setTimeout(tickMsgs, document.hidden ? 15000 : 2500); })();
    (function tickConvs() { loadConvs(); setTimeout(tickConvs, document.hidden ? 20000 : 6000); })();
    setInterval(function () { if (view === 'dm') renderConvs(); }, 30000);   // cập nhật nhãn "x phút"
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { loadConvs(); if (view === 'dm' && curPeer) fetchMsgs(); } });

    /* ---------- khởi động ---------- */
    setView(CFG.startView === 'dm' ? 'dm' : 'team');
    showChat();
    if (CFG.peer > 0) openDm(CFG.peer, null, false);
})();
