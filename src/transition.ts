// How the sentence changes. Every letter is treated as a piece of type that
// keeps its identity: letters the old and new sentences share (found with a
// longest-common-subsequence match) glide from where they were to where they
// now belong; new letters soak in like ink spreading from where you tapped;
// letters that are going lift off the page and dissolve.
// 🏳️‍⚧️
//
// New letters may also be waiting in the air behind the page (particles.ts):
// one that is flies in from wherever it was drifting, in the colour it had out
// there, by the way flight.ts works out for it, instead of soaking in where it
// lands. They are sent for in the order they are read, so a phrase arrives as
// it would be said, from its first word to its last.
//
// The real sentence is never taken apart. It is laid out once, in its final
// shape, and hidden while copies of its letters move in a layer above it,
// each copy placed exactly where a measurement of the real text says that
// letter sits. When they land, the layer goes and the real text is shown in
// the very same place, so the last frame and the still page are identical in
// every browser, line breaks included.

import type { Flight, Point } from './flight.ts';

/** A letter that was waiting in the air and has been sent for, as it will be at the moment it sets off. */
export interface Loose {
    /** Its height as a font size, in pixels. */
    size: number;
    /** How far it is turned, in radians. */
    angle: number;
    opacity: number;
    color: string;
    /** The colour of the line round it, when it is the page's own colour and would not show without one. */
    rim?: string;
    /** When it sets off, in milliseconds from now, and the way it goes then. */
    delay: number;
    path: Flight;
}

/** Where arriving letters may come from. Every place and path is on screen, not in the page. */
export interface Air {
    /**
     * Takes one such letter out of the air and sends it to `to`, to be there
     * `due` milliseconds from now, or as soon after that as it can be; null
     * when none is waiting.
     */
    take(ch: string, to: Point, due: number): Loose | null;
    /**
     * Builds a picture in its place (`to`) out of its own loose pixels, starting
     * `delay` milliseconds from now. Says how long from now the last pixel takes
     * to come to rest, or null when it has none of them.
     */
    build?(to: Point & { width: number; height: number }, delay: number): number | null;
}

/**
 * The moments a flight is written down at, in milliseconds from its start:
 * close together where it turns or changes size quickly, as it does on
 * landing, and further apart where it is only going fast. A tap on a long
 * phrase sets a hundred of these off at once, and each moment costs a little.
 */
function moments(path: Flight): number[] {
    const out: number[] = [];
    for (let ms = 0; ms < path.duration; ) {
        out.push(ms);
        const from = path.at(ms);
        let step = 64;
        for (; step > 16; step /= 2) {
            const half = path.at(ms + step / 2);
            const to = path.at(ms + step);
            // How far out a straight line to the next moment would be, half way there. More is let pass the faster it is going, when nobody could tell.
            const off = Math.hypot(half.x - (from.x + to.x) / 2, half.y - (from.y + to.y) / 2) + Math.abs(half.grown - (from.grown + to.grown) / 2) * 30;
            if (off < 0.3 + Math.hypot(half.vx, half.vy) * 0.0012) break;
        }
        ms += step;
    }
    return out;
}

/** When the first letter sent for lands, in milliseconds from the tap; how long one letter takes to follow another, and how many letters' worth a new word waits; and the longest a whole phrase is said in. */
const FIRST = 430;
const BEAT = 9;
const WORD = 3;
const SAID_IN = 680;
/** How far a letter leans the way it is going, in radians at full tilt, and the speed (pixels a second) that takes it most of the way there. */
const LEAN = 0.3;
const LEAN_AT = 600;
/** How far the line round a letter that needs one stands out from it in the air, as a part of its size. */
export const RIM = 0.035;
/** That line's whole width on the page, in pixels: half of it shows, outside the letter. */
const LINE = 1;

interface Piece {
    key: string;
    /** Relative to the layer's container. */
    x: number;
    y: number;
    w: number;
    h: number;
    /** A letter, or a copy of a picture. */
    ch?: string;
    color?: string;
    picture?: Element;
}

