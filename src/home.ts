// The sentence: the site's front page, unfolding phrase by phrase. What's been
// unfolded is remembered for the visit, so coming back finds it as it was left.
import './styles/cat.css';

import config from './config.ts';
import { CAT_GRID, catStateForHour, drawCat } from './cat.ts';
import { doodle } from './doodle.ts';
import { copy, locale } from './i18n.ts';
import { githubMark } from './icons.ts';
import { mountParticles, type Particles, type Pixel } from './particles.ts';
import { mountThemeButton } from './theme.ts';
import { formatHour, hourNowAt } from './time.ts';
import { arrivals, transition } from './transition.ts';

const $ = <T extends Element = HTMLElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`#${id} is missing from the page`);
    return el as unknown as T;
};

const SVG = 'http://www.w3.org/2000/svg';
const TOKEN = /\{([>$@])(\w+)(?:\|([^}]*))?\}/g;

interface Link {
    href: string;
    display: string;
    /** A picture shown just before the link's words. */
    icon?: () => Node;
}

/**
 * One element per picture, kept for the life of the page and moved back in on
 * every redraw. A new <img> each time would have to be decoded again, and
 * phones show it blank (white) until it is.
 */
const pictures = new Map<string, HTMLImageElement>();
function picture(src: string, className: string, size: number): HTMLImageElement {
    let img = pictures.get(src);
    if (!img) {
        img = document.createElement('img');
        img.className = className;
        img.src = src;
        // Words beside each picture say what it is, so the picture itself says nothing.
        img.alt = '';
        img.width = size;
        img.height = size;
        img.decoding = 'sync';
        pictures.set(src, img);
    }
    return img;
}

const appIcon = (src: string) => (): Node => picture(src, 'app-icon', 48);

// Load and decode the pictures as soon as the page opens, so none is ever
// shown, or copied for the animation, before its pixels are ready.
for (const [src, className, size] of [['/avatar.jpg', 'avatar', 128], ['/icons/hrt.png', 'app-icon', 48], ['/icons/journal.webp', 'app-icon', 48]] as const) {
    picture(src, className, size).decode().catch(() => {});
}

const markIcon = (): Node => {
    const holder = document.createElement('span');
    holder.innerHTML = githubMark('mark-inline');
    return holder.firstElementChild!;
};

const mailIcon = (): Node => {
    const holder = document.createElement('span');
    holder.innerHTML = doodle('mail', 'doodle-inline');
    return holder.firstElementChild!;
};

const links: Record<string, Link> = {
    ...Object.fromEntries(config.projects.map(p => [p.key, { href: p.href, display: p.href }])),
    github: { href: config.github, display: 'GitHub', icon: markIcon },
    mahiro: { href: config.mahiro, display: 'Oyama Mahiro' },
    email: { href: `mailto:${config.email}`, display: config.email, icon: mailIcon },
};
// The tracker's own app icon, copied from its repository (public/apple-touch-icon.png).
links.hrt!.icon = appIcon('/icons/hrt.png');
links.journal!.icon = appIcon('/icons/journal.webp');

// ── live values: my clock and the cat ──────────────────────────────────

function liveValues(): Record<string, string> {
    const hour = hourNowAt(config.utcOffsetHours);
    const shifted = new Date(Date.now() + config.utcOffsetHours * 3_600_000);
    return {
        time: formatHour(hour),
        day: new Intl.DateTimeFormat(locale(), { weekday: 'long', timeZone: 'UTC' }).format(shifted),
        state: copy().states[catStateForHour(Math.floor(hour))] ?? '',
    };
}

const catState = () => catStateForHour(Math.floor(hourNowAt(config.utcOffsetHours)));

/** Refreshes the clock and the cat in place, without refolding anything. */
function tick(): void {
    const values = liveValues();
    text.querySelectorAll<HTMLElement>('[data-var]').forEach(el => {
        el.textContent = values[el.dataset.var!] ?? '';
    });
    text.querySelectorAll<SVGSVGElement>('svg.cat-inline').forEach(svg => drawCat(svg, { pose: 'donut', state: catState() }));
}

