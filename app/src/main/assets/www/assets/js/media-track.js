/* Theo dõi người đang xem Media: gửi nhịp mỗi 20 giây khi tab đang hiển thị. window.TTD_TRACK = {url}; TTD_TRACK_ITEM = {id, t} */
(function () {
    var cfg = window.TTD_TRACK;
    if (!cfg || !cfg.url) return;
    function ping() {
        if (document.hidden) return;
        var cur = window.TTD_TRACK_ITEM, item = (cur && Date.now() - cur.t < 90000) ? cur.id : '';
        var body = new URLSearchParams({ p: (location.pathname.split('/').pop() || '') + location.search.slice(0, 30), item: item });
        try { fetch(cfg.url, { method: 'POST', body: body, credentials: 'same-origin', keepalive: true }); } catch (e) {}
    }
    ping();
    setInterval(ping, 20000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) ping(); });
})();
