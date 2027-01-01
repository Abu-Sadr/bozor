import React, { useRef, useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import {
  computeProfileStats,
  isRecordMvp,
  isRecordWin,
  loadProfile,
  mergeHistory,
  type Profile
} from './playerProfile';
import { validateDisplayName } from '../../utils/nameFilter';

export const ProfileCard: React.FC<{ profile: Profile; onChange: (p: Profile) => void }> = ({
  profile,
  onChange
}) => {
  const { t } = useTranslation();
  const certifiedEntrepreneur = useAppStore((s) => s.certifiedEntrepreneur);
  useAppStore((s) => s.gameState?.phase);
  useAppStore((s) => s.roomOverlayOpen);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [nameError, setNameError] = useState(false);
  const [nameResetNotice, setNameResetNotice] = useState(profile.nameResetReason === 'invalid');
  const cancelEdit = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const games = mergeHistory(loadProfile().history, profile.history);
  const statsData = computeProfileStats(games);
  const displayName = profile.name.trim();
  const monogram = Array.from(displayName)[0]?.toLocaleUpperCase() || 'B';
  const rankTitle = t[statsData.currentRank.labelKey];
  const rankLevelLabel = t.profile_rank_badge.replace(
    '{level}',
    String(statsData.currentRank.level)
  );
  const winRateDisplay = `${Number(statsData.winRate.toFixed(1))}%`;

  const commitName = () => {
    const result = validateDisplayName(draftName, { maxLength: 24, allowEmpty: false });
    if (!result.ok) {
      setDraftName(profile.name);
      setNameError(true);
    } else {
      onChange({ ...profile, history: games, name: result.value, nameResetReason: undefined });
      setNameError(false);
      setNameResetNotice(false);
    }
    setEditingName(false);
  };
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
        onChange({ ...profile, history: games, avatar: canvas.toDataURL('image/jpeg', 0.82) });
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
    { label: t.profile_games, value: String(statsData.gamesCount), hint: '' },
    { label: t.profile_win_rate, value: winRateDisplay, hint: t.profile_win_rate_hint },
    { label: t.profile_mvp, value: String(statsData.mvpCount), hint: t.profile_mvp_hint }
  ];

  const nextRank = statsData.nextRank;

  return (
    <section className="rounded-3xl border border-border bg-surface p-4 sm:p-5 space-y-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          aria-label={t.profile_change_avatar}
          title={t.profile_change_avatar}
          className="relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-full border-2 border-accent bg-accent text-accentText flex items-center justify-center text-3xl font-bold shadow-sm"
        >
          {profile.avatar ? (
            <img src={profile.avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            monogram
          )}
        </button>
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={handleAvatar} />
        <div className="min-w-0 flex-1">
          {editingName ? (
            <input
              autoFocus
              value={draftName}
              maxLength={24}
              aria-label={t.profile_name}
              onChange={(event) => setDraftName(event.target.value)}
              onBlur={() => { if (cancelEdit.current) { cancelEdit.current = false; return; } commitName(); }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitName();
                if (event.key === 'Escape') { cancelEdit.current = true; setDraftName(profile.name); setNameError(false); setEditingName(false); }
              }}
              className="w-full min-h-[40px] rounded-xl border border-accent bg-surfaceAlt px-3 text-base font-bold text-textPrimary"
            />
          ) : (
            <button
              type="button"
              onClick={() => { setDraftName(profile.name); setNameError(false); setEditingName(true); }}
              className="block max-w-full truncate text-left text-base font-bold text-textPrimary"
            >
              {displayName || t.profile_name}
            </button>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-accentText">
              {rankLevelLabel}
            </span>
            <span className="text-xs font-semibold text-textSecondary">{rankTitle}</span>
          </div>
          {nameError && <p role="alert" className="mt-1 text-xs text-danger">{t.lobby_invalid_display_name}</p>}
          {nameResetNotice && <p role="alert" className="mt-1 text-xs text-danger">{t.profile_name_reset}</p>}
          {certifiedEntrepreneur && (
            <div className="mt-1.5 inline-flex max-w-full items-center rounded-full border border-accent bg-surfaceAlt px-2.5 py-0.5 text-[11px] font-semibold text-textPrimary">
              <span className="truncate">{t.badge_certified}</span>
            </div>
          )}
        </div>
        {profile.avatar && (
          <button
            type="button"
            onClick={() => onChange({ ...profile, history: games, avatar: '' })}
            className="self-start rounded-lg px-2 py-1 text-[11px] text-textSecondary hover:text-textPrimary"
          >
            {t.profile_reset_avatar}
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {stats.map((stat) => (
          <div key={stat.label} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
            <div className="relative flex aspect-square w-full max-w-[104px] items-center justify-center rounded-full border-[5px] border-accent bg-surface">
              <span className="max-w-full px-1 text-lg font-extrabold tabular-nums text-textPrimary sm:text-xl">
                {stat.value}
              </span>
            </div>
            <span className="text-[11px] font-semibold leading-tight text-textSecondary sm:text-xs">
              {stat.label}
            </span>
            {stat.hint && (
              <span className="text-[10px] leading-tight text-textSecondary">
                {stat.hint}
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-surfaceAlt p-3 space-y-2">
        {nextRank ? (
          <>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate font-semibold text-textPrimary">
                {t.profile_next_rank}: {t[nextRank.labelKey]}
              </span>
              <span className="shrink-0 font-bold tabular-nums text-accent">
                {statsData.progressPct}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${Math.max(0, Math.min(100, statsData.progressPct))}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-textSecondary tabular-nums">
              <span>
                {t.profile_games}: {statsData.gamesCount}/{nextRank.minGames}
              </span>
              {nextRank.minWinRate > 0 && (
                <span>
                  {t.profile_win_rate}: {winRateDisplay}/{nextRank.minWinRate}%
                </span>
              )}
              {nextRank.minMvp > 0 && (
                <span>
                  {t.profile_mvp}: {statsData.mvpCount}/{nextRank.minMvp}
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="text-xs font-semibold text-accent">{t.profile_max_rank}</div>
        )}
      </div>

      {games.length > 0 && (
        <div className="space-y-1.5 border-t border-border pt-3">
          <div className="text-xs font-bold text-textSecondary">{t.profile_recent_games}</div>
          {games.slice(0, 3).map((game) => {
            const win = isRecordWin(game);
            const mvp = isRecordMvp(game);
            const placeText = game.totalPlayers
              ? `${game.place}/${game.totalPlayers} ${t.profile_place_short}`
              : `${game.place} ${t.profile_place_short}`;
            return (
              <div key={game.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="shrink-0 text-textSecondary">{game.date}</span>
                <div className="flex min-w-0 items-center gap-1.5">
                  {mvp && (
                    <span className="shrink-0 rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accentText">
                      {t.profile_mvp}
                    </span>
                  )}
                  <span
                    className={`truncate font-medium tabular-nums ${
                      win ? 'text-textPrimary' : 'text-textSecondary'
                    }`}
                  >
                    {placeText} · {game.score}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