// ── the unfolding sentence ─────────────────────────────────────────────

let text: HTMLElement;
const open = new Set<string>();

function append(template: string, into: Element, values: Record<string, string>): void {
    let last = 0;
    for (const m of template.matchAll(TOKEN)) {
        if (m.index > last) into.append(template.slice(last, m.index));
        last = m.index + m[0].length;
        const [, kind, name = '', label] = m;

        if (kind === '>') {
            const node = copy().nodes[name];
            if (!node) continue;
            if (open.has(name)) {
                const span = document.createElement('span');
                span.className = 'unfolded';
                span.dataset.node = name;
                span.tabIndex = -1;
                append(node.body, span, values);
                into.append(span);
            } else {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'fold';
                button.setAttribute('aria-expanded', 'false');
                button.textContent = node.label;
                button.dataset.node = name;
                button.addEventListener('click', () => {
                    // A phone that asks before it says how it is held asks at the first tap, in a box over
                    // the page. The phrase waits until that is answered, so that it isn't opened unseen.
                    const asking = particles?.asking();
                    if (asking) void asking.then(() => button.isConnected && unfold(name, button));
                    else unfold(name, button);
                });
                // Pointed at, a phrase lights the letters it is holding back, wherever they have drifted.
                const point = (): void => particles?.point(name, button.getBoundingClientRect());
                const unpoint = (): void => particles?.point(null);
                button.addEventListener('pointerenter', point);
                button.addEventListener('pointerleave', unpoint);
                button.addEventListener('focus', () => button.matches(':focus-visible') && point());
                button.addEventListener('blur', unpoint);
                into.append(button);
            }
        } else if (kind === '$') {
            if (name === 'avatar') {
                into.append(picture('/avatar.jpg', 'avatar', 128));
            } else if (name === 'catpic') {
                const svg = document.createElementNS(SVG, 'svg');
                svg.classList.add('cat-inline');
                drawCat(svg, { pose: 'donut', state: catState() });
                into.append(svg);
            } else {
                const span = document.createElement('span');
                span.dataset.var = name;
                span.textContent = values[name] ?? '';
                into.append(span);
            }
        } else {
            const link = links[name];
            if (!link) continue;
            const a = document.createElement('a');
            a.className = link.icon ? 'link has-icon' : 'link';
            a.href = link.href;
            if (!link.href.startsWith('mailto:')) a.rel = 'noopener';
            if (link.icon) a.append(link.icon());
            a.append(label ?? link.display);
            into.append(a);
        }
    }
    if (last < template.length) into.append(template.slice(last));
}

const allNodes = (): string[] => Object.keys(copy().nodes);
const isDone = (): boolean => open.size === allNodes().length;

/**
 * Keeps punctuation that follows a link on the link's line. A link with an
 * icon never wraps, and Safari will then happily push a lone full stop onto
 * the next line. The punctuation may belong to an enclosing phrase
 * ("on GitHub" + ":"), so it is found by walking out of the phrases the link
 * closes, moved in beside the link, and the two are held together.
 */
function gluePunctuation(root: HTMLElement): void {
    root.querySelectorAll<HTMLAnchorElement>('a.link').forEach(a => {
        let edge: Node = a;
        while (!edge.nextSibling && edge.parentNode && edge.parentNode !== root) edge = edge.parentNode;
        const next = edge.nextSibling;
        if (!(next instanceof Text)) return;
        const tail = /^[.,;:!?)]+/.exec(next.data)?.[0];
        if (!tail) return;
        next.data = next.data.slice(tail.length);
        const keep = document.createElement('span');
        keep.className = 'nobr';
        a.replaceWith(keep);
        keep.append(a, tail);
    });
}

/** The letters in the air behind the sentence, while the home page is showing. */
let particles: Particles | null = null;

function render(): void {
    text.replaceChildren();
    append(copy().root, text, liveValues());
    gluePunctuation(text);

    // The bar stays put: one hint, one button, each changing its words in place.
    const ui = copy().ui;
    const done = isDone();
    $('hint-icon').innerHTML = doodle(done ? 'heart' : 'tap');
    $('hint').textContent = done ? ui.done : ui.hint;
}

