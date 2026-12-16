// How the sentence changes. Every letter is treated as a piece of type that
// keeps its identity: letters the old and new sentences share (found with a
// longest-common-subsequence match) glide from where they were to where they
// now belong; new letters soak in like ink spreading from where you tapped;
// letters that are going lift off the page and dissolve.
// 🏳️‍⚧️
//
// New letters may also be waiting in the air behind the page (particles.ts):
// one that is flies in from wherever it was drifting, in the colour it had out
// there, bending towards the word that was tapped, instead of soaking in where
// it lands.
//
// The real sentence is never taken apart. It is laid out once, in its final
// shape, and hidden while copies of its letters move in a layer above it,
// each copy placed exactly where a measurement of the real text says that
// letter sits. When they land, the layer goes and the real text is shown in
// the very same place, so the last frame and the still page are identical in
// every browser, line breaks included.

export interface Point {
    x: number;
    y: number;
}

/** A letter that was waiting in the air, as it will be at the moment it sets off for the page. */
export interface Loose extends Point {
    /** Its height as a font size, in pixels. */
    size: number;
    /** How far it is turned, in radians. */
    angle: number;
    opacity: number;
    color: string;
    /** The colour of the line round it, when it is the page's own colour and would not show without one. */
    rim?: string;
    /** Which of the air's colours it is in, for the air's own use. */
    tone?: number;
}

/** Where arriving letters may come from. Every place and path is on screen, not in the page. */
export interface Air {
    /** Takes one such letter out of the air, to set off `delay` milliseconds from now; null when none is waiting. */
    take(ch: string, delay: number): Loose | null;
    /** Told the way each letter then goes (from, bending by, to), so the air can follow it. */
    flight(from: Point, by: Point, to: Point, delay: number, duration: number, of: Loose): void;
    /**
     * Builds a picture in its place (`to`) out of its own loose pixels, starting
     * `delay` milliseconds from now and leaning towards `by` on the way. Says how
     * long from now the last pixel takes to land, or null when it has none of them.
     */
    build?(to: Point & { width: number; height: number }, by: Point, delay: number): number | null;
}

/**
 * How far along its way a flying letter is, for how far through its time: it
 * is picked up slowly, crosses the page quickly, and spends the last quarter
 * settling the last twentieth of the way into its place.
 */
export const swoop = (t: number): number => 1 - (1 - t ** 1.6) ** 3;
/** Steps a flight is drawn in: enough that its curve and its pace both read as smooth. */
const STEPS = 18;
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
    // out there, upright and full size as it lands. Its path bends towards the word that was
    // tapped, so the letters of a phrase stream to that word and fan out along the line.
    const size = parseFloat(font.fontSize) || 1;
    const fly = (piece: Piece, loose: Loose, delay: number): void => {
        const tx = piece.x + piece.w / 2;
        const ty = piece.y + piece.h / 2;
        const sx = loose.x - origin.left;
        const sy = loose.y - origin.top;
        const bx = (sx + tx) / 2 + (ox - (sx + tx) / 2) * 0.6;
        const by = (sy + ty) / 2 + (oy - (sy + ty) / 2) * 0.6;
        const far = Math.hypot(sx - tx, sy - ty);
        const duration = 620 + Math.min(far, 1000) * 0.38;
        const small = loose.size / size;
        // Quick things blur to the eye; this is over by the time it lands.
        const blur = Math.min(2.4, far / 240) / Math.max(small, 0.3);
        const frames: Keyframe[] = [];
        for (let k = 0; k <= STEPS; k++) {
            const t = k / STEPS;
            const u = swoop(t);
            const v = 1 - u;
            const x = v * v * sx + 2 * u * v * bx + u * u * tx - tx;
            const y = v * v * sy + 2 * u * v * by + u * u * ty - ty;
            // It stays small for most of the way and grows as it nears the page, like something coming forward.
            const grown = small + (1 - small) * u ** 3;
            frames.push({
                offset: t,
                transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${(loose.angle * v).toFixed(4)}rad) scale(${grown.toFixed(4)})`,
                opacity: loose.opacity + (1 - loose.opacity) * Math.min(1, u * 2),
                filter: `blur(${(blur * Math.sin(Math.PI * u) * (1 - u)).toFixed(2)}px)`,
                // The line round it stays as fine on screen as it was in the air, however large the letter has grown.
                ...(loose.rim ? { webkitTextStrokeWidth: `${(LINE / grown).toFixed(2)}px` } : {}),
            });
        }
        frames[STEPS] = { offset: 1, transform: 'none', opacity: 1, filter: 'none', ...(loose.rim ? { webkitTextStrokeWidth: `${LINE}px` } : {}) };
        const el = place(piece);
        // Until it sets off it is still out in the air, drawn there; here it waits unseen.
        el.style.opacity = '0';
        play(el, frames, { duration, delay, easing: 'linear', fill: 'forwards' });
        // It comes in the colour it had in the air and dries to its own ink once it has landed.
        // A white one on a white page is the line round it until the ink fills it in.
        const drying = 520;
        const landed = duration / (duration + drying);
        const line = loose.rim || 'transparent';
        if (loose.rim) el.style.paintOrder = 'stroke fill';
        play(
            el,
            [
                { color: loose.color, webkitTextStrokeColor: line },
                { color: loose.color, webkitTextStrokeColor: line, offset: landed },
                { color: piece.color ?? '', webkitTextStrokeColor: 'transparent' },
            ],
            { duration: duration + drying, delay, easing: 'linear', fill: 'both' },
        );
        const onScreen = (x: number, y: number): Point => ({ x: x + origin.left, y: y + origin.top });
        air?.flight(onScreen(sx, sy), onScreen(bx, by), onScreen(tx, ty), delay, duration, loose);
    };

    // Letters that arrive: they soak in from where you tapped, in terracotta, and dry to ink.
    after.forEach((piece, j) => {
        if (keptNew.has(j)) return;
        if (piece.ch && air) {
            // The nearer the tap, the sooner it sets off, so the phrase fills outwards from the word that was opened.
            const delay = 90 + Math.min(distance(piece) * 0.62, 560) + Math.random() * 70;
            const loose = air.take(piece.ch, delay);
            if (loose) return fly(piece, loose, delay);
        }
        if (piece.picture && air?.build) {
            // A picture whose pixels were in the air is put together there, behind the page; the picture itself then shows through.
            const took = air.build({ x: piece.x + origin.left, y: piece.y + origin.top, width: piece.w, height: piece.h }, { x: ox + origin.left, y: oy + origin.top }, 120);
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
