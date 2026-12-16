// How the page is being held. A phone says how it is tilted; on a screen with
// a mouse, where the pointer is stands in for that. Either way the answer is
// two numbers from -1 to 1, across and along the screen, with 0 for level: the
// air behind the sentence (particles.ts) turns with them, so that it has depth.
//
// A phone held at any angle counts as level: only the turning away from how it
// was being held is reported, and a new way of holding it becomes level in its
// turn after a few seconds.

export interface Tilt {
    x: number;
    y: number;
}

/** Degrees of turning that count as all the way over. */
const FULL = 16;
/** Milliseconds a new way of holding the phone takes to become level. */
const SETTLE = 5000;
/** How far the mouse at the edge of the window counts as tilting it. */
const MOUSE = 0.6;

const clamp = (n: number): number => Math.min(1, Math.max(-1, n));

/** Safari on a phone hands its tilt over only when asked, and asks its owner in turn. */
type Asking = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Starts listening; returns how to read the tilt as it is now. */
export function watchTilt(signal: AbortSignal): () => Tilt {
    const tilt: Tilt = { x: 0, y: 0 };
    if (typeof DeviceOrientationEvent === 'undefined') return () => tilt;

    let level: { across: number; along: number } | null = null;
    let heard = 0;
    /** Once the phone itself has answered, the pointer no longer speaks for it. */
    let sensed = false;

    const turned = (event: DeviceOrientationEvent): void => {
        if (event.beta === null || event.gamma === null) return;
        sensed = true;
        // Which of the phone's two tilts runs across the screen depends on which way up it is held.
        const way = screen.orientation?.angle ?? 0;
        const [across, along] =
            way === 90 ? [event.beta, -event.gamma] : way === 270 ? [-event.beta, event.gamma] : way === 180 ? [-event.gamma, -event.beta] : [event.gamma, event.beta];
        const now = performance.now();
        if (!level) level = { across, along };
        else {
            const k = 1 - Math.exp(-(now - heard) / SETTLE);
            level.across += (across - level.across) * k;
            level.along += (along - level.along) * k;
        }
        heard = now;
        tilt.x = clamp((across - level.across) / FULL);
        tilt.y = clamp((along - level.along) / FULL);
    };
    const listen = (): void => {
        removeEventListener('deviceorientation', turned);
        addEventListener('deviceorientation', turned, { passive: true, signal });
    };
    // A phone that hands its tilt over unasked is heard from the start.
    listen();

    const ask = (DeviceOrientationEvent as Asking).requestPermission;
    if (typeof ask === 'function') {
        // Where it has to be asked for, that may only be done in answer to a tap, so
        // the first tap on anything that takes one asks: a phrase, most likely, which
        // opens as it would anyway while the phone puts its question. Refused for not
        // being a tap, it waits for the next; once allowed, it listens afresh.
        let asked = false;
        document.addEventListener(
            'click',
            () => {
                if (asked) return;
                asked = true;
                ask.call(DeviceOrientationEvent).then(
                    answer => {
                        if (answer === 'granted') listen();
                    },
                    () => {
                        asked = false;
                    },
                );
            },
            { passive: true, signal },
        );
    }

    // A mouse leans the air away from itself, as if the head had moved with the hand.
    addEventListener(
        'pointermove',
        event => {
            if (sensed || event.pointerType !== 'mouse') return;
            tilt.x = -clamp((event.clientX / innerWidth) * 2 - 1) * MOUSE;
            tilt.y = -clamp((event.clientY / innerHeight) * 2 - 1) * MOUSE;
        },
        { passive: true, signal },
    );

    return () => tilt;
}