/**
 * What stands in for a picture while it moves. A photo is painted onto a
 * canvas straight from the pixels already on screen, because a copied <img>
 * has to be decoded again and phones show it white until then. Drawings
 * (SVG) are simply copied; they appear at once.
 */
function standIn(el: HTMLImageElement | SVGSVGElement, r: DOMRect): Element {
    if (el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0) {
        const canvas = document.createElement('canvas');
        const ratio = window.devicePixelRatio || 1;
        canvas.width = Math.max(1, Math.round(r.width * ratio));
        canvas.height = Math.max(1, Math.round(r.height * ratio));
        canvas.className = el.className;
        canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
        return canvas;
    }
    return el.cloneNode(true) as Element;
}

function measure(root: HTMLElement, origin: DOMRect): Piece[] {
    const pieces: Piece[] = [];
    const range = document.createRange();

    const walk = (node: Node): void => {
        for (const child of node.childNodes) {
            if (child instanceof Text) {
                const color = getComputedStyle(child.parentElement ?? root).color;
                let i = 0;
                for (const ch of child.data) {
                    if (ch.trim()) {
                        range.setStart(child, i);
                        range.setEnd(child, i + ch.length);
                        const r = range.getBoundingClientRect();
                        pieces.push({ key: ch, ch, color, x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
                    }
                    i += ch.length;
                }
            } else if (child instanceof HTMLImageElement || child instanceof SVGSVGElement) {
                // The cat, the GitHub mark, the envelope, the avatar and the app icon travel too.
                const r = child.getBoundingClientRect();
                pieces.push({
                    key: `pic:${child.getAttribute('class')}`,
                    picture: standIn(child, r),
                    x: r.left - origin.left,
                    y: r.top - origin.top,
                    w: r.width,
                    h: r.height,
                });
            } else if (child instanceof Element) {
                walk(child);
            }
        }
    };
    walk(root);
    return pieces;
}

/** Index pairs of a longest common subsequence of two key lists. */
function commonPieces(a: string[], b: string[]): [number, number][] {
    const n = a.length;
    const m = b.length;
    const w = m + 1;
    const dp = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1]! + 1 : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!);
        }
    }
    const pairs: [number, number][] = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (a[i] === b[j]) pairs.push([i++, j++]);
        else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) i++;
        else j++;
    }
    return pairs;
}

/**
 * The letters a change brings in: those of `after` that `before` doesn't
 * already hold, matched the way the sentence itself is when it changes.
 */
export function arrivals(before: string, after: string): string[] {
    const was = [...before].filter(ch => ch.trim());
    const now = [...after].filter(ch => ch.trim());
    const kept = new Set(commonPieces(was, now).map(([, j]) => j));
    return now.filter((_, j) => !kept.has(j));
}

/** A positioned copy of one piece in the moving layer. */
function copyOf(piece: Piece, layer: HTMLElement): HTMLElement | SVGElement {
    let el: HTMLElement | SVGElement;
    if (piece.picture) {
        el = piece.picture as HTMLElement | SVGElement;
        el.style.width = `${piece.w}px`;
        el.style.height = `${piece.h}px`;
        el.style.margin = '0';
    } else {
        el = document.createElement('span');
        el.textContent = piece.ch ?? '';
        el.style.color = piece.color ?? '';
    }
    el.style.position = 'absolute';
    el.style.left = `${piece.x}px`;
    el.style.top = `${piece.y}px`;
    layer.append(el);
    return el;
}

/**
 * Nudges each letter copy until its glyph sits exactly on the real one.
 * Characters drawn from a fallback font (寻寻 in PingFang) have different
 * heights from the main font, so placing by box alone leaves them a pixel or
 * two off; measuring the copy's own glyph and correcting removes any guess.
 */
