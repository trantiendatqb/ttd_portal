/**
 * Gọi thoại / video nhóm TTD — tự viết, không dùng dịch vụ bên ngoài.
 *  - Truyền tiếng/hình: WebRTC có sẵn trong trình duyệt, nối trực tiếp (mesh) giữa các máy, mã hóa DTLS-SRTP.
 *  - Báo hiệu (bắt tay): PHP + MySQL qua cuocgoi.php?giaotiepgoi=1 (hỏi định kỳ, không cần WebSocket).
 * Quy ước: người VÀO SAU gửi offer cho mọi người đang có mặt; người có mặt trước chỉ trả lời. Nếu hai người vào cùng lúc
 * (cả hai cùng gửi offer) thì offer của người có id nhỏ hơn thắng.
 */
(function () {
    'use strict';
    var C = window.TTD_CALL_CFG;
    if (!C) return;

    var $ = function (id) { return document.getElementById(id); };
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function rid() { var a = new Uint8Array(12); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
    var CLIENT = rid();
    var PALETTE = ['#0068ff', '#e8467c', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#dc2626', '#475569'];
    function initials(n) { var p = String(n || '?').trim().split(/\s+/); return ((p.length > 1 ? p[0][0] + p[p.length - 1][0] : (p[0] || '?').slice(0, 2))).toUpperCase(); }
    function avatar(id, name) { return '<div class="av" style="background:' + PALETTE[Math.abs(id) % PALETTE.length] + '">' + esc(initials(name)) + '</div>'; }

    /* ------------------------------------------------------------------ API ------------------------------------------------------------------ */
    var postMode = 'fetch'; // một số hosting miễn phí chặn POST bằng fetch/XHR: tự chuyển sang form ẩn như khung chat đang làm

    function parseJson(t) { try { return JSON.parse(t); } catch (e) { return null; } }

    function apiGet(act, params) {
        var q = new URLSearchParams(Object.assign({ call_api: '1', act: act, client: CLIENT }, params || {}));
        return fetch(C.api + (C.api.indexOf('?') > -1 ? '&' : '?') + q.toString(), { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) { return r.text().then(function (t) { return parseJson(t) || { ok: false, error: 'HTTP ' + r.status }; }); })
            .catch(function () { return { ok: false, error: 'Không kết nối được máy chủ.' }; });
    }

    function postViaForm(fields) {
        return new Promise(function (resolve) {
            var name = 'ttdCallFrame' + Date.now() + Math.floor(Math.random() * 1000);
            var iframe = document.createElement('iframe'); iframe.name = name; iframe.style.display = 'none';
            var form = document.createElement('form'); form.method = 'POST'; form.action = C.api; form.target = name; form.style.display = 'none';
            Object.keys(fields).forEach(function (k) { var i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = fields[k]; form.appendChild(i); });
            var done = false;
            function finish(r) { if (done) return; done = true; setTimeout(function () { iframe.remove(); form.remove(); }, 50); resolve(r); }
            iframe.addEventListener('load', function () {
                var href = 'about:blank'; try { href = iframe.contentWindow.location.href; } catch (e) {}
                if (href === 'about:blank') return;
                var txt = ''; try { txt = (iframe.contentDocument.body.innerText || '').trim(); } catch (e) {}
                finish(parseJson(txt) || { ok: false, error: 'Máy chủ từ chối yêu cầu (có thể do tường lửa hosting).' });
            });
            document.body.appendChild(iframe); document.body.appendChild(form); form.submit();
            setTimeout(function () { finish({ ok: false, error: 'Hết thời gian chờ máy chủ.' }); }, 20000);
        });
    }

    function apiPost(act, fields) {
        var body = Object.assign({ call_api: '1', act: act, csrf_token: C.csrf, client: CLIENT }, fields || {});
        if (postMode === 'fetch') {
            return fetch(C.api, { method: 'POST', body: new URLSearchParams(body), credentials: 'same-origin', cache: 'no-store' })
                .then(function (r) { return r.text().then(function (t) { var j = parseJson(t); if (!j) throw new Error('blocked'); return j; }); })
                .catch(function () { postMode = 'form'; return postViaForm(body); });
        }
        return postViaForm(body);
    }

    /* ------------------------------------------------------------------ Trạng thái ------------------------------------------------------------------ */
    var call = null, ICE = C.ice || [], ended = false, joined = false, leaving = false;
    var micTrack = null, camTrack = null, micOn = true, camOn = false, camAvailable = true;
    var peers = new Map();   // userId -> peer
    var tiles = new Map();   // userId -> {el, video, ...}
    var names = {}; names[C.me] = C.meName;
    var knownIds = new Set();
    var after = 0, failCount = 0, pollTimer = null, joinedAt = 0, timerInt = null;
    var actx = null, meters = new Map(), meterInt = null, wakeLock = null;
    var procChain = Promise.resolve(), sendChain = Promise.resolve();

    var AUDIO_C = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    var VIDEO_C = { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 }, facingMode: 'user' };

    /* ------------------------------------------------------------------ Tiện ích giao diện ------------------------------------------------------------------ */
    var toastTimer = null;
    function toast(msg, ms) {
        var t = $('tcToast'); if (!t) return;
        t.textContent = msg; t.style.display = 'block';
        clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.style.display = 'none'; }, ms || 3500);
    }
    function lobbyErr(msg) { var e = $('tcLErr'); e.textContent = msg || ''; e.hidden = !msg; }

    function paintButtons() {
        [['tcMic', micOn, 'bi-mic-fill', 'bi-mic-mute-fill'], ['tcLMic', micOn, 'bi-mic-fill', 'bi-mic-mute-fill'],
         ['tcCam', camOn, 'bi-camera-video-fill', 'bi-camera-video-off-fill'], ['tcLCam', camOn, 'bi-camera-video-fill', 'bi-camera-video-off-fill']].forEach(function (x) {
            var b = $(x[0]); if (!b) return;
            b.classList.toggle('off', !x[1]);
            b.innerHTML = '<i class="bi ' + (x[1] ? x[2] : x[3]) + '"></i>';
            b.title = x[0].indexOf('Mic') > -1 ? (x[1] ? 'Tắt micro (M)' : 'Bật micro (M)') : (x[1] ? 'Tắt camera (V)' : 'Bật camera (V)');
        });
        var mine = tiles.get(C.me);
        if (mine) mine.el.classList.toggle('muted', !micOn);
    }

    /* ------------------------------------------------------------------ Thiết bị (mic / camera) ------------------------------------------------------------------ */
    function gum(c) { return navigator.mediaDevices.getUserMedia(c); }

    function paintLocalPreview() {
        var ms = new MediaStream(camTrack ? [camTrack] : []);
        var v = $('tcPrevVideo'); if (v) { v.srcObject = camTrack ? ms : null; v.play && v.play().catch(function () {}); }
        $('tcPrev').classList.toggle('novid', !camTrack);
        var t = tiles.get(C.me);
        if (t) { t.video.srcObject = camTrack ? ms : null; t.video.play && t.video.play().catch(function () {}); t.el.classList.toggle('novid', !camTrack); }
    }

    async function openDevices() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            lobbyErr(window.isSecureContext ? 'Trình duyệt này không hỗ trợ gọi thoại/video.' :
                'Trình duyệt chặn micro/camera vì trang đang chạy HTTP (không phải HTTPS).\n' +
                'Cách 1 (khuyên dùng, miễn phí): bật "SSL miễn phí" trong bảng điều khiển hosting rồi vào trang bằng https://\n' +
                'Cách 2 (Chrome/Edge, mỗi máy làm 1 lần): mở chrome://flags/#unsafely-treat-insecure-origin-as-secure → dán địa chỉ ' + location.origin + ' → chọn Enabled → Relaunch.\n' +
                'Cách 3 (Firefox): mở about:config → đặt media.devices.insecure.enabled và media.getusermedia.insecure.enabled = true.');
            return false;
        }
        var s = null;
        try { s = await gum({ audio: AUDIO_C, video: C.type === 'video' ? VIDEO_C : false }); }
        catch (e1) {
            if (C.type === 'video') {
                try { s = await gum({ audio: AUDIO_C }); camAvailable = false; lobbyErr('Không mở được camera — bạn vẫn có thể tham gia chỉ bằng tiếng.'); }
                catch (e2) { s = null; }
            }
        }
        if (!s) {
            lobbyErr('Không truy cập được micro. Hãy cho phép micro cho trang này (biểu tượng ổ khóa cạnh thanh địa chỉ) rồi bấm "Thử lại".');
            $('tcRetry').hidden = false; $('tcGo').disabled = true;
            return false;
        }
        $('tcRetry').hidden = true; $('tcGo').disabled = false;
        micTrack = s.getAudioTracks()[0] || null;
        if (micTrack) micTrack.enabled = micOn;
        var v = s.getVideoTracks()[0] || null;
        if (v) { camTrack = v; camOn = true; v.onended = function () { setCam(false); }; }
        paintLocalPreview(); paintButtons();
        return true;
    }

    function setMic(on) {
        micOn = !!on; if (micTrack) micTrack.enabled = micOn;
        paintButtons(); broadcastState();
    }

    async function setCam(on) {
        if (on) {
            if (camTrack) { camOn = true; paintButtons(); return; }
            try {
                var s = await gum({ video: VIDEO_C });
                camTrack = s.getVideoTracks()[0];
                camTrack.onended = function () { setCam(false); };
                camOn = true;
            } catch (e) { toast('Không mở được camera. Hãy kiểm tra quyền camera của trình duyệt.'); lobbyErr('Không mở được camera.'); return; }
        } else {
            if (camTrack) { camTrack.onended = null; camTrack.stop(); camTrack = null; } // tắt hẳn để đèn camera tắt
            camOn = false;
        }
        paintLocalPreview();
        peers.forEach(function (p) { try { p.vSender.replaceTrack(camTrack); } catch (e) {} });
        paintButtons(); broadcastState();
    }

    /* ------------------------------------------------------------------ Ô hình người tham gia ------------------------------------------------------------------ */
    function relayout() {
        var g = $('tcGrid'); if (!g) return;
        var n = Math.max(1, Math.min(6, g.querySelectorAll('.tc-tile').length));
        g.className = 'tc-grid n' + n;
        $('tcWait').hidden = !(joined && n === 1);
    }

    function ensureTile(uid, name) {
        var t = tiles.get(uid);
        if (t) return t;
        var el = document.createElement('div');
        el.className = 'tc-tile novid' + (uid === C.me ? ' me' : '');
        el.innerHTML = '<video autoplay playsinline' + (uid === C.me ? ' muted' : '') + '></video>' +
            '<div class="tc-ph">' + avatar(uid, name) + '</div>' +
            '<div class="tc-st"></div>' +
            '<div class="tc-nm"><i class="bi bi-mic-mute-fill mo"></i><span>' + esc(name) + (uid === C.me ? ' (Bạn)' : '') + '</span></div>';
        t = { el: el, video: el.querySelector('video'), st: el.querySelector('.tc-st') };
        if (uid === C.me) t.video.muted = true;
        // ô của mình luôn đứng cuối để khi 2 người thì ô kia chiếm màn hình
        $('tcGrid').appendChild(el);
        tiles.set(uid, t);
        if (uid !== C.me && tiles.get(C.me)) $('tcGrid').appendChild(tiles.get(C.me).el);
        relayout();
        return t;
    }

    function removeTile(uid) {
        var t = tiles.get(uid); if (!t) return;
        t.video.srcObject = null; t.el.remove(); tiles.delete(uid); relayout();
    }

    function paintTile(uid) {
        var t = tiles.get(uid), p = peers.get(uid); if (!t || !p) return;
        var showVid = p.remote.cam && p.stream.getVideoTracks().length > 0;
        t.el.classList.toggle('novid', !showVid);
        t.el.classList.toggle('muted', !p.remote.mic);
        var msg = '', bad = false;
        if (p.status === 'failed') { msg = 'Không kết nối được tới ' + (names[uid] || 'người này') + '. Nếu hai máy ở khác mạng, quản trị viên cần cấu hình máy chủ TURN (xem README).'; bad = true; }
        else if (p.status === 'disconnected') { msg = 'Đang mất kết nối…'; }
        else if (p.status !== 'connected') { msg = p.slow ? 'Chưa kết nối được… (có thể do hai máy ở khác mạng)' : 'Đang kết nối…'; bad = !!p.slow; }
        t.st.textContent = msg; t.el.classList.toggle('st', !!msg); t.el.classList.toggle('bad', bad);
    }

    /* ------------------------------------------------------------------ Phát hiện ai đang nói ------------------------------------------------------------------ */
    function watchAudio(key, stream) {
        if (!actx) return;
        try {
            unwatch(key);
            var src = actx.createMediaStreamSource(stream), an = actx.createAnalyser();
            an.fftSize = 512; src.connect(an);
            meters.set(key, { an: an, src: src, buf: new Uint8Array(an.fftSize) });
            if (!meterInt) meterInt = setInterval(tickMeters, 200);
        } catch (e) {}
    }
    function unwatch(key) { var m = meters.get(key); if (m) { try { m.src.disconnect(); } catch (e) {} meters.delete(key); } var t = tiles.get(key); if (t) t.el.classList.remove('speaking'); }
    function tickMeters() {
        meters.forEach(function (m, key) {
            m.an.getByteTimeDomainData(m.buf);
            var s = 0; for (var i = 0; i < m.buf.length; i++) { var d = (m.buf[i] - 128) / 128; s += d * d; }
            var t = tiles.get(key); if (!t) return;
            var talking = Math.sqrt(s / m.buf.length) > 0.035;
            if (key === C.me && !micOn) talking = false;
            t.el.classList.toggle('speaking', talking);
        });
    }

    /* ------------------------------------------------------------------ Kết nối ngang hàng ------------------------------------------------------------------ */
    function sendSignal(to, kind, obj) {
        sendChain = sendChain.then(function () {
            if (ended || !call) return null;
            return apiPost('signal', { call_id: call.id, to: to, kind: kind, payload: JSON.stringify(obj) });
        }).then(function (r) { if (r && r.ended) onEnded(r.error || 'Cuộc gọi đã kết thúc.'); }).catch(function () {});
    }

    function makePeer(uid, initiator, sid) {
        var pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
        var t = ensureTile(uid, names[uid] || ('#' + uid));
        var p = { uid: uid, pc: pc, initiator: initiator, sid: sid, stream: new MediaStream(), pendingIce: [], remoteSet: false,
                  remote: { mic: true, cam: false }, status: 'connecting', dc: null, ctl: false, retries: 0, iceBuf: [], iceTimer: null,
                  slow: false, slowTimer: null, discTimer: null, aSender: null, vSender: null };
        var at = pc.addTransceiver(micTrack || 'audio', { direction: 'sendrecv' });
        var vt = pc.addTransceiver(camTrack || 'video', { direction: 'sendrecv' });
        p.aSender = at.sender; p.vSender = vt.sender;

        t.video.srcObject = p.stream;
        t.video.play && t.video.play().catch(function () {});

        pc.ontrack = function (e) {
            if (p.stream.getTracks().indexOf(e.track) < 0) p.stream.addTrack(e.track);
            if (e.track.kind === 'audio') watchAudio(uid, p.stream);
            if (e.track.kind === 'video') {
                // dự phòng khi kênh điều khiển chưa mở: suy ra từ việc có/không có khung hình
                e.track.onunmute = function () { if (!p.ctl) { p.remote.cam = true; paintTile(uid); } };
                e.track.onmute = function () { if (!p.ctl) { p.remote.cam = false; paintTile(uid); } };
            }
            t.video.play && t.video.play().catch(function () {});
            paintTile(uid);
        };
        pc.onicecandidate = function (e) {
            if (!e.candidate) return;
            p.iceBuf.push(e.candidate.toJSON());
            if (!p.iceTimer) p.iceTimer = setTimeout(function () {
                p.iceTimer = null; var c = p.iceBuf.splice(0);
                if (c.length) sendSignal(uid, 'ice', { sid: p.sid, c: c });
            }, 120);
        };
        pc.onconnectionstatechange = function () {
            var st = pc.connectionState; p.status = st;
            clearTimeout(p.discTimer);
            if (st === 'connected') { clearTimeout(p.slowTimer); p.slow = false; tuneBitrate(); sendState(p); }
            else if (st === 'failed') onPeerFailed(p);
            else if (st === 'disconnected') p.discTimer = setTimeout(function () { if (pc.connectionState === 'disconnected') onPeerFailed(p); }, 8000);
            paintTile(uid);
        };
        pc.ondatachannel = function (e) { setupChannel(p, e.channel); };
        if (initiator) setupChannel(p, pc.createDataChannel('ctl'));

        p.slowTimer = setTimeout(function () { if (p.status !== 'connected') { p.slow = true; paintTile(uid); } }, 15000);
        peers.set(uid, p);
        paintTile(uid);
        return p;
    }

    function setupChannel(p, dc) {
        p.dc = dc;
        dc.onopen = function () { p.ctl = true; sendState(p); };
        dc.onclose = function () { p.ctl = false; };
        dc.onmessage = function (e) {
            var m = parseJson(e.data); if (!m || m.t !== 'state') return;
            p.remote.mic = !!m.mic; p.remote.cam = !!m.cam; paintTile(p.uid);
        };
    }
    function sendState(p) { if (p.dc && p.dc.readyState === 'open') { try { p.dc.send(JSON.stringify({ t: 'state', mic: micOn, cam: !!camTrack })); } catch (e) {} } }
    function broadcastState() { peers.forEach(sendState); }

    // Mạng P2P mesh: càng nhiều người thì mỗi luồng hình càng phải nhẹ
    function tuneBitrate() {
        var n = peers.size, max = n <= 1 ? 1200000 : (n <= 3 ? 500000 : 300000);
        peers.forEach(function (p) {
            try {
                var prm = p.vSender.getParameters();
                if (!prm.encodings || !prm.encodings.length) prm.encodings = [{}];
                prm.encodings[0].maxBitrate = max;
                p.vSender.setParameters(prm).catch(function () {});
            } catch (e) {}
        });
    }

    function destroyPeer(uid, dropTile) {
        var p = peers.get(uid); if (!p) return;
        peers.delete(uid);
        clearTimeout(p.iceTimer); clearTimeout(p.slowTimer); clearTimeout(p.discTimer);
        p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = p.pc.ondatachannel = null;
        try { if (p.dc) p.dc.close(); } catch (e) {}
        try { p.pc.close(); } catch (e) {}
        unwatch(uid);
        if (dropTile) removeTile(uid);
        else { var t = tiles.get(uid); if (t) { t.video.srcObject = null; t.el.classList.add('novid'); } }
    }

    function onPeerFailed(p) {
        if (peers.get(p.uid) !== p) return;
        if (p.initiator && p.retries < 2) {
            var r = p.retries + 1, uid = p.uid;
            destroyPeer(uid, false);
            callPeer(uid, r);
        } else { p.status = 'failed'; paintTile(p.uid); }
    }

    async function callPeer(uid, retries) {
        if (ended || uid === C.me) return;
        var p = makePeer(uid, true, rid());
        p.retries = retries || 0;
        try {
            var offer = await p.pc.createOffer();
            await p.pc.setLocalDescription(offer);
            sendSignal(uid, 'offer', { sid: p.sid, sdp: p.pc.localDescription.sdp });
        } catch (e) { console.warn('callPeer', e); p.status = 'failed'; paintTile(uid); }
    }

    async function onOffer(from, o) {
        if (!knownIds.has(from)) return;
        var ex = peers.get(from);
        if (ex && ex.pc.signalingState === 'have-local-offer' && C.me < from) return; // cả hai cùng gọi: offer của id nhỏ hơn thắng
        if (ex) destroyPeer(from, false);
        var p = makePeer(from, false, o.sid);
        await p.pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
        p.remoteSet = true; await drainIce(p);
        var ans = await p.pc.createAnswer();
        await p.pc.setLocalDescription(ans);
        sendSignal(from, 'answer', { sid: p.sid, sdp: p.pc.localDescription.sdp });
    }
    async function onAnswer(from, o) {
        var p = peers.get(from);
        if (!p || p.sid !== o.sid || p.pc.signalingState !== 'have-local-offer') return;
        await p.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp });
        p.remoteSet = true; await drainIce(p);
    }
    async function onIce(from, o) {
        var p = peers.get(from);
        if (!p || p.sid !== o.sid) return;
        (o.c || []).forEach(function (c) { p.pendingIce.push(c); });
        if (p.remoteSet) await drainIce(p);
    }
    async function drainIce(p) {
        var list = p.pendingIce.splice(0);
        for (var i = 0; i < list.length; i++) { try { await p.pc.addIceCandidate(list[i]); } catch (e) {} }
    }

    function handleSignal(s) {
        var o = parseJson(s.payload); if (!o) return null;
        if (s.kind === 'offer') return onOffer(s.from, o);
        if (s.kind === 'answer') return onAnswer(s.from, o);
        if (s.kind === 'ice') return onIce(s.from, o);
        return null;
    }
    function enqueue(s) { procChain = procChain.then(function () { return handleSignal(s); }).catch(function (e) { console.warn('signal', s.kind, e); }); }

    /* ------------------------------------------------------------------ Danh sách người trong cuộc gọi ------------------------------------------------------------------ */
    function syncPeople(list, silent) {
        var ids = new Set();
        list.forEach(function (x) { ids.add(x.id); names[x.id] = x.name; });
        list.forEach(function (x) {
            if (x.id === C.me) return;
            if (!silent && !knownIds.has(x.id) && joined) toast(x.name + ' đã tham gia cuộc gọi');
            ensureTile(x.id, x.name);
        });
        knownIds.forEach(function (id) { if (!silent && !ids.has(id) && id !== C.me && names[id]) toast(names[id] + ' đã rời cuộc gọi'); });
        peers.forEach(function (p, id) { if (!ids.has(id)) destroyPeer(id, true); });
        tiles.forEach(function (t, id) { if (id !== C.me && !ids.has(id)) removeTile(id); });
        knownIds = ids;
        $('tcCount').textContent = ids.size + ' người';
        relayout();
        if (ids.size > 1) Ring.stop();
    }


    /* ------------------------------------------------------------------ Dự phòng: tiếng qua máy chủ PHP ------------------------------------------------------------------ */
    // Khi hai máy không nối trực tiếp được (khác mạng, không có TURN), tiếng thoại được nén μ-law 8 kHz, gửi từng mẩu ~0,5 giây
    // qua cuocgoi.php và phát lại ở máy kia. Trễ khoảng 1–2 giây, không có hình, tốn lượt truy cập hosting.
    var Relay = (function () {
        var RATE = 8000, CHUNK = 4000;
        var sending = false, proc = null, src = null, mute = null, out = [], pos = 0, sum = 0, cnt = 0, pending = 0;
        var polling = false, lastId = 0, timer = null, nextAt = {}, notified = false;

        function enc(x) {
            var s = Math.round(Math.max(-1, Math.min(1, x)) * 32767), sign = s < 0 ? 0x80 : 0;
            if (s < 0) s = -s; if (s > 32635) s = 32635; s += 132;
            var e = 7; for (var m = 0x4000; (s & m) === 0 && e > 0; m >>= 1) e--;
            return (~(sign | (e << 4) | ((s >> (e + 3)) & 0x0F))) & 0xFF;
        }
        function dec(u) { u = (~u) & 0xFF; var sg = u & 0x80, e = (u >> 4) & 7, m = u & 0x0F; var s = (((m << 3) + 132) << e) - 132; return (sg ? -s : s) / 32768; }

        function flush() {
            var n = out.length; if (n < CHUNK) return;
            var bytes = new Uint8Array(n); for (var i = 0; i < n; i++) bytes[i] = enc(out[i]);
            out = [];
            if (pending >= 3 || !call) return; // máy chủ chậm: bỏ mẩu cũ thay vì dồn ứ
            var bin = ''; for (var j = 0; j < n; j += 2048) bin += String.fromCharCode.apply(null, bytes.subarray(j, j + 2048));
            pending++;
            apiPost('audio', { call_id: call.id, data: btoa(bin) }).then(function (r) { if (r && r.ended) onEnded('Cuộc gọi đã kết thúc.'); }).catch(function () {}).then(function () { pending--; });
        }

        function startSend() {
            if (sending || !actx || !micTrack) return;
            try {
                var ratio = actx.sampleRate / RATE;
                src = actx.createMediaStreamSource(new MediaStream([micTrack]));
                proc = actx.createScriptProcessor(4096, 1, 1);
                mute = actx.createGain(); mute.gain.value = 0;
                proc.onaudioprocess = function (e) {
                    if (!micOn) { out = []; pos = sum = cnt = 0; return; }
                    var d = e.inputBuffer.getChannelData(0);
                    for (var i = 0; i < d.length; i++) {
                        sum += d[i]; cnt++; pos += 1;
                        if (pos >= ratio) { out.push(sum / cnt); sum = 0; cnt = 0; pos -= ratio; }
                    }
                    flush();
                };
                src.connect(proc); proc.connect(mute); mute.connect(actx.destination);
                sending = true;
            } catch (e) { console.warn('relay send', e); }
        }
        function stopSend() {
            if (!sending) return; sending = false;
            try { proc.onaudioprocess = null; src.disconnect(); proc.disconnect(); mute.disconnect(); } catch (e) {}
            proc = src = mute = null; out = [];
        }

        function play(f, b64) {
            var p = peers.get(f);
            if (p && p.status === 'connected') return; // đã nối trực tiếp: dùng đường trực tiếp, không phát hai lần
            if (!actx) return;
            var bin; try { bin = atob(b64); } catch (e) { return; }
            var n = bin.length, buf = actx.createBuffer(1, n, RATE), ch = buf.getChannelData(0);
            for (var i = 0; i < n; i++) ch[i] = dec(bin.charCodeAt(i));
            var s = actx.createBufferSource(); s.buffer = buf; s.connect(actx.destination);
            var now = actx.currentTime, at = nextAt[f] || 0;
            if (at < now + 0.05 || at > now + 2.5) at = now + 0.6; // đệm chống giật; lệch quá thì bắt kịp lại
            s.start(at); nextAt[f] = at + buf.duration;
        }

        function loop() {
            if (!polling || ended || !call) return;
            apiGet('audio', { call_id: call.id, after: lastId }).then(function (r) {
                if (!polling || ended) return;
                if (r && r.ok) {
                    if (r.ended) return;
                    if (r.last > lastId) lastId = r.last;
                    if (lastId === 0) lastId = 0;
                    (r.chunks || []).forEach(function (c) { play(c.f, c.d); });
                }
            }).catch(function () {}).then(function () { if (polling && !ended) timer = setTimeout(loop, 400); });
        }
        function startPoll() { if (polling) return; polling = true; lastId = 0; nextAt = {}; clearTimeout(timer); loop(); }
        function stopPoll() { polling = false; clearTimeout(timer); }

        return {
            // need: máy này có người không nối trực tiếp được; serverHas: máy chủ báo có người đang gửi tiếng qua nó
            update: function (need, serverHas) {
                if (need) startSend(); else stopSend();
                if (need || serverHas) startPoll(); else stopPoll();
                if ((need || serverHas) && !notified) { notified = true; toast('Một số người chưa nối trực tiếp được: tiếng đang đi qua máy chủ (trễ 1–2 giây, không có hình).', 6000); }
            },
            stop: function () { stopSend(); stopPoll(); }
        };
    })();

    function relayNeeded() {
        var need = false;
        peers.forEach(function (p) { if (p.status === 'failed' || (p.slow && p.status !== 'connected')) need = true; });
        return need;
    }

    /* ------------------------------------------------------------------ Vòng hỏi máy chủ ------------------------------------------------------------------ */
    async function poll() {
        if (ended || !call) return;
        var r = await apiGet('poll', { call_id: call.id, after: after });
        if (ended) return;
        if (r && r.ok) {
            failCount = 0;
            if (r.ended) {
                return onEnded(r.other_device ? 'Bạn đã tham gia cuộc gọi này ở một thiết bị / cửa sổ khác.' : (r.dropped ? 'Bạn đã mất kết nối với cuộc gọi.' : 'Cuộc gọi đã kết thúc.'));
            }
            syncPeople(r.people || []);
            Relay.update(relayNeeded(), !!r.relay);
            (r.signals || []).forEach(function (s) { after = Math.max(after, s.id); enqueue(s); });
        } else if (++failCount >= 10) {
            return onEnded('Mất kết nối tới máy chủ.');
        }
        var busy = false; peers.forEach(function (p) { if (p.status !== 'connected') busy = true; });
        pollTimer = setTimeout(poll, busy ? 600 : 1500);
    }

    /* ------------------------------------------------------------------ Tham gia / rời ------------------------------------------------------------------ */
    async function joinNow() {
        if (joined || !micTrack) return;
        $('tcGo').disabled = true; lobbyErr('');
        try { actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; }
        var r = C.callId ? await apiPost('join', { call_id: C.callId }) : await apiPost('start', { team_id: C.teamId, type: C.type });
        if (!r || !r.ok) { lobbyErr((r && r.error) || 'Không tham gia được cuộc gọi.'); $('tcGo').disabled = false; return; }
        call = r.call; if (r.ice && r.ice.length) ICE = r.ice;
        joined = true; joinedAt = Date.now();
        $('tcLobby').hidden = true; $('tcStage').hidden = false;
        var me = ensureTile(C.me, C.meName);
        paintLocalPreview(); paintButtons();
        watchAudio(C.me, new MediaStream([micTrack]));
        syncPeople(r.people || [], true);
        (r.people || []).forEach(function (x) { if (x.id !== C.me) callPeer(x.id, 0); });
        if ((r.people || []).length <= 1) Ring.start('back');
        timerInt = setInterval(function () {
            var s = Math.floor((Date.now() - joinedAt) / 1000);
            $('tcTimer').textContent = ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2);
        }, 1000);
        keepAwake();
        poll();
    }

    function keepAwake() { try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; }).catch(function () {}); } catch (e) {} }

    function cleanupLocal() {
        ended = true; Relay.stop(); clearTimeout(pollTimer); clearInterval(timerInt); clearInterval(meterInt); Ring.stop();
        Array.from(peers.keys()).forEach(function (id) { destroyPeer(id, false); });
        [micTrack, camTrack].forEach(function (t) { try { t && t.stop(); } catch (e) {} });
        micTrack = camTrack = null;
        try { wakeLock && wakeLock.release(); } catch (e) {}
        try { actx && actx.close(); } catch (e) {}
    }

    function showEnd(msg) {
        var e = $('tcEnd'); e.hidden = false; $('tcEndMsg').textContent = msg;
    }

    function onEnded(msg) {
        if (leaving) return;
        leaving = true; cleanupLocal(); showEnd(msg || 'Cuộc gọi đã kết thúc.');
    }

    async function hangUp() {
        if (leaving) return;
        leaving = true;
        var id = call && call.id;
        cleanupLocal();
        showEnd('Bạn đã rời cuộc gọi.');
        if (id) { try { await Promise.race([apiPost('leave', { call_id: id }), new Promise(function (r) { setTimeout(r, 2500); })]); } catch (e) {} }
        setTimeout(closeWindow, 700);
    }

    function closeWindow() {
        try { window.close(); } catch (e) {}
        setTimeout(function () { if (!window.closed) location.href = C.back; }, 300);
    }

    // Đóng cửa sổ đột ngột: báo rời nếu trình duyệt cho phép (nếu không, máy chủ tự dọn sau ~25 giây)
    window.addEventListener('pagehide', function () {
        if (call && joined && !leaving) {
            try { navigator.sendBeacon(C.api, new URLSearchParams({ call_api: '1', act: 'leave', csrf_token: C.csrf, client: CLIENT, call_id: call.id })); } catch (e) {}
        }
    });

    /* ------------------------------------------------------------------ Chuông chờ (tự tạo bằng WebAudio, không dùng tệp âm thanh) ------------------------------------------------------------------ */
    var Ring = (function () {
        var ctx = null, timer = null;
        function beep(freq, at, dur, vol) {
            var o = ctx.createOscillator(), g = ctx.createGain();
            o.type = 'sine'; o.frequency.value = freq;
            g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
            o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + dur + 0.05);
        }
        function play() { var t = ctx.currentTime + 0.02; beep(440, t, 0.4, 0.05); beep(440, t + 0.6, 0.4, 0.05); }
        return {
            start: function () { if (timer || !actx) return; ctx = actx; play(); timer = setInterval(function () { if (ctx.state === 'closed') return Ring.stop(); play(); }, 3200); },
            stop: function () { clearInterval(timer); timer = null; }
        };
    })();

    /* ------------------------------------------------------------------ Khởi động ------------------------------------------------------------------ */
    function init() {
        $('tcMic').addEventListener('click', function () { setMic(!micOn); });
        $('tcLMic').addEventListener('click', function () { setMic(!micOn); });
        $('tcCam').addEventListener('click', function () { setCam(!camOn); });
        $('tcLCam').addEventListener('click', function () { setCam(!camOn); });
        $('tcHang').addEventListener('click', hangUp);
        $('tcGo').addEventListener('click', joinNow);
        $('tcCancel').addEventListener('click', function () { cleanupLocal(); closeWindow(); });
        $('tcRetry').addEventListener('click', function () { lobbyErr(''); openDevices(); });
        $('tcEndClose').addEventListener('click', closeWindow);
        document.addEventListener('keydown', function (e) {
            if (e.target && /input|textarea/i.test(e.target.tagName)) return;
            if (e.key === 'm' || e.key === 'M') setMic(!micOn);
            if ((e.key === 'v' || e.key === 'V') && (joined || !$('tcLobby').hidden)) setCam(!camOn);
        });
        document.addEventListener('visibilitychange', function () { if (!document.hidden && joined && !wakeLock) keepAwake(); });
        paintButtons();
        openDevices();
    }
    init();
})();
