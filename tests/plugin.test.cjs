const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../site/plugin.js'), 'utf8');

function setup(options = {}) {
    const state = {pages: [], calls: []};
    const hooks = {};
    const testApi = {};
    const doc = {
        currentScript: {src: 'https://example.test/plugin.js'},
        head: {appendChild() {}},
        createElement() { return {}; }
    };
    const raw = JSON.parse(readFileSync(require.resolve('../site/rating.json'), 'utf8'));
    raw.rows = raw.rows.filter((row, index) =>
        index === 0 || (row.id !== "1114973" && row.id !== options.first?.id));
    raw.rows.forEach((row, index) => { row.rank = index + 1; });
    const candidate = raw.rows[0];
    raw.rows[0] = {...candidate, id: '1114973', magnet: 'magnet:?xt=urn:btih:' + 'a'.repeat(40), category: '/nashi_seriali',
        cover: '', coverKinopoisk: '', cachedCover: '',
        title: 'Всё ещё женщина [01-04 из 04] (2026) WEB-DLRip 1080p'};
    if (options.first) Object.assign(raw.rows[0], options.first);
    const clock = Date.parse(raw.fetchedAt) + 1000;
    class FixedDate extends Date { static now() { return clock; } }
    const win = {
        __RUTOR24_TEST__: testApi,
        localStorage: {getItem() { return null; }, setItem() {}},
        ...options.window
    };
    function jquery(el) {
        return Object.assign(el, {
            append() {},
            on(name, cb) { this[name] = cb; }
        });
    }
    class Xhr {
        open() {}
        send() { this.status = 200; this.responseText = JSON.stringify(raw); this.onload(); }
    }
    const scheduled = [];
    const runTimeout = options.fakeTime ? (cb, ms) => {
        const timer = {cb, ms, cleared: false};
        scheduled.push(timer);
        return timer;
    } : setTimeout;
    const cancelTimeout = options.fakeTime ? timer => { timer.cleared = true; } : clearTimeout;
    vm.runInNewContext(source, {document: doc, window: win, $: jquery, XMLHttpRequest: Xhr,
        Date: FixedDate, URL, URLSearchParams, setTimeout: runTimeout, clearTimeout: cancelTimeout});
    const lampa = {
        Activity: {active: () => state.pages.at(-1), push: page => state.pages.push(page)},
        Listener: {follow(name, cb) { hooks[name] = cb; }},
        Api: {sources: {tmdb: {
            img(path) { return 'https://example.test' + path; },
            get: options.get || ((_method, _params, ok) => ok({results: []}))
        }}},
        Torrent: {start(...args) { state.calls.push(args); }},
        Component: {add() {}},
        Menu: {addButton() {}}
    };
    testApi.api.register(lampa);
    return {state, hooks, api: testApi.api, home: win.Rutor24Home, lampa, scheduled, raw};
}

test('release versions share one Full identity but each button opens its own release', () => {
    const {state, hooks, home} = setup();
    const card = {id: 94947, media_type: 'tv', name: 'Полярный'};
    const first = {row: {id: '1114839', rank: 6, magnet: 'magnet:?first'}, card};
    const second = {row: {id: '1114845', rank: 16, magnet: 'magnet:?second'}, card};
    for (const entry of [first, second]) {
        home.openEntry(entry);
        const full = state.pages.at(-1);
        assert.equal(full.id, 94947);
        assert.equal(full.method, 'tv');
        let button;
        const buttons = {length: 1, first() { return this; }, find() { return {length: +!!button}; },
            append(el) { button = el; }};
        hooks.full({type: 'complite', object: {...full}, body: {find: () => buttons}});
        assert.equal(button, undefined);
        hooks.full({type: 'complite', object: full, body: {find: () => buttons}});
        button['hover:enter']();
        const release = state.pages.at(-1);
        assert.equal(release.row.magnet, entry.row.magnet);
        assert.equal(release.fromFull, true);
    }
    assert.equal(state.calls.length, 0);
    state.pages.pop();
    home.openEntry({row: {id: '1114973', rank: 9}});
    assert.equal(state.pages.at(-1).row.id, '1114973');
});

test('series type and similar results do not select a homonymous work', () => {
    const {api} = setup();
    const tv = api.describe('Остров сокровищ [S01] (2026) WEB-DL 1080p');
    assert.equal(api.pickMatch([{id: 1, media_type: 'movie', title: 'Остров сокровищ',
        release_date: '2026-01-01'}], tv), null);
    const movie = api.describe('Одно имя (2026) BDRip 1080p');
    assert.equal(api.pickMatch([2025, 2026].map(id => ({id, media_type: 'movie', title: 'Одно имя',
        release_date: id + '-01-01'})), movie), null);
});

test('a prepared cover is shown immediately and survives delayed TMDB metadata', async () => {
    let resolveSearch;
    const cover = 'https://i129.fastpic.org/big/2026/1202/32/dace7633946f.jpg';
    const {home} = setup({fakeTime: true, first: {cover}, get(method, params, ok) {
        assert.equal(method, 'search/tv');
        assert.match(decodeURIComponent(params.query), /Всё ещё женщина/);
        resolveSearch = ok;
    }});
    const [card] = await home.cards(1, 0);
    assert.equal(card.poster, cover);
    const entry = card.rt24Entry;
    assert.equal(entry.card, undefined);
    resolveSearch({results: [{id: 4242, name: 'Всё ещё женщина', original_name: 'Всё ещё женщина',
        first_air_date: '2026-11-17', poster_path: '/correct.jpg'}]});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(card.rt24Entry, entry);
    assert.equal(card.poster, cover);
    assert.equal(entry.row.id, '1114973');
    assert.equal(card.poster_path, '/correct.jpg');
    assert.equal(entry.card.id, 4242);
});

