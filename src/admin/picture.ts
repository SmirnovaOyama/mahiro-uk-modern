// A picture on its way to the site: measured, so the page can leave room for
// it, and brought down to a size a phone can carry if it is far larger than
// any screen shows it.

/** The longest side a picture in an article keeps; the column is 704px wide, so this is sharp at 3x. */
export const MAX_SIDE = 2400;

export interface Fitted {
    blob: Blob;
    /** 0 when the browser couldn't measure it. */
    width: number;
    height: number;
}

/**
 * Measures a picture, and redraws one with a side over MAX_SIDE at that size.
 * Drawings (SVG) and animations (GIF) are measured but never redrawn, and a
 * picture that can't be read here goes up untouched.
 */
export async function fitPicture(file: Blob): Promise<Fitted> {
    const address = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = address;
        await img.decode();
        const { naturalWidth: width, naturalHeight: height } = img;
        if (!width || !height) return { blob: file, width: 0, height: 0 };
        const scale = MAX_SIDE / Math.max(width, height);
        if (scale >= 1 || file.type === 'image/svg+xml' || file.type === 'image/gif') return { blob: file, width, height };

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return { blob: file, width, height };
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const encode = (type: string): Promise<Blob | null> => new Promise(done => canvas.toBlob(done, type, 0.9));
        // WebP where the browser can write it (it keeps transparency); otherwise JPEG for photographs, PNG for the rest.
        const webp = await encode('image/webp');
        const blob = webp?.type === 'image/webp' ? webp : await encode(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
        // Kept only if it is actually lighter.
        return blob && blob.size < file.size ? { blob, width: canvas.width, height: canvas.height } : { blob: file, width, height };
    } catch {
        return { blob: file, width: 0, height: 0 };
    } finally {
        URL.revokeObjectURL(address);
    }
}
