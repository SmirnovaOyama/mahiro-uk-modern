// The words the sentence hasn't said yet are already in the room. Each dotted
// phrase lets the letters it is holding back out into the air behind the page,
// where they drift like dust in a sunbeam, in light blue, light pink and white:
// the cat's colours, and the flag's. Point at a phrase and its letters light up
// wherever they are while the rest dim; open it and they fly in and become the
// sentence (transition.ts gives each its place and its turn, flight.ts its way
// there), shedding a little dust as they come. When everything has been said,
// the air is empty.
//
// The air has depth and is never still. Slow currents carry the letters in
// curves, the near ones faster; and it turns with the phone it is held in, or
// with the mouse (tilt.ts), near letters swinging one way and far ones the
// other, as things at different distances do.
//
// One canvas behind the page. Nothing here is needed to read it, so it is left
// out for anyone who asks for less motion, and it rests while the tab is out of
// sight or there is nothing in the air.

import { watchTilt } from './tilt.ts';
import { flight, timeFor, type Flight } from './flight.ts';
import { RIM, type Air, type Loose } from './transition.ts';

/** One square of a picture, loose: where it belongs and how wide it is, as fractions of the picture, and its paint. */
export interface Pixel {
    x: number;
    y: number;
    w: number;
    /** A colour, or a `var(--token)` to be read from the page as it is themed now. */
    color: string;
}

/** A letter in the air, or one pixel of a picture. */
interface Mote {
    ch: string;
    px?: Pixel;
    /** The phrase that will take it. */
    node: string;
    /** Which of the air's three colours a letter is in: blue, pink or white. */
    tone: number;
    /** Where it drifts, in air that goes on past the screen's edges and comes round again. */
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** Where it was last shown on screen. */
    sx: number;
    sy: number;
    /** How fast it rises of itself, whatever the currents are doing. */
    rise: number;
    /** How near it floats, from 0 at the back of the room to 1 just behind the page. */
    z: number;
    /** Its height as a font size, in pixels: the near ones are larger, clearer and quicker. */
    size: number;
    alpha: number;
    /** It rocks about `tilt` by `rock`, `rate` radians a millisecond, from `phase`. */
    tilt: number;
    rock: number;
    rate: number;
    phase: number;
    /** How lit it is by its phrase being pointed at, eased from 0 to 1, and where that phrase was: it leans that way while lit. */
    lit: number;
    lx: number;
    ly: number;
    /** When it starts coming out of its phrase, how long that takes, how far from its place it starts, and how far round it turns on the way. */
    born: number;
    span: number;
    fx: number;
    fy: number;
    curl: number;
    /** When its phrase didn't want it after all and it began to fade; 0 while it is wanted. */
    gone: number;
    /** Once taken for the page: when, how it looked then, and when it sets off. */
    leave?: { at: number; t0: number; ramp: number; x: number; y: number; alpha: number; k: number; grow: number };
    /** A pixel flies to its picture here, on the canvas, and waits in place until `end`, when the picture has taken over. */
    fly?: { t0: number; end: number; path: Flight; size: number; cell: number; angle: number };
}

/** A letter on its way to the page, followed so that dust can be shed along its path. */
interface Trail {
    path: Flight;
    t0: number;
    /** Where it was when last looked at. */
    x: number;
    y: number;
    /** How far it has still to go before it sheds its next speck. */
    next: number;
    /** The letter's colour, which most of its dust shares. */
    tone: number;
}

/** A speck of the dust a flying letter sheds. */
interface Speck {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    a: number;
    age: number;
    life: number;
    tone: number;
}

interface Sprite {
    image: HTMLCanvasElement;
    w: number;
    h: number;
}

