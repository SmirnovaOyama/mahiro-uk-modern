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
    const { arrivals, swoop } = await import('../src/transition.ts');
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
    // A flight starts where the letter was and ends in its place, without overshooting.
    assert.equal(swoop(0), 0);
    assert.equal(swoop(1), 1);
    for (let t = 0; t < 1; t += 0.05) assert.ok(swoop(t) <= swoop(t + 0.05));
});
