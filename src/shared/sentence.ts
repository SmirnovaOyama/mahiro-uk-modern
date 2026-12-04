// The sentence as plain HTML, written into index.html when the site is built
// (vite.config.ts), so the page says something before its script has run, and
// to readers and crawlers that never run it. home.ts draws over it.
import config from '../config.ts';
import { copy } from '../i18n.ts';

const esc = (s: string): string => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const TOKEN = /\{([>$@])(\w+)(?:\|([^}]*))?\}/g;
const AVATAR = '<img class="avatar" src="/avatar.jpg" alt="" width="128" height="128">';

const hrefs: Record<string, { href: string; display: string }> = {
    ...Object.fromEntries(config.projects.map(p => [p.key, { href: p.href, display: p.href }])),
    github: { href: config.github, display: 'GitHub' },
    mahiro: { href: config.mahiro, display: 'Oyama Mahiro' },
    email: { href: `mailto:${config.email}`, display: config.email },
};

/** A phrase that needs the clock or the cat can't be written ahead of time. */
const isLive = (body: string): boolean => /\{\$(?!avatar\b)\w+\}/.test(body);

function write(template: string, unfolded: boolean): string {
    let out = '';
    let last = 0;
    for (const m of template.matchAll(TOKEN)) {
        out += esc(template.slice(last, m.index));
        last = m.index + m[0].length;
        const [, kind, name = '', label] = m;
        if (kind === '>') {
            const node = copy().nodes[name];
            if (!node) continue;
            if (!unfolded) out += `<button type="button" class="fold" aria-expanded="false">${esc(node.label)}</button>`;
            else out += isLive(node.body) ? esc(node.label) : write(node.body, true);
        } else if (kind === '$') {
            if (name === 'avatar') out += AVATAR;
        } else {
            const link = hrefs[name];
            if (link) out += `<a class="link" href="${esc(link.href)}"${link.href.startsWith('mailto:') ? '' : ' rel="noopener"'}>${esc(label ?? link.display)}</a>`;
        }
    }
    return out + esc(template.slice(last));
}

/** The sentence as it first appears, every phrase folded: exactly what home.ts draws first. */
export const foldedSentence = (): string => write(copy().root, false);

/** The sentence opened as far as it goes without a clock, for readers without scripts. */
export const unfoldedSentence = (): string => write(copy().root, true);