export interface Particles {
    /** Whether a phrase's letters have been let out already. */
    has(node: string): boolean;
    /** Lets a phrase's letters out into the air, from the phrase itself, `after` milliseconds from now; and the pixels of its picture, if it has one. */
    release(node: string, letters: string[], from: DOMRect, after?: number, pixels?: Pixel[]): void;
    /** Lights the letters of the phrase being pointed at, and leans them towards it; null when nothing is. */
    point(node: string | null, at?: DOMRect): void;
    /** The air as a phrase being opened draws on it: only its own letters answer. */
    airFor(node: string): Air;
    /** Lets go of the letters a phrase turned out not to need. */
    dismiss(node: string): void;
    /** Forgets the flights still under way, when the sentence is changed again before they land. */
    settle(): void;
    /** During the tap at which a phone asks its owner whether the page may know how it is held: a promise of the answer. Null otherwise. */
    asking(): Promise<void> | null;
    stop(): void;
}

const NONE: Particles = {
    has: () => true,
    release() {},
    point() {},
    airFor: () => ({ take: () => null }),
    dismiss() {},
    settle() {},
    asking: () => null,
    stop() {},
};

const TAU = Math.PI * 2;
/** How near the pointer has to come before the letters notice it. */
const REACH = 120;
/** How far a tap on the bare page is felt. */
const STIR = 240;
/** The size letters are drawn at once and kept, to be scaled as they are needed. */
const DRAWN = 24;
/** A lit letter is this much larger than it drifts. */
const LIT_GROW = 1.25;
/** Milliseconds an unwanted letter takes to fade. */
const FADE = 700;
/** The least warning a letter is given before it sets off, in milliseconds: long enough to be seen to light up. */
const LEAD = 50;

/** The air's colours as the stylesheet names them: two stripes of blue and two of pink to each one of white, as on the flag. */
const TONES = ['--mote-blue', '--mote-pink', '--mote-white'] as const;
const WHITE = 2;
const tone = (): number => [0, 1, 0, 1, WHITE][Math.floor(Math.random() * 5)]!;
/** How far the letters nobody is pointing at dim while some are. */
const HUSH = 0.6;
/** The depth the air turns about when it is tilted: nearer letters swing with the tilt, and the few farther ones against it. */
const PIVOT = 0.1;
/** How far past the screen's edge a letter goes before it comes back on at the other: out of sight either way. */
const MARGIN = 26;
/**
 * The air's currents: a few long waves laid across one another, each sliding
 * the air along its own crests, so that nothing bunches up or thins out. What
 * they add up to is a slow weather of eddies that never repeats. `span` is a
 * wave's length in pixels on a wide screen, `speed` its pace in pixels a
 * second, `turn` how fast it travels, in radians a second.
 */
const WAVES = [
    { dir: 0.4, span: 640, speed: 9, turn: 0.1, at: 0 },
    { dir: 2.1, span: 430, speed: 6.5, turn: -0.14, at: 1.7 },
    { dir: 3.6, span: 900, speed: 10, turn: 0.07, at: 4.1 },
    { dir: 5.2, span: 300, speed: 4.5, turn: 0.19, at: 2.9 },
].map(w => ({ kx: (Math.cos(w.dir) * Math.PI * 2) / w.span, ky: (Math.sin(w.dir) * Math.PI * 2) / w.span, ux: -Math.sin(w.dir), uy: Math.cos(w.dir), speed: w.speed, turn: w.turn, at: w.at }));

const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const clamp = (n: number): number => Math.min(1, Math.max(0, n));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeOut = (t: number): number => 1 - (1 - t) ** 4;
/** A place brought back onto a screen `size` across, from however far the air has carried it. */
const round = (at: number, size: number): number => {
    const whole = size + MARGIN * 2;
    return ((((at + MARGIN) % whole) + whole) % whole) - MARGIN;
};
/** Pixels a flying letter travels between specks of dust: never the same twice, or the dust reads as a dotted line. */
const shed = (): number => rand(5, 24);

