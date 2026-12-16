import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectLang, proseOf } from '../src/shared/lang.ts';
import { renderMarkdown } from '../src/shared/markdown.ts';
import { MEDIA_KEY, mediaSize } from '../src/shared/media.ts';
import { foldedSentence, unfoldedSentence } from '../src/shared/sentence.ts';
import { SLUG, slugify } from '../src/shared/slug.ts';
import { copy } from '../src/i18n.ts';

test('tells the language of a piece from its letters', () => {
    assert.equal(detectLang('Are hormone level estimates useful?'), 'en');
    assert.equal(detectLang('Справочник по ЗГТ'), 'ru');
    assert.equal(detectLang('HRT 用药指南'), 'zh');
    assert.equal(detectLang('大数据期末复习'), 'zh');
    assert.equal(detectLang('お兄ちゃんはおしまい'), 'ja');
    // A Chinese article under an English title is still Chinese.
    assert.equal(detectLang(`HRT guide ${'雌二醇的半衰期取决于给药途径。'.repeat(5)}`), 'zh');
    assert.equal(detectLang(''), 'en');
});

test('code and addresses do not count towards the language', () => {
    const body = 'Короткий текст.\n\n```js\nconst someLongEnglishIdentifier = anotherLongEnglishIdentifier;\n```\n[ссылка](https://example.org/a-long-english-address)';
    assert.equal(detectLang(proseOf(body)), 'ru');
});

test('a stored picture that knows its size keeps its place on the page', () => {
    assert.deepEqual(mediaSize('/media/2026-12/0123456789abcdef-1600x900.webp'), { width: 1600, height: 900 });
    assert.equal(mediaSize('/media/2026-12/0123456789abcdef.png'), null);
    assert.equal(mediaSize('https://example.org/2026-12/0123456789abcdef-1600x900.webp'), null);
    assert.ok(MEDIA_KEY.test('2026-12/0123456789abcdef.png'));
    assert.ok(!MEDIA_KEY.test('../secret'));
    assert.match(renderMarkdown('![A chart](/media/2026-12/0123456789abcdef-1600x900.webp)'), /<img [^>]*width="1600" height="900"/);
    assert.doesNotMatch(renderMarkdown('![A chart](/media/2026-12/0123456789abcdef.png)'), /width=/);
    assert.match(renderMarkdown('![A chart](/media/2026-12/0123456789abcdef-8x6.png "Caption")'), /<figure><img [^>]*width="8" height="6"[^>]*><figcaption>Caption/);
});

test('Russian titles make plain-letter addresses', () => {
    assert.equal(slugify('Справочник по ЗГТ'), 'spravochnik-po-zgt');
    assert.equal(slugify('Ёж и щука'), 'ezh-i-shchuka');
    assert.equal(slugify('Hello, World!'), 'hello-world');
    assert.equal(slugify('Café déjà vu'), 'cafe-deja-vu');
    assert.equal(slugify('广式肠粉'), 'guang-shi-chang-fen');
    for (const title of ['Справочник по ЗГТ', 'HRT 用药指南', 'Hello, World!']) assert.match(slugify(title), SLUG);
});

test('the sentence written into the page matches the copy', () => {
    const folded = foldedSentence();
    for (const name of ['name', 'things', 'mahiro', 'write']) assert.ok(folded.includes(`>${copy().nodes[name]!.label}</button>`), name);
    assert.ok(folded.startsWith('<img class="avatar"'));
    assert.doesNotMatch(folded, /[{}]/);

    const open = unfoldedSentence();
    assert.doesNotMatch(open, /[{}]|<button/);
    assert.ok(open.includes('href="mailto:'));
    assert.ok(open.includes('Smirnova Anya'));
    // The clock can't be written ahead of time, so its phrase stays folded.
    assert.ok(open.includes(copy().nodes.where!.label));
    assert.doesNotMatch(open, /where it is/);
});

test("keeps only what a repository says about itself from GitHub's page", async () => {
    const { withoutGithubBoilerplate } = await import('../worker/previews.ts');
    const base = { image: 'https://opengraph.githubassets.com/x', language: '', stars: null, updated: null };
    const bare = withoutGithubBoilerplate({
        ...base,
        title: 'GitHub - SmirnovaOyama/parley',
        description: 'Contribute to SmirnovaOyama/parley development by creating an account on GitHub.',
    });
    assert.deepEqual([bare.title, bare.description, bare.image], ['', '', '']);
    const told = withoutGithubBoilerplate({
        ...base,
        title: 'GitHub - SmirnovaOyama/dsh: A desktop coding agent',
        description: 'A desktop coding agent. Contribute to SmirnovaOyama/dsh development by creating an account on GitHub.',
    });
    assert.deepEqual([told.title, told.description], ['A desktop coding agent', '']);
    // What the API gave is left as it was.
    assert.equal(withoutGithubBoilerplate({ ...base, title: 'A self-hosted AI chat service', description: '' }).title, 'A self-hosted AI chat service');
});