/** The words of a phrase as written while every phrase inside it is still folded: no pictures, no markup. */
const wordsOf = (template: string, values: Record<string, string>): string =>
    template.replace(TOKEN, (_, kind: string, name: string, label?: string) =>
        kind === '>' ? (copy().nodes[name]?.label ?? '') : kind === '$' ? (values[name] ?? '') : (label ?? links[name]?.display ?? ''),
    );

/**
 * The cat as loose pixels, for the phrase that holds it back: the parts of it
 * that keep still, each where it sits in the picture and in the paint it has.
 */
function catPixels(): Pixel[] {
    const svg = document.createElementNS(SVG, 'svg');
    drawCat(svg, { pose: 'donut', state: catState() });
    const squares = new Map<string, Pixel>();
    // A part that moves (a blink, a flick of the tail) is drawn over the rest and comes with the picture itself.
    svg.querySelectorAll<SVGRectElement>(':scope > rect, :scope > g:not([class]) > rect').forEach(rect => {
        const x = Number(rect.getAttribute('x'));
        const y = Number(rect.getAttribute('y'));
        squares.set(`${x},${y}`, { x: (x + 0.5) / CAT_GRID.width, y: (y + 0.5) / CAT_GRID.height, w: 1 / CAT_GRID.width, color: rect.getAttribute('fill') ?? '' });
    });
    return [...squares.values()];
}

/** Long enough after a phrase is opened that its own letters have mostly landed. */
const AFTER_LANDING = 750;

/**
 * Every dotted phrase on the page lets the letters it is holding back out into
 * the air (particles.ts): the ones opening it will add to the sentence, and no
 * others, so the air empties exactly as the sentence fills.
 */
function letOut(after: number): void {
    if (!particles) return;
    const values = liveValues();
    text.querySelectorAll<HTMLButtonElement>('button.fold').forEach(button => {
        const name = button.dataset.node ?? '';
        const node = copy().nodes[name];
        if (!node || particles!.has(name)) return;
        const pixels = node.body.includes('{$catpic}') ? catPixels() : [];
        particles!.release(name, arrivals(node.label, wordsOf(node.body, values)), button.getBoundingClientRect(), after, pixels);
    });
}

function unfold(name: string, from: HTMLElement): void {
    const origin = from.getBoundingClientRect();
    open.add(name);
    particles?.point(null);
    particles?.settle();
    // Its letters come in from the air, where they have been waiting; whatever it didn't need is let go.
    transition(text, render, origin, particles?.airFor(name));
    particles?.dismiss(name);
    // The phrases it has just uncovered let their own letters out in turn.
    letOut(AFTER_LANDING);
    // Keep the reader's place: the next thing to open, or the phrase that just did.
    const span = text.querySelector<HTMLElement>(`[data-node="${name}"]`);
    // Said aloud once, as it stands now; the clock inside it changes in silence from here on.
    const said = document.getElementById('said');
    if (said) said.textContent = span?.textContent ?? '';
    (span?.querySelector<HTMLElement>('button.fold') ?? span)?.focus({ preventScroll: true });
}

/** Opens every phrase at once. No button calls it any more; the development checks still do. */
function unfoldAll(): void {
    const origin = text.querySelector('button.fold')?.getBoundingClientRect() ?? null;
    allNodes().forEach(n => open.add(n));
    transition(text, render, origin);
    allNodes().forEach(n => particles?.dismiss(n));
}

// ── a gentle word before leaving the site ─────────────────────────────

let leave: HTMLElement;
let leaveGo: HTMLAnchorElement;
let leftFrom: HTMLAnchorElement | null = null;

/** Sites of mine (any part of the email's domain) get a warmer note than the rest of the web. */
const ownDomain = config.email.split('@')[1] ?? '';

