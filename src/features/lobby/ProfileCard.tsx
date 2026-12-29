import React, { useRef, useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import type { Profile } from './playerProfile';

export const ProfileCard: React.FC<{ profile: Profile; onChange: (p: Profile) => void }> = ({ profile, onChange }) => {
  const { t, lang } = useTranslation();
  const [editingName, setEditingName] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const games = profile.history;
  const wins = games.filter((g) => g.place === 1).length;
  const best = games.reduce((max, g) => Math.max(max, g.score), 0);
  const winRate = games.length ? (wins / games.length) * 100 : 0;
  const displayName = profile.name.trim();
  const monogram = Array.from(displayName)[0]?.toLocaleUpperCase() || 'B';

  const updateName = (name: string) => onChange({ ...profile, name });
  const handleAvatar = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const imageUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const sx = (image.naturalWidth - side) / 2;
      const sy = (image.naturalHeight - side) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(image, sx, sy, side, side, 0, 0, 512, 512);
        onChange({ ...profile, avatar: canvas.toDataURL('image/jpeg', 0.82) });
      }
      URL.revokeObjectURL(imageUrl);
      event.target.value = '';
    };
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      event.target.value = '';
    };
    image.src = imageUrl;
  };

  const stats = [
    { label: t.profile_games, value: String(games.length), progress: games.length ? Math.min(100, games.length * 5) : 0 },
    { label: t.profile_win_rate, value: `${Number(winRate.toFixed(1))}%`, progress: winRate },
    { label: t.profile_record, value: String(best), progress: best > 0 ? 100 : 0 }
  ];

  return (
    <section className="rounded-3xl border border-border bg-surface p-4 sm:p-5 space-y-4">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" onClick={() => fileInput.current?.click()} aria-label={t.profile_change_avatar} title={t.profile_change_avatar}
          className="relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-full border-2 border-accent bg-accent text-accentText flex items-center justify-center text-3xl font-bold shadow-sm">
          {profile.avatar ? <img src={profile.avatar} alt="" className="h-full w-full object-cover" /> : monogram}
        </button>
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={handleAvatar} />
        <div className="min-w-0 flex-1">
          {editingName ? (
            <input autoFocus value={profile.name} maxLength={24} aria-label={t.profile_name}
              onChange={(event) => updateName(event.target.value)} onBlur={() => setEditingName(false)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === 'Escape') setEditingName(false); }}
              className="w-full min-h-[40px] rounded-xl border border-accent bg-surfaceAlt px-3 text-base font-bold text-textPrimary" />
          ) : (
            <button type="button" onClick={() => setEditingName(true)} className="block max-w-full truncate text-left text-base font-bold text-textPrimary">
              {displayName || t.profile_name}
            </button>
          )}
          <div className="mt-1 text-xs font-medium text-textSecondary">{t.profile_newbie}</div>
          <button type="button" onClick={() => setEditingName(true)} className="mt-1 text-xs font-semibold text-accent">{t.profile_rename}</button>
        </div>
        {profile.avatar && (
          <button type="button" onClick={() => onChange({ ...profile, avatar: '' })} className="self-start rounded-lg px-2 py-1 text-[11px] text-textSecondary hover:text-textPrimary">
            {t.profile_reset_avatar}
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {stats.map((stat) => (
          <div key={stat.label} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
            <div className="relative flex aspect-square w-full max-w-[104px] items-center justify-center">
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" className="text-border" strokeOpacity="0.7" strokeWidth="5" />
                <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" className="text-accent" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${Math.max(0, Math.min(100, stat.progress)) * 2.764} 276.4`} />
              </svg>
              <span className="max-w-full px-1 text-lg font-extrabold tabular-nums text-textPrimary sm:text-xl">{stat.value}</span>
            </div>
            <span className="text-[11px] font-semibold leading-tight text-textSecondary sm:text-xs">{stat.label}</span>
          </div>
        ))}
      </div>

      {games.length > 0 && (
        <div className="space-y-1.5 border-t border-border pt-3">
          <div className="text-xs font-bold text-textSecondary">{t.profile_recent_games}</div>
          {games.slice(0, 3).map((game) => (
            <div key={game.id} className="flex justify-between gap-3 text-xs">
              <span className="text-textSecondary">{game.date}</span>
              <span className="font-medium">{game.place} {lang === 'uz' ? "o'rin" : 'место'} · {game.score}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
