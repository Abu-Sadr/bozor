import React, { useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { AVATARS, type Profile } from './playerProfile';

export const ProfileCard: React.FC<{ profile: Profile; onChange: (p: Profile) => void }> = ({ profile, onChange }) => {
  const { lang } = useTranslation();
  const [open, setOpen] = useState(false);
  const tr = (ru: string, uz: string) => (lang === 'uz' ? uz : ru);
  const games = profile.history;
  const wins = games.filter((g) => g.place === 1).length;
  const best = games.reduce((max, g) => Math.max(max, g.score), 0);
  const rank = games.length >= 15 ? tr('Магнат', 'Magnat')
    : games.length >= 7 ? tr('Предприниматель', 'Tadbirkor')
    : games.length >= 3 ? tr('Торговец', 'Savdogar')
    : tr('Новичок', 'Yangi o‘yinchi');
  const achievements = [
    { done: wins > 0, label: tr('Первая победа', 'Birinchi g‘alaba') },
    { done: games.some((g) => !g.bankrupt), label: tr('Без банкротства', 'Bankrotliksiz') },
    { done: games.some((g) => g.sadaqa > 0), label: tr('Щедрый предприниматель', 'Saxiy tadbirkor') }
  ];

  return (
    <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 text-left">
        <span className="text-3xl">{profile.avatar}</span>
        <span className="flex-1">
          <span className="block font-bold">{profile.name || 'Sardor'}</span>
          <span className="block text-xs text-textSecondary">{rank}</span>
        </span>
        <span className="text-xs font-semibold text-accent">{tr('Изменить', 'Tahrirlash')}</span>
      </button>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            {[[tr('Игр', 'O‘yinlar'), games.length], [tr('Побед', 'G‘alabalar'), wins], [tr('Рекорд', 'Rekord'), best]].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-border bg-surfaceAlt p-2">
                <div className="text-base font-bold">{value}</div>
                <div className="text-textSecondary">{label}</div>
              </div>
            ))}
          </div>
      {open && (
        <div className="space-y-3 text-xs">
          <label className="block text-textSecondary">
            {tr('Ваше имя', 'Ismingiz')}
            <input value={profile.name} maxLength={24} onChange={(e) => onChange({ ...profile, name: e.target.value })}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary" />
          </label>
          <div className="flex flex-wrap gap-2">
            {AVATARS.map((a) => (
              <button key={a} type="button" aria-pressed={profile.avatar === a} onClick={() => onChange({ ...profile, avatar: a })}
                className={`touch-target rounded-xl border text-2xl ${profile.avatar === a ? 'border-accent bg-accentSoft' : 'border-border bg-surfaceAlt'}`}>
                {a}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {achievements.map((a) => (
              <span key={a.label} className={`rounded-lg border px-2 py-1 ${a.done ? 'border-accent text-accent font-semibold' : 'border-border text-textSecondary opacity-60'}`}>
                {a.done ? '✓ ' : '🔒 '}{a.label}
              </span>
            ))}
          </div>
          {games.slice(0, 5).map((g) => (
            <div key={g.id} className="flex justify-between border-t border-border pt-1.5">
              <span>{g.date}</span>
              <span>{g.place}-{tr('место', 'o‘rin')} · {g.score}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