test('a phrase lets out exactly the letters that opening it adds', async () => {
    // transition.ts asks the browser about reduced motion as it loads.
    (globalThis as { matchMedia?: unknown }).matchMedia ??= () => ({ matches: false });
    const { arrivals } = await import('../src/transition.ts');
    // The letters the folded phrase already shows stay; only the rest are in the air.
    assert.equal(arrivals('Anya', 'Smirnova Anya (寻寻), writing from UTC+8').join(''), 'Smirnova(寻寻),writingfromUTC+8');
    assert.equal(arrivals('quiet software', 'quiet, deliberate software').join(''), ',deliberate');
    // The cat's phrase adds a picture and no letters at all.
    assert.deepEqual(arrivals('the cat', 'the cat'), []);
    // Every phrase's own letters are kept as it opens, so nothing in the air is ever left over or missing.
    for (const node of Object.values(copy().nodes)) {
        const body = node.body.replace(/\{[>$@]\w+(?:\|([^}]*))?\}/g, (_, label?: string) => label ?? '');
        const letters = (s: string): number => [...s].filter(ch => ch.trim()).length;
        assert.ok(arrivals(node.label, body).length <= letters(body));
        assert.ok(arrivals(node.label, body).length >= letters(body) - letters(node.label));
    }
});

test('a letter flies to its place by a way of its own and comes to rest exactly there', async () => {
    const { flight, timeFor } = await import('../src/flight.ts');
    // The same numbers every time, so that a failure can be found again.
    let seed = 7;
    const chance = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const ways = [
        [{ x: 60, y: 200 }, { x: 120, y: 200 }],
        [{ x: 60, y: 60 }, { x: 170, y: 160 }],
        [{ x: 360, y: 80 }, { x: 60, y: 120 }],
        [{ x: 80, y: 600 }, { x: 240, y: 70 }],
        [{ x: 20, y: 40 }, { x: 800, y: 220 }],
    ] as const;
    for (const [from, to] of ways) {
        const way = flight(from, to, { x: 6, y: -4 }, chance);
        const far = Math.hypot(to.x - from.x, to.y - from.y);
        // It sets off from where the letter was, at the pace it was drifting, as small and as tilted as it was.
        assert.deepEqual(way.at(0), { x: from.x, y: from.y, vx: 6, vy: -4, grown: 0, tilt: 1 });
        // It ends in its place: at rest, full size and upright. And there it stays.
        const rest = { x: to.x, y: to.y, vx: 0, vy: 0, grown: 1, tilt: 0 };
        assert.deepEqual(way.at(way.duration), rest);
        assert.deepEqual(way.at(way.duration + 500), rest);

        // In between it is anything but a straight line at a steady pace.
        const along = { x: (to.x - from.x) / far, y: (to.y - from.y) / far };
        let back = 0;
        let wide = 0;
        let past = 0;
        let fastest = 0;
        for (let ms = 0; ms <= way.duration; ms += 4) {
            const at = way.at(ms);
            for (const n of Object.values(at)) assert.ok(Number.isFinite(n));
            const dx = at.x - from.x;
            const dy = at.y - from.y;
            back = Math.max(back, -(dx * along.x + dy * along.y));
            wide = Math.max(wide, Math.abs(dx * along.y - dy * along.x));
            fastest = Math.max(fastest, Math.hypot(at.vx, at.vy));
            // How far beyond its place it is, along the way it comes in from.
            if (ms > way.landing * 0.7) past = Math.max(past, ((at.x - to.x) * (to.x - from.x) + (at.y - to.y) * (to.y - from.y)) / far);
            assert.ok(at.grown <= 1.001, `grew to ${at.grown}`);
        }
        // It draws back before it goes, and swings wide of the straight way there.
        assert.ok(back > 2, `drew back ${back}`);
        assert.ok(wide > far * 0.08, `swung ${wide} wide of ${far}`);
        // At its quickest it goes a good deal faster than it would at a steady pace.
        assert.ok(fastest > (1.5 * far) / (way.landing / 1000), `fastest ${fastest}`);
        // It slows into its place and stops there: it never runs past it and comes back, and it never grows larger than it will be.
        assert.ok(past < 0.3, `ran ${past} past`);
        assert.ok(Math.abs(way.landing - timeFor(far)) < 60, `landed at ${way.landing}, not ${timeFor(far)}`);
        assert.ok(way.duration > way.landing && way.duration <= way.landing + 700);
    }
    // A letter already in its place has nowhere to go, and goes nowhere.
    const still = flight({ x: 5, y: 5 }, { x: 5, y: 5 });
    for (let ms = 0; ms <= still.duration; ms += 16) {
        const at = still.at(ms);
        assert.ok(Math.hypot(at.x - 5, at.y - 5) < 0.5);
    }
});
