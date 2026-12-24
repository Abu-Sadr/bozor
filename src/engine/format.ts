import type { Language } from './types';

const NBSP = '\u00A0';

export function formatInteger(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const sign = rounded < 0 ? '-' : '';
  const absStr = Math.abs(rounded).toString();
  const grouped = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${grouped}`;
}

export function formatUzs(value: number, lang: Language = 'ru'): string {
  const unit = lang === 'uz' ? "so'm" : 'сум';
  return `${formatInteger(value)}${NBSP}${unit}`;
}

export function formatUzsCompact(value: number, lang: Language = 'ru'): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  const unit = lang === 'uz' ? "so'm" : 'сум';
  const mln = lang === 'uz' ? 'mln' : 'млн';
  const mlrd = lang === 'uz' ? 'mlrd' : 'млрд';

  if (abs >= 1_000_000_000) {
    const num = (abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '');
    return `${sign}${num}${NBSP}${mlrd}${NBSP}${unit}`;
  }
  if (abs >= 1_000_000) {
    const num = (abs / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${sign}${num}${NBSP}${mln}${NBSP}${unit}`;
  }
  return formatUzs(rounded, lang);
}