test('a release with no trusted artwork has a title and year without waiting for TMDB', async () => {
    const {home} = setup({fakeTime: true, first: {
        id: '99888771', title: 'Одесса & море [S01] (2022) WEB-DL 1080p',
        cover: 'https://unrelated.example/fake.jpg'
    }, get() {}});
    const [card] = await home.cards(1, 0);
    assert.match(card.poster, /^data:image\/svg\+xml/);
    const svg = decodeURIComponent(card.poster.split(',')[1]);
    assert.match(svg, /Одесса &amp; море/);
    assert.match(svg, /2022/);
});

test('confirmed Odessa releases use the same verified poster before their release-host link', async () => {
    const cover = 'https://st.kp.yandex.net/images/film_iphone/iphone360_4853493.jpg';
    for (const id of ['1116870', '1116871', '1116894']) {
        const {home} = setup({fakeTime: true, first: {
            id, title: 'Одесса [S01] (2022) WEB-DL 1080p',
            cover: 'https://lostpix.com/img/2026-11/30/smzvt72uhgc1x1rck6dxopl4m.jpg'
        }, get() {}});
        const [card] = await home.cards(1, 0);
        assert.equal(card.poster, cover);
    }
});

test('a failed release image falls back to the Kinopoisk ID on that release before TMDB', async () => {
    const cover = 'https://lostpix.com/img/2026-11/12/mzla9dhclbd8kjep0fvcj6act.jpg';
    const {api, home} = setup({fakeTime: true, first: {id: '1114154', cover, coverKinopoisk: '12643436'}, get() {}});
    const [card] = await home.cards(1, 0);
    const entry = card.rt24Entry;
    entry.tmdbPoster = 'https://example.test/tmdb.jpg';
    assert.equal(api.nextReleasePoster(entry), cover);
    entry.failedPosters.add(cover);
    assert.equal(api.nextReleasePoster(entry), 'https://st.kp.yandex.net/images/film_iphone/iphone360_12643436.jpg');
    entry.failedPosters.add(entry.releaseBackup);
    assert.equal(api.nextReleasePoster(entry), entry.tmdbPoster);
});

test('a verified catalog match is available when the release has no Kinopoisk link', async () => {
    const cover = 'https://lostpix.com/img/2026-11/30/1olz2dhtcmu9bc7bucw02dfcq.jpg';
    const {api, home} = setup({fakeTime: true, first: {id: '1116979', cover}, get() {}});
    const [card] = await home.cards(1, 0);
    assert.equal(card.poster, cover);
    card.rt24Entry.failedPosters.add(cover);
    assert.equal(api.nextReleasePoster(card.rt24Entry),
        'https://st.kp.yandex.net/images/film_iphone/iphone360_15352505.jpg');
});

test('a verified thumbnail is pinned to its release and can be reopened without fetching again', async () => {
    const cachedCover = '1116979-0123456789abcdef.jpg';
    const url = 'https://example.test/posters/' + cachedCover;
    const records = new Map();
    const store = {
        async match(key) { return records.get(key); },
        async put(key, value) { records.set(key, value); },
        async keys() { return [...records.keys()]; }
    };
    const blob = {size: 100};
    const response = {ok: true, headers: {get: () => 'image/jpeg'},
        clone: () => response, async blob() { return blob; }};
    let requests = 0;
    const window = {
        caches: {async open() { return store; }},
        async fetch() { requests++; return response; },
        FileReader: class {
            readAsDataURL(value) {
                assert.equal(value, blob);
                this.result = 'data:image/jpeg;base64,abc';
                this.onload();
            }
        }
    };
    const options = {fakeTime: true, first: {id: '1116979', cachedCover}, get() {}, window};
    const first = setup(options);
    const [card] = await first.home.cards(1, 0);
    assert.equal(card.poster, url);
    assert.equal(await first.api.cachedPosterData(url), 'data:image/jpeg;base64,abc');
    const restarted = setup(options);
    assert.equal(await restarted.api.cachedPosterData(url), 'data:image/jpeg;base64,abc');
    assert.equal(requests, 1);
    const unrelated = setup({...options, first: {id: '1116978', cachedCover}});
    assert.notEqual((await unrelated.home.cards(1, 0))[0].poster, url);
});

test('quality badges use only the individual release and keep explicit HDR formats distinct', async () => {
    const {api, home} = setup({fakeTime: true, first: {
        title: 'Любыми средствами (2026) UHD WEB-DL 2160p | 4K | HDR10+ | Dolby Vision P8'
    }, get() {}});
    const [card] = await home.cards(1, 0);
    assert.deepEqual(Array.from(card.rt24Entry.row.badges), ['4K', 'HDR10+', 'DV']);
    assert.match(card.rt24Entry.row.quality, /Dolby Vision P8/);
    const badges = title => Array.from(api.describe(title).badges);
    assert.deepEqual(badges('Айда! [S01] (2026) WEBRip 2160p | 4K | SDR'), ['4K', 'SDR']);
    assert.deepEqual(badges('Фильм (2026) HDRip | Dolby Atmos'), ['HDRIP']);
    assert.deepEqual(badges('Сериал [S01] (2026) WEB-DL 1080р'), ['1080p']);
    assert.deepEqual(badges('Dolby Vision (2026)'), []);
    assert.deepEqual(badges('Фильм (2026) WEB-DL 2160p | HDR | HDR10 | HLG | DoVi'), ['4K', 'HDR10', 'HLG', 'DV']);
});
