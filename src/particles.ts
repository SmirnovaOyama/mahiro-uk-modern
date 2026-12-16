// Dust in the light behind the sentence: a few small specks drifting up the
// page, stepping aside from the pointer, and a small scatter of terracotta
// from a phrase as it opens. Drawn on one canvas behind everything; nothing
// here is needed to read the page, so it is left out for anyone who asks for
// less motion and stops while the tab is out of sight.

interface Speck {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    /** Its strongest opacity. */
    a: number;
    /** Where it is in its slow sway and shimmer. */
    phase: number;
    /** Terracotta rather than ink. */
    warm: boolean;
    /** For a speck thrown from a phrase: seconds lived and seconds allowed. Drifting dust has none. */
    age?: number;
    life?: number;
}

export interface Particles {
    /** A scatter from the place a phrase opened. */
    burst(from: DOMRect): void;
    stop(): void;
}

const NONE: Particles = { burst() {}, stop() {} };
const TAU = Math.PI * 2;
/** How near the pointer has to come before the dust moves away. */
const REACH = 110;

export function mountParticles(): Particles {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return NONE;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return NONE;
    canvas.className = 'particles';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    let width = 0;
    let height = 0;
    let warm = '';
    let ink = '';
    const dust: Speck[] = [];
    const sparks: Speck[] = [];
    const pointer = { x: -1e4, y: -1e4 };

    const rand = (min: number, max: number): number => min + Math.random() * (max - min);

    const speck = (anywhere: boolean): Speck => ({
        x: rand(0, width),
        y: anywhere ? rand(0, height) : height + 8,
        vx: rand(-3, 3),
        vy: rand(-11, -4),
        r: rand(0.8, 2.4),
        a: rand(0.25, 0.7),
        phase: rand(0, TAU),
        warm: Math.random() < 0.45,
    });

    const colours = (): void => {
        const style = getComputedStyle(document.documentElement);
        warm = style.getPropertyValue('--illustration-line').trim() || '#c97a5d';
        ink = style.getPropertyValue('--text-muted').trim() || '#777';
    };

    const resize = (): void => {
        const ratio = Math.min(devicePixelRatio || 1, 2);
        width = innerWidth;
        height = innerHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        // A speck for about every 125 by 125 pixels of page, and never a crowd.
        const wanted = Math.min(110, Math.round((width * height) / 16_000));
        while (dust.length < wanted) dust.push(speck(true));
        dust.length = wanted;
    };

    let frame = 0;
    let last = 0;
    let sinceColours = 1;

    const draw = (now: number): void => {
        frame = requestAnimationFrame(draw);
        // A tab coming back from the background would otherwise leap a long way at once.
        const dt = Math.min((now - last) / 1000 || 0, 0.05);
        last = now;
        // The theme can change under the page at any moment; ask again once a second.
        if ((sinceColours += dt) >= 1) {
            sinceColours = 0;
            colours();
        }
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < dust.length; i++) {
            const s = dust[i]!;
            s.phase += dt * 0.6;
            const dx = s.x - pointer.x;
            const dy = s.y - pointer.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < REACH * REACH && d2 > 0.01) {
                const d = Math.sqrt(d2);
                const push = (1 - d / REACH) * 260 * dt;
                s.vx += (dx / d) * push;
                s.vy += (dy / d) * push;
            }
            // Whatever pushed it, it settles back to a slow rise.
            s.vx += (Math.sin(s.phase) * 4 - s.vx) * dt * 1.5;
            s.vy += (-7 - s.vy) * dt * 0.8;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            if (s.y < -8 || s.x < -8 || s.x > width + 8) dust[i] = speck(false);
            ctx.globalAlpha = s.a * (0.7 + 0.3 * Math.sin(s.phase * 1.7));
            ctx.fillStyle = s.warm ? warm : ink;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, TAU);
            ctx.fill();
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i]!;
            s.age! += dt;
            if (s.age! >= s.life!) {
                sparks.splice(i, 1);
                continue;
            }
            // Thrown fast, slowed by the air, then falling a little, like something light.
            const drag = Math.exp(-dt * 2.6);
            s.vx *= drag;
            s.vy = s.vy * drag + 60 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            const left = 1 - s.age! / s.life!;
            ctx.globalAlpha = s.a * left * left;
            ctx.fillStyle = s.warm ? warm : ink;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r * (0.5 + 0.5 * left), 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    };

    const start = (): void => {
        if (frame) return;
        last = performance.now();
        frame = requestAnimationFrame(draw);
    };
    const pause = (): void => {
        cancelAnimationFrame(frame);
        frame = 0;
    };

    const away = new AbortController();
    const { signal } = away;
    addEventListener('resize', resize, { signal });
    addEventListener(
        'pointermove',
        e => {
            pointer.x = e.clientX;
            pointer.y = e.clientY;
        },
        { passive: true, signal },
    );
    // A finger lifted, or a pointer gone from the window, is no longer in the dust's way.
    const gone = (): void => void (pointer.x = pointer.y = -1e4);
    addEventListener('pointerup', e => e.pointerType !== 'mouse' && gone(), { passive: true, signal });
    document.documentElement.addEventListener('pointerleave', gone, { signal });
    document.addEventListener('visibilitychange', () => (document.hidden ? pause() : start()), { signal });

    colours();
    resize();
    if (!document.hidden) start();

    return {
        burst(from) {
            const cx = from.left + from.width / 2;
            const cy = from.top + from.height / 2;
            for (let i = 0; i < 30; i++) {
                const angle = rand(0, TAU);
                const speed = rand(60, 300);
                sparks.push({
                    // From anywhere along the phrase, not one point in its middle.
                    x: cx + rand(-0.5, 0.5) * from.width,
                    y: cy + rand(-0.3, 0.3) * from.height,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed * 0.7 - 50,
                    r: rand(1, 2.8),
                    a: rand(0.55, 0.95),
                    phase: 0,
                    warm: Math.random() < 0.85,
                    age: 0,
                    life: rand(0.7, 1.4),
                });
            }
        },
        stop() {
            pause();
            away.abort();
            canvas.remove();
        },
    };
}
