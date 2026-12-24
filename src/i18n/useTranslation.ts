import { useAppStore } from '../store/useAppStore';
import { ru } from './ru';
import { uz } from './uz';
import type { TranslationDict } from './types';

export function useTranslation(): {
  t: TranslationDict;
  lang: 'ru' | 'uz';
} {
  const lang = useAppStore((s) => s.language);
  return {
    t: lang === 'uz' ? uz : ru,
    lang
  };
}