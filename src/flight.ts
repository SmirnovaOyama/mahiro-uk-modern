// How a letter that was waiting in the air comes to its place in the sentence.
//
// Nothing afloat goes in a straight line at a steady pace, so this doesn't.
// It draws back a little first, as a hand does before it throws. It is carried
// off slowly, then fast, along a curve that bows the same way for every
// letter, so that a phrase coming in turns like a wheel. And it arrives too
// quickly to stop: it runs a little past its place and is pulled back round
// into it.
//
// Two things make that. A carrier point travels the curve at the pace just
// described and stops dead at the place. The letter is tied to the carrier by
// a spring with some slack in it: it trails the carrier down the curve, swings
// wide where the carrier turns, and when the carrier stops it overshoots, is
// hooked round, and settles. The spring is worked through step by step and the
// path kept, so the page (transition.ts) and the air (particles.ts) can each
// ask where the letter is at any moment and be told the same thing.

export interface Point {
    x: number;
    y: number;
}

/** A letter at one moment of its flight. */
export interface Moment extends Point {
    /** How fast it is going, in pixels a second. */
    vx: number;
    vy: number;
    /** How far it has grown from its size in the air (0) to its size on the page (1). It runs a little past 1 as it lands. */
    grown: number;
    /** How much of the tilt it had in the air is left: 1 setting off, 0 at rest, and for a moment less than 0 as it rocks upright. */
    tilt: number;
}

export interface Flight {
    /** Milliseconds from setting off until it first reaches its place. */
    landing: number;
    /** Milliseconds from setting off until it has come to rest there. */
    duration: number;
    at(ms: number): Moment;
}

/** Which way every path bows and every landing hooks: the same way, or the letters of a phrase would cross instead of wheeling. */
const TURN = 1;
/** The spring is worked through this many times a second, and its path kept this many times a second. */
const STEPS = 480;
const KEPT = 120;
/** How hard the spring pulls (its own beats a second, as an angle), and how much of each swing it loses. */
const PULL = 23;
const LOSS = 0.44;
/** How strongly a letter moving against its carrier is turned aside, which is what bends a landing into a hook. */
const HOOK = 13;
/** The part of the way's time spent drawing back and coming forward again. */
const WIND = 0.36;
/** How long it may go on settling, in seconds, before it is simply put in its place. */
const SETTLE = 0.6;

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Milliseconds a letter takes to reach a place `far` pixels off, near enough: what whoever sends it needs, to have it there on time. */
export const timeFor = (far: number): number => 360 + Math.min(far, 900) * 0.52;

/**
 * The way from `from` to `to` for a letter drifting at `velocity` (pixels a
 * second) when it sets off. `chance` gives the numbers from 0 to 1 that make
 * each flight a little its own.
 */
export function flight(from: Point, to: Point, velocity: Point = { x: 0, y: 0 }, chance: () => number = Math.random): Flight {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const far = Math.hypot(dx, dy);

    // The carrier's curve: from here to there by way of a point off to one side.
    const seconds = timeFor(far) / 1000;
    const bow = Math.min(far * (0.24 + chance() * 0.2), 230) * TURN;
    const kx = from.x + dx / 2 + (far ? dy / far : 0) * bow;
    const ky = from.y + dy / 2 - (far ? dx / far : 0) * bow;
    const length = (far + Math.hypot(kx - from.x, ky - from.y) + Math.hypot(to.x - kx, to.y - ky)) / 2 || 1;
    // The way it first heads, which is the way it draws back from.
    const head = Math.hypot(kx - from.x, ky - from.y) || 1;
    const hx = (kx - from.x) / head;
    const hy = (ky - from.y) / head;
    const back = clamp(7 + far * 0.04, 7, 30) * (0.8 + chance() * 0.4);
    // How fast the carrier is still going when it stops: what the letter then runs past its place by, a little further the further it came.
    const past = clamp(3.5 + far * 0.012, 3.5, 10);
    const quick = clamp((past * 46 * seconds) / (3 * length), 0, 0.6);
    const pull = PULL * (0.9 + chance() * 0.2);

    const kept: number[] = [];
    const dt = 1 / STEPS;
    let x = from.x;
    let y = from.y;
    let vx = velocity.x;
    let vy = velocity.y;
    let grown = 0;
    let growing = 0;
    let tilt = 1;
    let tilting = 0;
    let landing = 0;
    for (let i = 0; ; i++) {
        const t = i * dt;
        if (i % (STEPS / KEPT) === 0) kept.push(x, y, vx, vy, grown, tilt);
        const resting = Math.hypot(to.x - x, to.y - y) < 0.3 && Math.hypot(vx, vy) < 6;
        if (t > seconds && (resting || t > seconds + SETTLE)) break;

        // Where the carrier is: slow away, quick in the middle, and still moving when it gets there.
        const p = Math.min(1, t / seconds);
        const went = (1 - quick) * (4 * p ** 3 - 3 * p ** 4) + quick * p ** 3;
        const pace = p < 1 ? ((1 - quick) * 12 * p * p * (1 - p) + quick * 3 * p * p) / seconds : 0;
        const left = 1 - went;
        let cx = left * left * from.x + 2 * went * left * kx + went * went * to.x;
        let cy = left * left * from.y + 2 * went * left * ky + went * went * to.y;
        let cvx = (2 * left * (kx - from.x) + 2 * went * (to.x - kx)) * pace;
        let cvy = (2 * left * (ky - from.y) + 2 * went * (to.y - ky)) * pace;
        // Drawing back first, away from where it is about to go.
        const w = t / (WIND * seconds);
        if (w < 1) {
            const drawn = back * Math.sin(Math.PI * w) ** 2;
            const drawing = (back * Math.PI * Math.sin(2 * Math.PI * w)) / (WIND * seconds);
            cx -= hx * drawn;
            cy -= hy * drawn;
            cvx -= hx * drawing;
            cvy -= hy * drawing;
        }

        // The spring, and the turning aside of whatever moves against the carrier.
        const ax = pull * pull * (cx - x) - 2 * LOSS * pull * vx - HOOK * TURN * (vy - cvy);
        const ay = pull * pull * (cy - y) - 2 * LOSS * pull * vy + HOOK * TURN * (vx - cvx);
        vx += ax * dt;
        vy += ay * dt;
        x += vx * dt;
        y += vy * dt;
        // It has reached its place at the moment it stops getting nearer to it.
        if (!landing && went > 0.9 && (to.x - x) * vx + (to.y - y) * vy <= 0) landing = t;

        // Its size and its tilt follow the carrier on springs of their own, so they too arrive a little late and go a little too far.
        growing += (19 * 19 * (went ** 2.4 - grown) - 2 * 0.5 * 19 * growing) * dt;
        grown += growing * dt;
        tilting += (14 * 14 * (1 - went - tilt) - 2 * 0.4 * 14 * tilting) * dt;
        tilt += tilting * dt;
    }
    kept.push(to.x, to.y, 0, 0, 1, 0);
    const path = Float32Array.from(kept);
    const last = path.length / 6 - 1;
    const duration = (last / KEPT) * 1000;

    return {
        landing: (landing || seconds) * 1000,
        duration,
        at(ms) {
            const place = clamp((ms / 1000) * KEPT, 0, last);
            const i = Math.min(last - 1, Math.floor(place));
            const f = place - i;
            const a = i * 6;
            const b = a + 6;
            const between = (n: number): number => path[a + n]! + (path[b + n]! - path[a + n]!) * f;
            return { x: between(0), y: between(1), vx: between(2), vy: between(3), grown: between(4), tilt: between(5) };
        },
    };
}
