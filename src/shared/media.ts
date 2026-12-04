// The addresses of pictures this site stores (worker/media.ts). A picture
// uploaded with its size known carries it in its name, "…-1600x900.webp", so
// a page can leave the right room for it before it has loaded.

/** A stored picture's key: a month, a name nobody can guess, and perhaps its size. */
export const MEDIA_KEY = /^\d{4}-\d{2}\/[a-f0-9]{16}(?:-(\d{1,5})x(\d{1,5}))?\.[a-z]+$/;

/** The size a stored picture's address says it is, or null for any other address. */
export function mediaSize(src: string): { width: number; height: number } | null {
    const m = src.startsWith('/media/') ? MEDIA_KEY.exec(src.slice('/media/'.length)) : null;
    if (!m?.[1] || !m[2]) return null;
    const width = Number(m[1]);
    const height = Number(m[2]);
    return width > 0 && height > 0 ? { width, height } : null;
}
