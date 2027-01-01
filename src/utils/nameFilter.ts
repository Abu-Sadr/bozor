export type NameValidationReason = 'empty' | 'too_short' | 'too_long' | 'profanity' | 'invalid_chars';
export type ValidationResult = { ok: true; value: string } | { ok: false; reason: NameValidationReason };

const banned = [
  'бля', 'хуй', 'пизд', 'еба', 'ебл', 'сука', 'мудак', 'гандон', 'долбо',
  'ахмоқ', 'ахмок', 'харомзода', 'сик', 'фоҳиш', 'фохиш',
  'ahmoq', 'haromzoda', 'sik', 'fohish', 'jalab',
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'asshole', 'bastard', 'motherfucker',
  'бляд', 'нахуй', 'похуй', 'хер', 'хрен'
];
const allow = new Set(['классика', 'ассамблея', 'analysis', 'assistant', 'scunthorpe', 'классный', 'классический']);

function normalize(raw: string): string {
  return raw.normalize('NFKC').trim().toLocaleLowerCase()
    .replace(/[\u200B-\u200F\uFEFF\u2060]/g, '')
    .replace(/[‘’ʻʼ`´]/g, "'")
    .replace(/[аеорсхукмнв]/g, (char) => ({ а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', к: 'k', м: 'm', н: 'h', в: 'b' }[char] ?? char))
    .replace(/[қғўҳ]/g, (char) => ({ қ: 'q', ғ: 'g', ў: 'o', ҳ: 'h' }[char] ?? char))
    .replace(/0/g, 'o').replace(/[!1]/g, 'i').replace(/@/g, 'a').replace(/\$/g, 's')
    .replace(/(\p{L})[\s._\-/]+(?=\p{L})/gu, '$1')
    .replace(/(.)\1{2,}/gu, '$1$1');
}
function hasProfanity(value: string): boolean {
  const base = normalize(value);
  return ['e', 'з'].some((digitThree) => {
    const normalized = base.replace(/3/g, digitThree);
    const words = normalized.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
    const compactWords = normalized.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
    return banned.some((word) => {
      const root = normalize(word);
      return root.length <= 3
        ? words.some((candidate) => !allow.has(candidate) && candidate === root)
        : compactWords.some((candidate) => !allow.has(candidate) && candidate.includes(root));
    });
  });
}

export function validateDisplayName(raw: string, options: { maxLength: number; allowEmpty: boolean }): ValidationResult {
  const value = raw.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF\u2060]/g, '').trim();
  if (!value) return options.allowEmpty ? { ok: true, value: '' } : { ok: false, reason: 'empty' };
  if (Array.from(value).length > options.maxLength) return { ok: false, reason: 'too_long' };
  if ((value.match(/[\p{L}\p{N}]/gu) ?? []).length < 2) return { ok: false, reason: 'too_short' };
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(value)) return { ok: false, reason: 'invalid_chars' };
  if (hasProfanity(value)) return { ok: false, reason: 'profanity' };
  return { ok: true, value };
}
export function validateChatMessage(raw: string, options: { maxLength: number }): ValidationResult {
  const value = raw.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF\u2060]/g, '').trim();
  if (!value) return { ok: false, reason: 'empty' };
  if (Array.from(value).length > options.maxLength) return { ok: false, reason: 'too_long' };
  if (hasProfanity(value)) return { ok: false, reason: 'profanity' };
  return { ok: true, value };
}