function closeLeave(returnFocus = true): void {
    if (!leave || leave.hidden) return;
    leave.hidden = true;
    if (returnFocus) leftFrom?.focus({ preventScroll: true });
    leftFrom = null;
}

function openLeave(link: HTMLAnchorElement): void {
    const ui = copy().ui;
    const host = new URL(link.href).host;
    const mine = ownDomain !== '' && (host === ownDomain || host.endsWith(`.${ownDomain}`));
    $('leave-text').textContent = (mine ? ui.leaveMine : ui.leaveOut).replace('{host}', host).replace('{domain}', ownDomain);
    leaveGo.href = link.href;
    leaveGo.textContent = ui.go;
    $('leave-stay').textContent = ui.stay;
    leftFrom = link;
    leave.style.width = '';
    leave.hidden = false;

    // Wrapped text leaves the box at its widest; pull it in to the longest line actually set.
    // The card opens from slightly smaller, and on-screen rects carry that scale: measured
    // as they are, the width comes out a little short, the longest line no longer fits, and
    // the balanced wrap breaks every line again, leaving an empty strip on the right.
    const scale = leave.getBoundingClientRect().width / leave.offsetWidth || 1;
    const words = document.createRange();
    words.selectNodeContents($('leave-text'));
    const lines = [...words.getClientRects()];
    // The buttons' own width, never squeezed: the row is laid out at its natural size.
    const actions = leave.querySelector<HTMLElement>('.leave-actions')!.getBoundingClientRect().width / scale;
    const text = (Math.max(...lines.map(l => l.right)) - Math.min(...lines.map(l => l.left))) / scale;
    const inner = Math.max(actions, text);
    const style = getComputedStyle(leave);
    const frame = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']
        .map(k => parseFloat(style[k as 'paddingLeft']))
        .reduce((a, b) => a + b, 0);
    leave.style.width = `${Math.ceil(inner + frame)}px`;

    // Just under the link, kept on screen; above it if there is no room below.
    const r = link.getBoundingClientRect();
    const box = { width: leave.offsetWidth, height: leave.offsetHeight };
    const gap = 10;
    const left = Math.min(Math.max(16, r.left), innerWidth - box.width - 16);
    const below = r.bottom + gap;
    const top = below + box.height > innerHeight - 16 ? r.top - gap - box.height : below;
    leave.style.left = `${left}px`;
    leave.style.top = `${Math.max(16, top)}px`;
    leaveGo.focus({ preventScroll: true });
}

// ── on screen ──────────────────────────────────────────────────────────

/**
 * Keeps the page still under a finger. A phone lets any page be dragged past
 * its ends and springs it back, and Safari reloads one pulled down far enough;
 * here that drags the frozen header off the top and shows where the air the
 * letters drift in stops. So a drag with nowhere to scroll to is turned down
 * before it starts (the stylesheet asks the same of browsers that listen:
 * `overscroll-behavior`), while a sentence longer than the screen still scrolls
 * between its own ends. Two fingers are left alone, and so is a page that has
 * been zoomed, which has to be moved about to be read.
 */
function holdStill(signal: AbortSignal): void {
    let from: number | null = null;
    document.addEventListener(
        'touchstart',
        event => {
            from = event.touches.length === 1 ? event.touches[0]!.clientY : null;
        },
        { passive: true, signal },
    );
    document.addEventListener(
        'touchmove',
        event => {
            if (from === null || event.touches.length !== 1 || !event.cancelable) return;
            if ((window.visualViewport?.scale ?? 1) > 1.01) return;
            const page = document.scrollingElement ?? document.documentElement;
            const above = page.scrollTop > 0;
            const below = page.scrollTop + page.clientHeight < page.scrollHeight - 1;
            // A finger moving down asks for what is above, and one moving up for what is below.
            const moved = event.touches[0]!.clientY - from;
            if (moved > 0 ? !above : moved < 0 ? !below : !above && !below) event.preventDefault();
        },
        // Said outright: a browser otherwise takes it that this never turns a drag down.
        { passive: false, signal },
    );
}