export function mountParticles(text: HTMLElement): Particles {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return NONE;
    const canvas = document.createElement('canvas');
    const found = canvas.getContext('2d');
    if (!found) return NONE;
    const ctx: CanvasRenderingContext2D = found;
    canvas.className = 'particles';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    let width = 0;
    let height = 0;
    let ratio = 1;
    /** The three colours as the page is themed now, and the line drawn round a white letter where the page is white too. */
    let tones: string[] = [];
    let rim = '';
    let font = '';
    const motes: Mote[] = [];
    const flights: Trail[] = [];
    const dust: Speck[] = [];
    const released = new Set<string>();
    const sprites = new Map<string, Sprite>();
    /** Each pixel's paint as the page is themed now. */
    const paints = new Map<string, string>();
    const pointer = { x: -1e4, y: -1e4 };
    let pointed: { node: string; x: number; y: number } | null = null;
    /** How far the air has dimmed around the letters being pointed at, eased from 0 to 1. */
    let hush = 0;
    /** How the air is turned: it follows the tilt of the phone (or the mouse) a little late, like something afloat. */
    const lean = { x: 0, y: 0, vx: 0, vy: 0 };
    /** How far, in pixels, a letter right behind the page would swing at full tilt. */
    let reach = 0;
    /** The currents are as large as the screen is: a phone has room for eddies too. */
    let scale = 1;

    // ── how a letter looks ─────────────────────────────────────────────

    /**
     * A letter drawn once, in one colour, and kept: hundreds are shown every
     * frame, and setting type that often is what makes a phone stutter.
     */
    const sprite = (ch: string, tone: number): Sprite => {
        const key = `${tone}\n${ch}`;
        let made = sprites.get(key);
        if (made) return made;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.font = font;
        const m = ctx.measureText(ch);
        ctx.restore();
        // The letter's own box, as the page measures it: as wide as its advance, as tall as its font.
        const ascent = m.fontBoundingBoxAscent ?? DRAWN * 0.95;
        const descent = m.fontBoundingBoxDescent ?? DRAWN * 0.25;
        const pad = 4;
        const w = Math.max(1, m.width) + pad * 2;
        const h = ascent + descent + pad * 2;
        const image = document.createElement('canvas');
        image.width = Math.ceil(w * ratio);
        image.height = Math.ceil(h * ratio);
        const pen = image.getContext('2d')!;
        pen.scale(ratio, ratio);
        pen.font = font;
        pen.textAlign = 'center';
        pen.textBaseline = 'alphabetic';
        if (tone === WHITE && rim) {
            // White on a white page is only its outline, as the cat's white is.
            pen.strokeStyle = rim;
            pen.lineWidth = RIM * DRAWN * 2;
            pen.lineJoin = 'round';
            pen.strokeText(ch, w / 2, pad + ascent);
        }
        pen.fillStyle = tones[tone] ?? '#fff';
        pen.fillText(ch, w / 2, pad + ascent);
        made = { image, w, h };
        sprites.set(key, made);
        return made;
    };

    const colours = (): void => {
        const style = getComputedStyle(text);
        const next = TONES.map(name => style.getPropertyValue(name).trim() || '#fff');
        const edge = style.getPropertyValue('--mote-rim').trim();
        const nextRim = edge === 'transparent' ? '' : edge;
        const nextFont = `${style.fontStyle} ${style.fontWeight} ${DRAWN}px ${style.fontFamily}`;
        if (next.join() === tones.join() && nextRim === rim && nextFont === font) return;
        tones = next;
        rim = nextRim;
        font = nextFont;
        sprites.clear();
        paints.clear();
    };

    const paint = (color: string): string => {
        let made = paints.get(color);
        if (made === undefined) {
            const token = /^var\((--[\w-]+)\)$/.exec(color)?.[1];
            made = token ? getComputedStyle(text).getPropertyValue(token).trim() || '#fff' : color;
            paints.set(color, made);
        }
        return made;
    };

    const litAlpha = (m: Mote): number => Math.min(1, m.alpha + 0.4);
    const angleAt = (m: Mote, at: number): number => m.tilt + m.rock * Math.sin(m.phase + at * m.rate);

    /** How a letter is to be drawn at this moment: where, how opaque, how lit (0 adrift to 1 called for), how much enlarged. */
    const look = (m: Mote, now: number): { x: number; y: number; alpha: number; k: number; grow: number; size?: number; angle?: number } | null => {
        const f = m.fly;
        if (f && now >= f.t0) {
            // A pixel on its way into its picture: shrinking to its square of it, and straightening.
            const ms = now - f.t0;
            const at = f.path.at(ms);
            return {
                x: at.x,
                y: at.y,
                alpha: mix(litAlpha(m), 1, clamp(ms / (f.path.landing * 0.6))),
                k: 1,
                grow: 1,
                size: Math.max(0, mix(f.size, f.cell, at.grown)),
                angle: f.angle * at.tilt,
            };
        }
        const l = m.leave;
        if (l) {
            // Taken for the page: it keeps the course it had and lights up, so where it will be when it sets off is known ahead.
            const p = clamp((now - l.t0) / l.ramp);
            const t = (now - l.t0) / 1000;
            return { x: l.x + m.vx * t, y: l.y + m.vy * t, alpha: mix(l.alpha, litAlpha(m), p), k: mix(l.k, 1, p), grow: mix(l.grow, LIT_GROW, p) };
        }
        const age = now - m.born;
        if (age <= 0) return null;
        const out = easeOut(clamp(age / m.span));
        // It leaves its phrase in a widening turn, not a straight line, and takes its depth as it goes: in the phrase it was still in the page.
        const turn = m.curl * out;
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const deep = (m.z - PIVOT) * reach * out;
        let x = m.x + (m.fx * cos - m.fy * sin) * (1 - out) + lean.x * deep;
        let y = m.y + (m.fx * sin + m.fy * cos) * (1 - out) + lean.y * deep;
        // The air has no edges: what is carried or swung off one side of the screen is as good as on at the other.
        x = round(x, width);
        y = round(y, height);
        if (m.lit > 0.001) {
            // Leaning towards the phrase that wants it, as far as a letter's width.
            const dx = m.lx - x;
            const dy = m.ly - y;
            const d = Math.hypot(dx, dy) || 1;
            const lean = Math.min(16, d * 0.2) * m.lit;
            x += (dx / d) * lean;
            y += (dy / d) * lean;
        }
        const near = clamp(1 - Math.hypot(x - pointer.x, y - pointer.y) / REACH);
        const k = Math.max(m.lit, near * near);
        m.sx = x;
        m.sy = y;
        const fade = m.gone ? 1 - clamp((now - m.gone) / FADE) : 1;
        // While a phrase is pointed at, everything that isn't its own steps back.
        const dim = 1 - HUSH * hush * (1 - m.lit);
        return { x, y, alpha: mix(m.alpha * dim, litAlpha(m), k) * clamp(age / 450) * fade, k, grow: mix(1, LIT_GROW, k) };
    };

    // ── every frame ────────────────────────────────────────────────────

    const resize = (): void => {
        ratio = Math.min(devicePixelRatio || 1, 2);
        width = innerWidth;
        height = innerHeight;
        reach = width < 640 ? 92 : 128;
        scale = Math.min(1.2, Math.max(0.55, width / 1100));
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        sprites.clear();
    };

    let frame = 0;
    let last = 0;
    let sinceColours = 0;

    const draw = (): void => {
        frame = 0;
        // The one clock everything here is timed by, the same one a letter is taken against.
        const now = performance.now();
        // A tab coming back from the background would otherwise leap a long way at once.
        const dt = Math.min((now - last) / 1000 || 0, 0.05);
        last = now;
        // The theme can change under the page at any moment; ask again a few times a second.
        if ((sinceColours += dt) >= 0.3) {
            sinceColours = 0;
            colours();
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, width, height);

        // The air turns after the hand that holds it: a spring, a little slack, so it arrives late and goes a touch too far.
        const want = hand.tilt();
        lean.vx += ((want.x - lean.x) * 70 - lean.vx * 10) * dt;
        lean.vy += ((want.y - lean.y) * 70 - lean.vy * 10) * dt;
        lean.x += lean.vx * dt;
        lean.y += lean.vy * dt;

        // The dust shed by letters on their way in.
        for (let i = flights.length - 1; i >= 0; i--) {
            const f = flights[i]!;
            if (now < f.t0) continue;
            const ms = now - f.t0;
            const { x, y } = f.path.at(ms);
            // How much of the way to its place it has had time for.
            const u = clamp(ms / f.path.landing);
            const step = Math.hypot(x - f.x, y - f.y);
            let left = step;
            while (left >= f.next && step > 0) {
                left -= f.next;
                f.next = shed();
                // Somewhere along the stretch just covered, and nearly still: dust is left behind, not thrown.
                const back = left / step;
                dust.push({
                    x: x - (x - f.x) * back + rand(-3, 3),
                    y: y - (y - f.y) * back + rand(-3, 3),
                    vx: rand(-9, 9),
                    vy: rand(-14, 4),
                    r: rand(0.5, 1.5),
                    // Thinner as it nears the page, so the sentence is never dusty.
                    a: rand(0.5, 1) * (1 - u * 0.6),
                    age: 0,
                    life: rand(0.45, 1.2),
                    // Mostly its own colour, with a speck of the others now and then.
                    tone: Math.random() < 0.7 ? f.tone : tone(),
                });
            }
            f.next -= left;
            f.x = x;
            f.y = y;
            // Once it has reached its place it sheds no more: what is left of the way is only its settling there.
            if (u >= 1) flights.splice(i, 1);
        }
        for (let i = dust.length - 1; i >= 0; i--) {
            const s = dust[i]!;
            s.age += dt;
            if (s.age >= s.life) {
                dust.splice(i, 1);
                continue;
            }
            const drag = Math.exp(-dt * 2.2);
            s.vx *= drag;
            s.vy *= drag;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            const left = 1 - s.age / s.life;
            // White dust on a white page takes the white letters' outline, or it would not be there at all.
            ctx.fillStyle = (s.tone === WHITE && rim) || tones[s.tone] || '#fff';
            ctx.globalAlpha = s.a * left;
            // At this size a square is a dot, and a good deal cheaper to draw.
            ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
        }

        // The letters.
        hush += ((pointed ? 1 : 0) - hush) * Math.min(1, dt * 7);
        const seconds = now / 1000;
        for (let i = motes.length - 1; i >= 0; i--) {
            const m = motes[i]!;
            // A moment's overlap with the copy that takes over on the page, so the letter is never missing for a frame.
            if (m.fly ? now >= m.fly.end : (m.leave && now >= m.leave.at + 18) || (m.gone && now >= m.gone + FADE)) {
                motes.splice(i, 1);
                continue;
            }
            const at = look(m, now);
            if (!m.leave && now > m.born) {
                const lit = pointed?.node === m.node && !m.gone ? 1 : 0;
                if (lit && pointed) {
                    m.lx = pointed.x;
                    m.ly = pointed.y;
                }
                m.lit += (lit - m.lit) * Math.min(1, dt * 9);
                // The pointer finds it where it shows, which is where the tilt has swung it to.
                const dx = m.sx - pointer.x;
                const dy = m.sy - pointer.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < REACH * REACH && d2 > 0.01) {
                    const d = Math.sqrt(d2);
                    const push = (1 - d / REACH) * 180 * dt;
                    m.vx += (dx / d) * push;
                    m.vy += (dy / d) * push;
                }
                // Whatever pushed it, it falls back in with the currents, the near letters carried faster than the far.
                const pace = 0.45 + m.z * 0.9;
                let fx = 0;
                let fy = m.rise;
                for (const w of WAVES) {
                    const flow = Math.cos((w.kx * m.x + w.ky * m.y) / scale + w.turn * seconds + w.at) * w.speed * pace;
                    fx += flow * w.ux;
                    fy += flow * w.uy;
                }
                m.vx += (fx - m.vx) * dt * 1.4;
                m.vy += (fy - m.vy) * dt * 1.4;
                m.x += m.vx * dt;
                m.y += m.vy * dt;
            }
            if (!at || at.alpha <= 0.004) continue;
            const s = m.px ? (at.size ?? m.size * at.grow) : (m.size * at.grow) / DRAWN;
            const angle = at.angle ?? angleAt(m, now);
            const cos = Math.cos(angle) * s * ratio;
            const sin = Math.sin(angle) * s * ratio;
            ctx.setTransform(cos, sin, -sin, cos, at.x * ratio, at.y * ratio);
            if (m.px) {
                // A pixel keeps its own paint; lit, it only shows more clearly.
                ctx.globalAlpha = at.alpha;
                ctx.fillStyle = paint(m.px.color);
                ctx.fillRect(-0.5, -0.5, 1, 1);
                continue;
            }
            const drawn = sprite(m.ch, m.tone);
            ctx.globalAlpha = at.alpha;
            ctx.drawImage(drawn.image, -drawn.w / 2, -drawn.h / 2, drawn.w, drawn.h);
        }
        ctx.globalAlpha = 1;
        // With nothing left in the air there is nothing to draw, and no reason to keep waking up.
        if (motes.length || flights.length || dust.length) start();
    };

    const start = (): void => {
        if (frame || document.hidden) return;
        if (!last) last = performance.now();
        frame = requestAnimationFrame(draw);
    };
    const pause = (): void => {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
    };

    const away = new AbortController();
    const { signal } = away;
    const hand = watchTilt(signal);
    addEventListener('resize', resize, { signal });
    addEventListener(
        'pointermove',
        e => {
            pointer.x = e.clientX;
            pointer.y = e.clientY;
        },
        { passive: true, signal },
    );
    // A tap on the bare page stirs the air: the letters near it scatter, and a little dust goes up.
    addEventListener(
        'pointerdown',
        e => {
            if (!motes.length || (e.target as Element).closest?.('a, button, [role="dialog"]')) return;
            for (const m of motes) {
                if (m.leave) continue;
                const dx = m.sx - e.clientX;
                const dy = m.sy - e.clientY;
                const d = Math.hypot(dx, dy) || 1;
                if (d > STIR) continue;
                const push = (1 - d / STIR) ** 2 * 260;
                m.vx += (dx / d) * push;
                m.vy += (dy / d) * push;
            }
            for (let i = 0; i < 14; i++) {
                const angle = rand(0, TAU);
                const speed = rand(20, 110);
                dust.push({ x: e.clientX, y: e.clientY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 10, r: rand(0.5, 1.4), a: rand(0.5, 1), age: 0, life: rand(0.4, 0.9), tone: tone() });
            }
            start();
        },
        { passive: true, signal },
    );
    // A finger lifted, or a pointer gone from the window, is no longer among the letters.
    const gone = (): void => void (pointer.x = pointer.y = -1e4);
    addEventListener('pointerup', e => e.pointerType !== 'mouse' && gone(), { passive: true, signal });
    addEventListener('pointercancel', gone, { passive: true, signal });
    document.documentElement.addEventListener('pointerleave', gone, { signal });
    document.addEventListener('visibilitychange', () => (document.hidden ? pause() : start()), { signal });

    resize();
    colours();

    return {
        has: node => released.has(node),

        release(node, letters, from, after = 0, pixels = []) {
            released.add(node);
            const now = performance.now();
            // A phone's page is small; its letters are too, so the air never crowds the sentence.
            const phone = width < 640;
            const [small, large] = phone ? [6.5, 14.5] : [7.5, 18.5];
            const loose = (ch: string, px?: Pixel): void => {
                // How near it floats: the near ones are larger, clearer and quicker.
                const near = Math.random() ** 1.35;
                const x = rand(0, width);
                const y = rand(0, height);
                const rise = -(1.5 + near * 3.5);
                motes.push({
                    ch,
                    px,
                    node,
                    tone: tone(),
                    x,
                    y,
                    vx: 0,
                    vy: rise,
                    sx: x,
                    sy: y,
                    rise,
                    z: near,
                    // A loose pixel is a speck beside a letter, though larger than it will be in its picture.
                    size: px ? mix(phone ? 2 : 2.4, phone ? 4 : 5, near) : mix(small, large, near),
                    alpha: px ? mix(0.35, 0.75, near) : mix(0.4, 0.95, near),
                    tilt: px ? rand(-0.8, 0.8) : rand(-0.5, 0.5),
                    rock: rand(0.15, 0.5),
                    rate: rand(0.0003, 0.0009),
                    phase: rand(0, TAU),
                    lit: 0,
                    lx: 0,
                    ly: 0,
                    born: now + after + rand(0, 650),
                    span: rand(1700, 2900),
                    fx: from.left + rand(0.1, 0.9) * from.width - x,
                    fy: from.top + rand(0.3, 0.7) * from.height - y,
                    curl: rand(0.6, 1.4),
                    gone: 0,
                });
            };
            for (const ch of letters) loose(ch);
            for (const px of pixels) loose('', px);
            start();
        },

        point(node, at) {
            pointed = node && at ? { node, x: at.left + at.width / 2, y: at.top + at.height / 2 } : null;
        },

        airFor(node) {
            return {
                take(ch, to, due): Loose | null {
                    const now = performance.now();
                    // Of the letters that would do, the one with furthest to come that can still be there in time; failing that, the nearest.
                    let m: Mote | null = null;
                    let seen: ReturnType<typeof look> = null;
                    let time = 0;
                    let best = -Infinity;
                    for (const one of motes) {
                        if (one.node !== node || one.px || one.ch !== ch || one.leave || one.gone) continue;
                        // One still inside its phrase sets off from there, out of nothing.
                        const at = look(one, now) ?? { x: one.x + one.fx, y: one.y + one.fy, alpha: 0, k: 0, grow: 1 };
                        const takes = timeFor(Math.hypot(to.x - at.x, to.y - at.y));
                        const good = takes <= due - LEAD ? 1e6 + takes : -takes;
                        if (good <= best) continue;
                        best = good;
                        m = one;
                        seen = at;
                        time = takes;
                    }
                    if (!m || !seen) return null;
                    const delay = Math.max(LEAD, due - time);
                    const t = delay / 1000;
                    // It keeps the course it has until then, so where it sets off from is known now.
                    const path = flight({ x: seen.x + m.vx * t, y: seen.y + m.vy * t }, to, { x: m.vx, y: m.vy });
                    m.leave = { at: now + delay, t0: now, ramp: Math.min(140, delay), x: seen.x, y: seen.y, alpha: seen.alpha, k: seen.k, grow: seen.grow };
                    const from = path.at(0);
                    flights.push({ path, t0: now + delay, x: from.x, y: from.y, next: shed(), tone: m.tone });
                    start();
                    return {
                        size: m.size * LIT_GROW,
                        angle: angleAt(m, now + delay),
                        opacity: litAlpha(m),
                        color: tones[m.tone] ?? '#fff',
                        rim: m.tone === WHITE ? rim : '',
                        delay,
                        path,
                    };
                },
                build(to, delay) {
                    const own = motes.filter(m => m.node === node && m.px && !m.leave && !m.gone);
                    if (!own.length) return null;
                    const now = performance.now();
                    let took = 0;
                    for (const m of own) {
                        const px = m.px!;
                        const seen = look(m, now) ?? { x: m.x + m.fx, y: m.y + m.fy, alpha: 0, k: 0, grow: 1 };
                        // They don't all go at once: the picture gathers over a third of a second.
                        const wait = delay + rand(0, 380);
                        const t = wait / 1000;
                        const from = { x: seen.x + m.vx * t, y: seen.y + m.vy * t };
                        const end = { x: to.x + px.x * to.width, y: to.y + px.y * to.height };
                        const path = flight(from, end, { x: m.vx, y: m.vy });
                        m.leave = { at: now + wait, t0: now, ramp: Math.min(140, wait), x: seen.x, y: seen.y, alpha: seen.alpha, k: seen.k, grow: seen.grow };
                        m.fly = { t0: now + wait, end: 0, path, size: m.size * LIT_GROW, cell: px.w * to.width, angle: angleAt(m, now + wait) };
                        took = Math.max(took, wait + path.duration);
                    }
                    // Each stays where it landed until the picture itself has faded in over them all.
                    for (const m of own) m.fly!.end = now + took + 260;
                    start();
                    return took;
                },
            };
        },

        dismiss(node) {
            const now = performance.now();
            for (const m of motes) if (m.node === node && !m.leave && !m.gone) m.gone = now;
        },

        settle() {
            flights.length = 0;
            for (let i = motes.length - 1; i >= 0; i--) if (motes[i]!.leave) motes.splice(i, 1);
        },

        asking: hand.asking,

        stop() {
            pause();
            away.abort();
            canvas.remove();
        },
    };
}
