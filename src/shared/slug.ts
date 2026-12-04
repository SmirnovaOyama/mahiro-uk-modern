// Addresses made from titles. Apart from markdown.ts so the editor can make
// them without carrying the markdown and math renderers.
import { pinyin } from 'pinyin-pro';

/** The longest an address may be. Pinyin runs to about four letters a character, so a long Chinese title still fits whole. */
export const SLUG_MAX = 120;

/** Whether any of it is written in Chinese characters. */
export const hasHan = (s: string): boolean => /\p{Script=Han}/u.test(s);

/** Chinese read out in pinyin, a syllable at a time and without tones; anything else is left as it is. */
const romanise = (s: string): string => (hasHan(s) ? pinyin(s, { toneType: 'none', type: 'array', nonZh: 'consecutive', v: true }).join(' ') : s);

/** Russian in Latin letters, the way a passport writes it, so an address isn't a run of percent signs when pasted. */
const CYRILLIC: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
    р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'iu', я: 'ia',
};
const latinise = (s: string): string => s.replace(/[а-яё]/g, c => CYRILLIC[c] ?? c);

/**
 * "Hello, World!" → "hello-world"; "广式肠粉" → "guang-shi-chang-fen".
 * Chinese is written in pinyin, so an address is plain letters wherever it is
 * pasted, and so is Russian; letters of other scripts are kept. One that would run too long
 * stops at the end of a word.
 */
export const slugify = (s: string): string => {
    const slug = latinise(romanise(s.normalize('NFKC')).toLowerCase())
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
    if (slug.length <= SLUG_MAX) return slug;
    const cut = slug.slice(0, SLUG_MAX + 1).lastIndexOf('-');
    return slug.slice(0, cut > SLUG_MAX / 2 ? cut : SLUG_MAX).replace(/-+$/, '');
};

export const SLUG = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;