/** Sets the sentence up in the page now showing; returns how to take it down. */
export function mountHome(): () => void {
    text = $('text');
    leave = $('leave');
    leaveGo = $<HTMLAnchorElement>('leave-go');
    const away = new AbortController();
    const signal = away.signal;

    document.addEventListener(
        'click',
        event => {
            const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
            if (link && link !== leaveGo && /^https?:/.test(link.href) && new URL(link.href).host !== location.host) {
                // A deliberate new-tab click already knows where it is going.
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                openLeave(link);
                return;
            }
            if (!leave.hidden && !leave.contains(event.target as Node)) closeLeave(false);
        },
        { signal },
    );
    leaveGo.addEventListener('click', () => closeLeave(false));
    $('leave-stay').addEventListener('click', () => closeLeave());
    document.addEventListener(
        'keydown',
        event => {
            if (leave.hidden) return;
            if (event.key === 'Escape') return closeLeave();
            if (event.key !== 'Tab') return;
            // Tab stays between the card's two buttons until it is answered or put away.
            const stops = [leaveGo, $('leave-stay')];
            const at = stops.indexOf(document.activeElement as HTMLElement);
            event.preventDefault();
            stops[(at + (event.shiftKey ? stops.length - 1 : 1)) % stops.length]!.focus({ preventScroll: true });
        },
        { signal },
    );
    addEventListener('scroll', () => closeLeave(false), { passive: true, signal });
    addEventListener('resize', () => closeLeave(false), { signal });

    const unTheme = mountThemeButton($<HTMLButtonElement>('theme'), () => copy().ui);
    document.querySelector('meta[name="description"]')?.setAttribute('content', copy().ui.description);

    const tdor = $<HTMLAnchorElement>('tdor');
    tdor.href = config.tdor.href;
    tdor.title = config.tdor.title;
    tdor.textContent = config.tdor.label;
    const gh = $<HTMLAnchorElement>('gh');
    gh.href = config.github;
    gh.innerHTML = githubMark('', 18);

    // Friends is only a page once someone is on it, so the way there waits until it answers.
    const friends = $<HTMLAnchorElement>('friends');
    const remembered = (() => {
        try {
            return sessionStorage.getItem('has-friends');
        } catch {
            return null;
        }
    })();
    if (remembered !== null) friends.hidden = remembered !== '1';
    else
        void fetch('/api/places', { signal })
            .then((res): Promise<{ friends?: boolean }> => (res.ok ? res.json() : Promise.resolve({})))
            .then(places => {
                friends.hidden = !places.friends;
                try {
                    sessionStorage.setItem('has-friends', places.friends ? '1' : '0');
                } catch {}
            })
            .catch(() => {});

    const controls = document.querySelector<HTMLElement>('.controls');
    const icp = document.createElement('a');
    icp.className = 'icp';
    icp.href = 'https://icp.gov.moe/?keyword=20255514';
    icp.target = '_blank';
    icp.rel = 'noopener';
    icp.textContent = '萌ICP备20255514号';
    controls?.append(icp);

    holdStill(signal);
    particles = mountParticles(text);
    render();
    letOut(250);
    const clock = window.setInterval(tick, 20_000);

    return () => {
        closeLeave(false);
        away.abort();
        unTheme();
        clearInterval(clock);
        particles?.stop();
        particles = null;
    };
}

// In development only: `await awkward()` in the console checks every folded state at
// several widths, and every animation's last frame, for awkward moments.
if (import.meta.env.DEV) {
    void import('./dev/awkward.ts').then(({ check }) => {
        const unfoldNamed = (name: string): void => {
            const button = [...text.querySelectorAll<HTMLButtonElement>('button.fold')].find(b => b.textContent === copy().nodes[name]?.label);
            if (button) button.click();
        };
        Object.assign(window, {
            awkward: () =>
                check({
                    text,
                    open,
                    nodes: allNodes,
                    parentOf: name =>
                        Object.entries(copy().nodes).find(([, node]) => node.body.includes(`{>${name}}`))?.[0],
                    render, unfold: unfoldNamed, unfoldAll }),
        });
    });
}
