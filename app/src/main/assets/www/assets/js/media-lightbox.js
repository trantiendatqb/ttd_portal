/* Lightbox: TTDLightbox.init({items:[...], hitUrl: id => url}); TTDLightbox.open(index) */
(function () {
    var items = [], idx = 0, hitUrl = null, playerUrl = null, popBtn, root, stage, titleEl, metaEl, descEl, countEl, dlBtn, shareBtn, lastFocus;

    function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

    function build() {
        if (root) return;
        root = el('div', 'mlb'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Xem media');
        var top = el('div', 'mlb-top');
        countEl = el('span', 'mlb-count');
        var tools = el('div', 'mlb-tools');
        shareBtn = el('button', 'mlb-btn', '<i class="bi bi-link-45deg"></i><span class="lbl">Sao chép liên kết</span>'); shareBtn.type = 'button';
        popBtn = el('button', 'mlb-btn', '<i class="bi bi-pip"></i><span class="lbl">Cửa sổ nhỏ</span>'); popBtn.type = 'button';
        popBtn.title = 'Mở trình phát nhỏ để vừa nghe/xem vừa làm việc';
        dlBtn = el('a', 'mlb-btn', '<i class="bi bi-download"></i><span class="lbl">Tải về</span>');
        var close = el('button', 'mlb-btn', '<i class="bi bi-x-lg"></i>'); close.type = 'button'; close.setAttribute('aria-label', 'Đóng');
        tools.append(popBtn, shareBtn, dlBtn, close); top.append(countEl, tools);
        stage = el('div', 'mlb-stage');
        var prev = el('button', 'mlb-btn mlb-nav mlb-prev', '<i class="bi bi-chevron-left"></i>'); prev.type = 'button'; prev.setAttribute('aria-label', 'Trước');
        var next = el('button', 'mlb-btn mlb-nav mlb-next', '<i class="bi bi-chevron-right"></i>'); next.type = 'button'; next.setAttribute('aria-label', 'Sau');
        var info = el('div', 'mlb-info'); titleEl = el('h2', 'mlb-title'); metaEl = el('div', 'mlb-meta'); descEl = el('p', 'mlb-desc');
        info.append(titleEl, metaEl, descEl);
        root.append(top, stage, prev, next, info); document.body.appendChild(root);
        close.onclick = closeLb; prev.onclick = function () { go(-1); }; next.onclick = function () { go(1); };
        root.addEventListener('click', function (e) { if (e.target === stage) closeLb(); });
        popBtn.onclick = function () { var it = items[idx]; closeLb(); openPlayer(videoIds(), it.id); };
        shareBtn.onclick = function () {
            var it = items[idx], u = new URL(location.href); u.hash = ''; u.searchParams.set('bai', it.id);
            var done = function () { shareBtn.querySelector('.lbl').textContent = 'Đã sao chép'; setTimeout(function () { shareBtn.querySelector('.lbl').textContent = 'Sao chép liên kết'; }, 1600); };
            if (navigator.clipboard) navigator.clipboard.writeText(u.toString()).then(done); else { prompt('Sao chép liên kết:', u.toString()); }
        };
        document.addEventListener('keydown', function (e) {
            if (!root.classList.contains('open')) return;
            if (e.key === 'Escape') closeLb(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1);
        });
    }

    function render() {
        var it = items[idx]; stage.innerHTML = '';
        if (it.kind === 'image') { var im = el('img'); im.src = it.src; im.alt = it.title; stage.appendChild(im); }
        else if (it.kind === 'video') { var v = el('video'); v.src = it.src; v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = 'auto';
            v.addEventListener('error', function () { var m = el('div', 'mlb-err'); m.textContent = 'Không phát được video này (định dạng trình duyệt không hỗ trợ hoặc máy chủ chặn truyền video). Thử nút Tải về để xem trên máy.'; stage.appendChild(m); });
            stage.appendChild(v); }
        else { var f = el('iframe'); f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(it.yt) + '?autoplay=1&rel=0&playsinline=1'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.title = it.title; stage.appendChild(f); }
        titleEl.textContent = it.title;
        metaEl.textContent = [it.album, it.date, it.size, it.views + ' lượt xem'].filter(Boolean).join('  |  ');
        descEl.textContent = it.desc || ''; descEl.style.display = it.desc ? '' : 'none';
        countEl.textContent = (idx + 1) + ' / ' + items.length;
        popBtn.style.display = (playerUrl && it.kind !== 'image') ? '' : 'none';
        var dlLbl = dlBtn.querySelector('.lbl');
        if (it.kind === 'embed' && it.yt) {
            dlBtn.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(it.yt); dlBtn.target = '_blank'; dlBtn.rel = 'noopener';
            dlBtn.removeAttribute('download'); dlLbl.textContent = 'Mở trên YouTube'; dlBtn.querySelector('i').className = 'bi bi-youtube'; dlBtn.style.display = '';
        } else if (it.dl) {
            dlBtn.href = it.dl; dlBtn.removeAttribute('target'); dlLbl.textContent = 'Tải về'; dlBtn.querySelector('i').className = 'bi bi-download'; dlBtn.style.display = '';
        } else { dlBtn.style.display = 'none'; }
        if (hitUrl) { try { fetch(hitUrl(it.id), { method: 'POST', credentials: 'same-origin' }); } catch (e) {} }
        history.replaceState(null, '', (function () { var u = new URL(location.href); u.searchParams.set('bai', it.id); return u; })());
    }
    function go(d) { stage.innerHTML = ''; idx = (idx + d + items.length) % items.length; render(); }
    function openLb(i) { build(); lastFocus = document.activeElement; idx = i; render(); root.classList.add('open'); document.body.style.overflow = 'hidden'; shareBtn.focus(); }
    function closeLb() { root.classList.remove('open'); stage.innerHTML = ''; document.body.style.overflow = ''; var u = new URL(location.href); u.searchParams.delete('bai'); history.replaceState(null, '', u); if (lastFocus) lastFocus.focus(); }

    function videoIds() { return items.filter(function (i) { return i.kind !== 'image'; }).map(function (i) { return i.id; }); }
    function openPlayer(ids, startId) {
        if (!playerUrl) return;
        if (!ids || !ids.length) { alert('Không có video nào để phát trong danh sách này.'); return; }
        var u = playerUrl + '?dsma=' + ids.join(',') + (startId ? '&batdau=' + startId : '');
        var w = 440, h = 690, left = Math.max(0, (screen.availWidth || 1200) - w - 24), top = 40;
        var win = window.open(u, 'ttd_media_player', 'popup=yes,width=' + w + ',height=' + h + ',left=' + left + ',top=' + top);
        if (!win) { alert('Trình duyệt đã chặn cửa sổ bật lên. Hãy cho phép cửa sổ bật lên cho trang này rồi thử lại.'); return; }
        win.focus();
    }

    window.TTDLightbox = {
        playAll: function () { openPlayer(videoIds(), 0); },
        hasVideo: function () { return videoIds().length > 0; },
        init: function (o) {
            items = o.items || []; hitUrl = o.hitUrl || null; playerUrl = o.playerUrl || null;
            var v = parseInt(new URL(location.href).searchParams.get('bai'), 10);
            if (v) { for (var i = 0; i < items.length; i++) if (items[i].id === v) { openLb(i); break; } }
        },
        open: openLb
    };
})();
