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

/** The hand the page is held in. */
export interface Hand {
    /** How it is tilting the page now. */
    tilt(): Tilt;
    /**
     * During the tap at which the phone puts its question (may this page know
     * how it is held?): a promise that the question has been answered, either
     * way. Null at every other moment.
     */
    asking(): Promise<void> | null;
}

/** Starts listening. */
export function watchTilt(signal: AbortSignal): Hand {
    const tilt: Tilt = { x: 0, y: 0 };
    let put: Promise<void> | null = null;
    const hand: Hand = { tilt: () => tilt, asking: () => put };
    if (typeof DeviceOrientationEvent === 'undefined') return hand;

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
        // the first tap on anything that takes one asks, before the tap reaches what
        // it was meant for. The phone puts its question over the page, so a phrase
        // tapped then waits for the answer (`asking`) rather than open unseen behind
        // it. Refused for not being a tap, the asking waits for the next; once
        // allowed, the tilt is listened for afresh.
        let asked = false;
        document.addEventListener(
            'click',
            () => {
                if (asked) return;
                asked = true;
                put = ask.call(DeviceOrientationEvent).then(
                    answer => {
                        if (answer === 'granted') listen();
                    },
                    () => {
                        asked = false;
                    },
                );
                // Only this tap waits on it: a phone that never answered would otherwise hold every tap after.
                setTimeout(() => (put = null));
            },
            { capture: true, signal },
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

    return hand;
}