function calibrate(copies: [HTMLElement | SVGElement, Piece][], host: HTMLElement): void {
    const origin = host.getBoundingClientRect();
    const range = document.createRange();
    const fixes = copies.map(([el, piece]) => {
        if (piece.picture || !el.firstChild) return null;
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return [el, piece.x + (piece.x - (r.left - origin.left)), piece.y + (piece.y - (r.top - origin.top))] as const;
    });
    for (const fix of fixes) {
        if (!fix) continue;
        fix[0].style.left = `${fix[1]}px`;
        fix[0].style.top = `${fix[2]}px`;
    }
}

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const wobble = (size: number): number => (Math.random() * 2 - 1) * size;
let finishRunning: (() => void) | null = null;

/**
 * Redraws `text` with `redraw`, animating letter by letter from the old
 * sentence to the new one. `from` is where the change starts (the word that
 * was tapped); without one it spreads from the middle of the sentence. Given
 * `air`, the letters that arrive are taken from it where it has them.
 */
export function transition(text: HTMLElement, redraw: () => void, from: DOMRect | null = null, air: Air | null = null): void {
    finishRunning?.();
    if (reduceMotion.matches) {
        redraw();
        return;
    }

    const host = text.parentElement!;
    const origin = host.getBoundingClientRect();
    const before = measure(text, origin);
    redraw();
    const after = measure(text, origin);

    const layer = document.createElement('div');
    layer.className = 'type-layer';
    layer.setAttribute('aria-hidden', 'true');
    const font = getComputedStyle(text);
    Object.assign(layer.style, {
        fontFamily: font.fontFamily,
        fontSize: font.fontSize,
        fontWeight: font.fontWeight,
        fontStyle: font.fontStyle,
    });
    host.append(layer);
    text.classList.add('is-moving');

    const start = from ?? text.getBoundingClientRect();
    const ox = start.left + start.width / 2 - origin.left;
    const oy = start.top + start.height / 2 - origin.top;
    const accent = font.getPropertyValue('--accent-ink').trim();
    let longest = 0;
    const copies: [HTMLElement | SVGElement, Piece][] = [];
    const queued: [Element, Keyframe[], KeyframeAnimationOptions][] = [];
    const place = (piece: Piece): HTMLElement | SVGElement => {
        const el = copyOf(piece, layer);
        copies.push([el, piece]);
        return el;
    };
    const play = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): void => {
        queued.push([el, frames, options]);
        longest = Math.max(longest, Number(options.delay ?? 0) + Number(options.duration ?? 0));
    };
    const distance = (p: Piece): number => Math.hypot(p.x + p.w / 2 - ox, p.y + p.h / 2 - oy);

    const pairs = commonPieces(
        before.map(p => p.key),
        after.map(p => p.key),
    );
    const keptOld = new Set(pairs.map(([i]) => i));
    const keptNew = new Set(pairs.map(([, j]) => j));

    // Letters that stay: they travel, the far ones in a low arc, like a hand moving type.
    // At full speed they blur and draw out along their path, as quick things do to the
    // eye, by as much as how far they're going; a letter shifting a little stays sharp.
    for (const [i, j] of pairs) {
        const was = before[i]!;
        const now = after[j]!;
        const el = place(now);
        const dx = was.x - now.x;
        const dy = was.y - now.y;
        const far = Math.hypot(dx, dy);
        if (far < 0.5) continue;
        const lift = Math.min(36, far * 0.18);
        const blur = Math.min(3.4, far / 55);
        const smear = 1 + Math.min(0.28, far / 800);
        // The way it is heading at full speed (towards its place, and up into its arc),
        // so the smear runs along the path, not across it.
        const heading = Math.atan2(-0.38 * dy - 0.8 * lift, -0.38 * dx);
        const along = (stretch: number, tilt: number): string =>
            `rotate(${tilt}deg) rotate(${heading}rad) scaleX(${stretch}) rotate(${-heading}rad)`;
        play(
            el,
            [
                { transform: `translate(${dx}px, ${dy}px) ${along(1, 0)}`, filter: 'blur(0px)' },
                {
                    transform: `translate(${dx * 0.62}px, ${dy * 0.62 - lift * 0.8}px) ${along(smear, wobble(3))}`,
                    filter: `blur(${blur}px)`,
                    offset: 0.3,
                },
                { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - lift}px) ${along(1 + (smear - 1) * 0.5, wobble(6))}`, filter: `blur(${blur * 0.5}px)`, offset: 0.5 },
                { transform: `translate(0px, 0px) ${along(1, 0)}`, filter: 'blur(0px)' },
            ],
            {
                duration: 560 + Math.min(far, 500) * 0.7,
                delay: Math.min(j * 1.2, 140),
                easing: 'cubic-bezier(0.3, 0, 0, 1)',
                fill: 'both',
            },
        );
    }

    // Letters that go: they lift off the page and blur away, faster and further the nearer the tap.
    before.forEach((piece, i) => {
        if (keptOld.has(i)) return;
        const near = 1 - Math.min(distance(piece), 600) / 600;
        play(
            place(piece),
            [
                { opacity: 1, filter: 'blur(0px)' },
                { opacity: 0.6, filter: `blur(${1 + near}px)`, offset: 0.4 },
                {
                    opacity: 0,
                    filter: `blur(${4 + near * 4}px)`,
                    transform: `translate(${wobble(8)}px, ${-10 - Math.random() * 14}px) rotate(${wobble(24)}deg)`,
                },
            ],
            {
                duration: 460,
                delay: Math.min(distance(piece) * 0.35, 280),
                easing: 'cubic-bezier(0.4, 0, 1, 1)',
                fill: 'both',
            },
        );
    });

    // A letter that was waiting in the air flies in from where it was: small, turned and faint
    // out there, upright and full size once it has landed. The air says where it is at each
    // moment of the way (flight.ts); here that is written down as the frames of one animation.
    const size = parseFloat(font.fontSize) || 1;
    const fly = (piece: Piece, loose: Loose): void => {
        const { path, delay } = loose;
        // The way is worked out on screen, where the air is, and drawn here in the page.
        const tx = piece.x + piece.w / 2 + origin.left;
        const ty = piece.y + piece.h / 2 + origin.top;
        const small = loose.size / size;
        const frames: Keyframe[] = [];
        for (const ms of moments(path)) {
            const at = path.at(ms);
            const grown = Math.max(0.05, small + (1 - small) * at.grown);
            // It leans the way it is going, so on landing it rocks as it runs past its place and comes back.
            const lean = LEAN * Math.tanh(at.vx / LEAN_AT);
            // Quick things blur to the eye, and a small copy has to be blurred more to show as much.
            const blur = Math.min(2, Math.max(0, Math.hypot(at.vx, at.vy) - 140) / 650) / Math.max(grown, 0.3);
            frames.push({
                offset: ms / path.duration,
                transform: `translate(${(at.x - tx).toFixed(2)}px, ${(at.y - ty).toFixed(2)}px) rotate(${(loose.angle * at.tilt + lean).toFixed(4)}rad) scale(${grown.toFixed(4)})`,
                opacity: loose.opacity + (1 - loose.opacity) * Math.min(1, ms / (path.landing * 0.6)),
                filter: `blur(${blur.toFixed(2)}px)`,
                // The line round it stays as fine on screen as it was in the air, however large the letter has grown.
                ...(loose.rim ? { webkitTextStrokeWidth: `${(LINE / grown).toFixed(2)}px` } : {}),
            });
        }
        frames.push({ offset: 1, transform: 'none', opacity: 1, filter: 'none', ...(loose.rim ? { webkitTextStrokeWidth: `${LINE}px` } : {}) });
        const el = place(piece);
        // Until it sets off it is still out in the air, drawn there; here it waits unseen.
        el.style.opacity = '0';
        play(el, frames, { duration: path.duration, delay, easing: 'linear', fill: 'forwards' });
        // It comes in the colour it had in the air and dries to its own ink once it has landed.
        // A white one on a white page is the line round it until the ink fills it in.
        const drying = 520;
        const landed = path.landing / (path.landing + drying);
        const line = loose.rim || 'transparent';
        if (loose.rim) el.style.paintOrder = 'stroke fill';
        play(
            el,
            [
                { color: loose.color, webkitTextStrokeColor: line },
                { color: loose.color, webkitTextStrokeColor: line, offset: landed },
                { color: piece.color ?? '', webkitTextStrokeColor: 'transparent' },
            ],
            { duration: path.landing + drying, delay, easing: 'linear', fill: 'both' },
        );
    };

    // The letters the air has are sent for in the order they are read, so that the phrase is
    // said from its first word to its last: briskly to begin with, and slowing as it ends.
    // A new word waits a little longer than a new letter, which is the rhythm of saying it.
    const due = new Map<number, number>();
    if (air) {
        let beat = 0;
        let last: Piece | null = null;
        after.forEach((piece, j) => {
            if (keptNew.has(j) || !piece.ch) return;
            if (last) beat += piece.y > last.y + last.h / 2 || piece.x - (last.x + last.w) > size * 0.16 ? WORD : 1;
            due.set(j, beat);
            last = piece;
        });
        const span = Math.min(SAID_IN, beat * BEAT);
        for (const [j, at] of due) due.set(j, FIRST + span * (1 - (1 - at / (beat || 1)) ** 1.7) + Math.random() * 30);
    }

    // Letters that arrive: they soak in from where you tapped, in terracotta, and dry to ink.
    after.forEach((piece, j) => {
        if (keptNew.has(j)) return;
        if (piece.ch && air) {
            const loose = air.take(piece.ch, { x: piece.x + piece.w / 2 + origin.left, y: piece.y + piece.h / 2 + origin.top }, due.get(j) ?? FIRST);
            if (loose) return fly(piece, loose);
        }
        if (piece.picture && air?.build) {
            // A picture whose pixels were in the air is put together there, behind the page; the picture itself then shows through.
            const took = air.build({ x: piece.x + origin.left, y: piece.y + origin.top, width: piece.w, height: piece.h }, 120);
            if (took !== null) return play(place(piece), [{ opacity: 0 }, { opacity: 1 }], { duration: 280, delay: Math.max(0, took - 80), easing: 'linear', fill: 'both' });
        }
        // The further from the tap, the more out of focus it starts, as if the ink had further to spread.
        const haze = 5 + Math.min(distance(piece), 600) / 120;
        const frames: Keyframe[] = [
            { opacity: 0, filter: `blur(${haze}px)`, transform: 'translateY(0.35em) scale(0.8)' },
            // The blur and the movement are over early, so the long tail is only the colour drying.
            { opacity: 1, filter: 'none', transform: 'none', offset: 0.35 },
            { opacity: 1, filter: 'none', transform: 'none' },
        ];
        // Letters dry from terracotta to their own ink; pictures keep their colours.
        if (piece.ch) {
            frames[0]!.color = accent;
            frames[1]!.color = accent;
            frames[2]!.color = piece.color ?? '';
        }
        play(place(piece), frames, {
            duration: 1100,
            delay: 140 + Math.min(distance(piece) * 0.75, 700),
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            fill: 'both',
        });
    });

    // Everything is placed while still: snap each copy onto its letter, then set them moving.
    calibrate(copies, host);
    for (const [el, frames, options] of queued) el.animate(frames, options);

    const finish = (): void => {
        window.clearTimeout(timer);
        layer.remove();
        // The real text appears exactly under the last frame. Its underlines start
        // hidden and fade in a moment later, so nothing pops.
        text.classList.add('is-settling');
        text.classList.remove('is-moving');
        void text.offsetWidth;
        window.setTimeout(() => text.classList.remove('is-settling'), 40);
        finishRunning = null;
    };
    const timer = window.setTimeout(finish, longest + 40);
    finishRunning = finish;
}
