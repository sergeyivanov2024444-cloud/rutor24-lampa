/* Live TV row for the personal Lampa home page. */
(function () {
    'use strict';
    var base = 'https://sergeyivanov2024444-cloud.github.io/rutor24-lampa/';
    var cache, pending;
    function install(L) {
        if (window.__personalLiveTV || !L.ContentRows || !L.Api || !L.Activity || !L.Listener) return;
        window.__personalLiveTV = true;
        var now = function () { return Date.now(); };
        function load(done) {
            function finish(data) {
                var items = (data && data.channels || []).map(function (channel) {
                    var current = (channel.programmes || []).find(function (p) { return p.start <= now() && p.end > now(); });
                    if (!current) return null;
                    return {title: current.title, name: current.title, original_title: current.title,
                        img: channel.logo, liveChannel: channel, liveProgramme: current};
                }).filter(Boolean);
                done({title: 'Сейчас в эфире', liveTvRow: true, source: 'tmdb', results: items, total_pages: 1});
            }
            if (cache && now() - cache.at < 5 * 60000) return finish(cache.data);
            if (!pending) pending = fetch(base + 'live-tv.json', {cache: 'no-store'}).then(function (response) {
                if (!response.ok) throw Error('TV guide unavailable');
                return response.json();
            }).then(function (data) {
                cache = {at: now(), data: data}; pending = null; return data;
            }).catch(function () { pending = null; return cache && cache.data; });
            pending.then(finish);
        }
        L.ContentRows.add({name: 'personal_live_tv', title: 'Сейчас в эфире', screen: 'main', index: 1,
            call: function () { return [load]; }});
        var main = L.Api.main;
        L.Api.main = function (params, complete, empty) {
            if (!params || params.component !== 'main' || typeof complete !== 'function') return main.apply(this, arguments);
            return main.call(this, params, function (rows) {
                var context = this;
                if ((rows || []).some(function (row) { return row && row.liveTvRow; })) return complete.call(context, rows);
                load(function (live) {
                    var out = (rows || []).slice();
                    if (live.results.length) out.splice(Math.min(1, out.length), 0, live);
                    complete.call(context, out);
                });
            }, empty);
        };
        var css = document.createElement('style');
        css.textContent = '.personal-live-card{width:20em!important}.personal-live-card .card__view{overflow:hidden;padding-bottom:56.25%!important}.personal-live-card .card__img{object-fit:contain;padding:16%;background:linear-gradient(140deg,#27313c,#101721)}.personal-live-has-art .card__img{object-fit:cover;padding:0}.personal-live-mark{position:absolute;left:0;right:0;bottom:0;padding:.55em;background:linear-gradient(transparent,rgba(0,0,0,.95));color:white;z-index:3;font-size:.8em}.personal-live-logo{max-width:5.5em;height:1.6em;object-fit:contain;object-position:left center;display:block;margin-bottom:.3em}.personal-live-channel{font-weight:bold}.personal-live-progress{height:.22em;background:#ffffff55;margin-top:.4em;border-radius:1em}.personal-live-progress i{height:100%;display:block;background:#ff354b;border-radius:1em}';
        document.head.appendChild(css);
        function decorate(line, row) {
            if (!row || !row.liveTvRow || !line || !line.use) return;
            line.use({onInstance: function (card, data) {
                if (!data.liveChannel) return;
                card.use({
                    onlyEnter: function () { L.Player.play({url: data.liveChannel.stream, title: data.liveChannel.name, iptv: true}); },
                    onCreate: function () {
                        var root = this.render(true), view = root.querySelector('.card__view');
                        if (!view) return;
                        root.classList.add('personal-live-card');
                        var overlay = document.createElement('div'); overlay.className = 'personal-live-mark';
                        var logo = document.createElement('img'); logo.className = 'personal-live-logo'; logo.src = data.liveChannel.logo;
                        var label = document.createElement('div'); label.className = 'personal-live-channel'; label.textContent = data.liveChannel.name;
                        var bar = document.createElement('div'); bar.className = 'personal-live-progress';
                        var fill = document.createElement('i'); fill.style.width = Math.max(0, Math.min(100, (now() - data.liveProgramme.start) * 100 / (data.liveProgramme.end - data.liveProgramme.start))) + '%';
                        bar.appendChild(fill); overlay.appendChild(logo); overlay.appendChild(label); overlay.appendChild(bar); view.appendChild(overlay);
                        function artwork(title) {
                            var tmdb = L.Api.sources && L.Api.sources.tmdb;
                            if (!tmdb || !L.Api.img) return;
                            var clean = title.replace(/\s*[.(].*$/, '').trim();
                            if (clean.length < 4 || !/(?:фильм|сериал|мультфильм|х\s*\/\s*ф|т\s*\/\s*с)/i.test(title)) return;
                            tmdb.get('search/multi?query=' + encodeURIComponent(clean), {}, function (answer) {
                                var hit = (answer.results || []).find(function (x) {
                                    var candidate = String(x.title || x.name || '').toLocaleLowerCase().trim();
                                    return candidate === clean.toLocaleLowerCase() && (x.backdrop_path || x.poster_path);
                                });
                                var image = root.querySelector('.card__img');
                                if (hit && image && data.liveProgramme.title === title) { image.src = L.Api.img(hit.backdrop_path || hit.poster_path, 'w780'); root.classList.add('personal-live-has-art'); }
                            }, function () {});
                        }
                        artwork(data.liveProgramme.title);
                        var timer = setInterval(function () {
                            if (!root.isConnected) { clearInterval(timer); return; }
                            load(function (fresh) {
                                var next = fresh.results.find(function (item) { return item.liveChannel.name === data.liveChannel.name; });
                                if (!next) return;
                                if (next.liveProgramme.title !== data.liveProgramme.title) {
                                    data.liveProgramme = next.liveProgramme;
                                    var title = root.querySelector('.card__title'); if (title) title.textContent = next.liveProgramme.title;
                                    artwork(next.liveProgramme.title);
                                }
                                fill.style.width = Math.max(0, Math.min(100, (now() - data.liveProgramme.start) * 100 / (data.liveProgramme.end - data.liveProgramme.start))) + '%';
                            });
                        }, 60000);
                    }
                });
            }});
        }
        L.Listener.follow('activity', function (event) {
            if (event.type === 'init' && event.object && event.object.component === 'main' && event.object.activity && event.object.activity.component)
                event.object.activity.component.use({onInstance: decorate});
        });
        if (L.Activity.active && L.Activity.replace) {
            var active = L.Activity.active();
            if (active && active.component === 'main') setTimeout(function () {
                if (L.Activity.active() === active) L.Activity.replace();
            }, 0);
        }
    }
    function ready() { if (window.Lampa && window.Lampa.Api && window.Lampa.Player) { install(window.Lampa); return !!window.__personalLiveTV; } return false; }
    if (!ready()) { var tries = 0, timer = setInterval(function () { if (ready() || ++tries >= 40) clearInterval(timer); }, 250); }
})();
