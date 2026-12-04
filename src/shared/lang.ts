// Which language a piece of writing is in, told from its letters, so a page
// can say so in `lang`: screen readers pick the right voice, browsers the
// right hyphenation and type. Only the scripts this site is written in.

export type TextLang = 'en' | 'zh' | 'ja' | 'ru';

const count = (s: string, re: RegExp): number => s.match(re)?.length ?? 0;

/**
 * The language most of `text` is written in. Chinese and Japanese say much
 * more per character than an alphabet does, so a Han character weighs as
 * three letters; any kana among them makes it Japanese.
 */
export function detectLang(text: string): TextLang {
    const sample = text.slice(0, 6000);
    const han = count(sample, /\p{Script=Han}/gu);
    const kana = count(sample, /[\p{Script=Hiragana}\p{Script=Katakana}]/gu);
    const cyrillic = count(sample, /\p{Script=Cyrillic}/gu);
    const latin = count(sample, /\p{Script=Latin}/gu);
    const cjk = (han + kana) * 3;
    if (cjk > latin && cjk > cyrillic) return kana * 10 > han ? 'ja' : 'zh';
    if (cyrillic > latin) return 'ru';
    return 'en';
}

/** Markdown with the parts that are never prose taken out: code, math, addresses. */
export const proseOf = (markdown: string): string =>
    markdown
        .replace(/(```|~~~)[\s\S]*?\1/g, ' ')
        .replace(/\$\$[\s\S]*?\$\$/g, ' ')
        .replace(/`[^`\n]*`/g, ' ')
        .replace(/\]\([^)]*\)/g, ']')
        .replace(/https?:\/\/\S+/g, ' ');
