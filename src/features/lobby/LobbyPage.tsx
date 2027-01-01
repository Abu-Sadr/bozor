import React, { useEffect, useState } from 'react';
import { IconStorefront } from '../../components/Icons';
import { LOBBY_CASES, LOBBY_CASE_LIST, type CaseId } from '../../data/cases';
import { CITY_LIST } from '../../data/cities';
import { INDUSTRY_LIST, getEffectiveCityIndustry } from '../../data/industries';
import { ROUND_DURATION_OPTIONS, ROUND_DURATION_SECONDS, TOTAL_ROUNDS_OPTIONS } from '../../engine/constants';
import { formatUzs, formatUzsCompact } from '../../engine/format';
import type {
  BotDifficulty,
  CityId,
  ElectionInterval,
  FirmCountOption,
  IndustryId,
  RulerPreset,
  TimerOption,
  TotalRoundsOption
} from '../../engine/types';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { getActiveTransport } from '../../transport';
import { isSupabaseConfigured } from '../../transport/supabaseClient';
import { RoomCreationError } from '../../transport/supabaseTransport';
import type { PublicRoomSummary } from '../../transport/types';
import { playSfx } from '../../utils/sfx';
import { validateDisplayName } from '../../utils/nameFilter';
import { ProfileCard } from './ProfileCard';
import { loadProfile, saveProfile, type Profile } from './playerProfile';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const LobbyPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const onlineMode = useAppStore((s) => s.onlineMode);
  const setOnlineMode = useAppStore((s) => s.setOnlineMode);
  const createGameRoom = useAppStore((s) => s.createGameRoom);
  const joinGameRoom = useAppStore((s) => s.joinGameRoom);

  const [profile, setProfile] = useState(loadProfile);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const playerName = profile.name;
  const [roomName, setRoomName] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [nameAlert, setNameAlert] = useState(false);
  const updateProfile = (next: Profile) => {
    // историю берём из хранилища, чтобы не затереть свежий результат
    const merged = { ...next, history: loadProfile().history };
    setProfile(merged);
    saveProfile(merged);
  };
  const [cityId, setCityId] = useState<CityId>('tashkent');
  const [industryId, setIndustryId] = useState<IndustryId>('bakery');
  const [caseId, setCaseId] = useState<CaseId>('free_market');
  const [firmCount, setFirmCount] = useState<FirmCountOption>(6);
  const [rulerPreset, setRulerPreset] = useState<RulerPreset>('neoclassic');
  const [electionInterval, setElectionInterval] = useState<ElectionInterval>(3);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('normal');
  const [timerSeconds, setTimerSeconds] = useState<TimerOption>(ROUND_DURATION_SECONDS);
  const [totalRounds, setTotalRounds] = useState<TotalRoundsOption>(5);
  const [seed, setSeed] = useState(() => Math.floor(1000 + Math.random() * 9000));

  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<'not_found' | 'request_failed' | null>(null);
  const [createError, setCreateError] = useState<'service' | 'connection' | 'local' | null>(null);
  const [createCode, setCreateCode] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState(false);

  const selectedCase = LOBBY_CASES[caseId];

  useEffect(() => {
    if (!showJoin || !onlineMode || !isSupabaseConfigured) return;
    let cancelled = false;
    let inFlight = false;
    const refreshRooms = async () => {
      if (inFlight) return;
      inFlight = true;
      setRoomsLoading(true);
      try {
        const rooms = await getActiveTransport(true).listPublicRooms();
        if (!cancelled) {
          setPublicRooms(rooms);
          setRoomsError(false);
        }
      } catch (error) {
        console.error('Failed to load public rooms', error);
        if (!cancelled) setRoomsError(true);
      } finally {
        inFlight = false;
        if (!cancelled) setRoomsLoading(false);
      }
    };
    void refreshRooms();
    const timer = window.setInterval(() => void refreshRooms(), 12_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [showJoin, onlineMode]);

  const handleSelectCase = (id: CaseId) => {
    const preset = LOBBY_CASES[id];
    setCaseId(id);
    setCityId(preset.defaultCityId);
    setIndustryId(preset.defaultIndustryId);
    setRulerPreset(preset.defaultRuler);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const validPlayerName = validateDisplayName(playerName, { maxLength: 24, allowEmpty: false });
    const validRoomName = validateDisplayName(roomName, { maxLength: 40, allowEmpty: true });
    if (!validPlayerName.ok || (onlineMode && !validRoomName.ok)) {
      setNameAlert(true);
      return;
    }
    setNameAlert(false);
    if (isSubmitting) return;
    setIsSubmitting(true);
    setCreateError(null);
    setJoinError(null);
    try {
      await createGameRoom(
        {
          roomCode: generateRoomCode(),
          roomName: onlineMode ? ((validRoomName.ok ? validRoomName.value : '') || (lang === 'uz' ? 'Bozor' : 'Рынок')) : undefined,
          isPublic: onlineMode ? isPublic : undefined,
          cityId,
          industryId,
          caseId,
          firmCount,
          rulerPreset,
          timerSeconds,
          electionInterval,
          learningMode: true,
          totalRounds,
          botDifficulty,
          seed,
          electionsEnabled: onlineMode
        },
        validPlayerName.value,
        validPlayerName.value
      );
      playSfx('confirm', sfxEnabled);
    } catch (error) {
      console.error('Failed to create room', error);
      setCreateError(!onlineMode ? 'local' : error instanceof RoomCreationError && error.stage === 'request' && error.status !== undefined ? 'service' : 'connection');
      setCreateCode(error instanceof RoomCreationError ? (error.stage === 'session' ? 'ROOM-SESSION' : error.stage === 'state' ? 'ROOM-STATE' : 'ROOM-REQUEST') + (error.status ? '-' + error.status : '') : 'ROOM-LOCAL');
      playSfx('alert', sfxEnabled);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const validPlayerName = validateDisplayName(playerName, { maxLength: 24, allowEmpty: false });
    if (!validPlayerName.ok) {
      setNameAlert(true);
      return;
    }
    setNameAlert(false);
    if (isSubmitting) return;
    setIsSubmitting(true);
    setJoinError(null);
    setCreateError(null);
    try {
      const ok = await joinGameRoom(
        joinCode,
        validPlayerName.value,
        validPlayerName.value
      );
      if (!ok) {
        playSfx('alert', sfxEnabled);
        setJoinError('not_found');
      } else {
        playSfx('confirm', sfxEnabled);
      }
    } catch (error) {
      console.error('Failed to join room', error);
      playSfx('alert', sfxEnabled);
      setJoinError('request_failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (showCreate) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => { setShowCreate(false); window.scrollTo(0, 0); }}
          className="touch-target rounded-xl border border-border bg-surface px-4 text-sm font-semibold"
        >
          ← {lang === 'uz' ? 'Orqaga' : 'Назад'}
        </button>
      <div className="bg-surface border border-border rounded-2xl p-4 space-y-2">
        <div className="text-xs font-bold text-textSecondary">{t.lobby_transport_mode}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setOnlineMode(false)}
            className={`touch-target px-3 py-2 rounded-xl border text-xs font-semibold ${
              !onlineMode
                ? 'bg-accent text-accentText border-accent'
                : 'bg-surfaceAlt border-border text-textPrimary'
            }`}
          >
            {t.lobby_mode_local}
          </button>
          <button
            type="button"
            disabled={!isSupabaseConfigured}
            onClick={() => setOnlineMode(true)}
            className={`touch-target px-3 py-2 rounded-xl border text-xs font-semibold disabled:opacity-45 ${
              onlineMode && isSupabaseConfigured
                ? 'bg-accent text-accentText border-accent'
                : 'bg-surfaceAlt border-border text-textPrimary'
            }`}
          >
            {t.lobby_mode_online}
          </button>
        </div>
        {!isSupabaseConfigured && (
          <p className="text-[11px] text-textSecondary">{t.lobby_online_unconfigured}</p>
        )}
      </div>

      {onlineMode && <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <label className="block text-xs font-semibold text-textSecondary">
          {lang === 'uz' ? 'Xona nomi' : 'Название комнаты'}
          <input value={roomName} onChange={(event) => setRoomName(event.target.value)} maxLength={40}
            placeholder={lang === 'uz' ? 'Masalan: Toshkent bozori' : 'Например: Рынок Ташкента'}
            className="mt-1 w-full min-h-[44px] rounded-xl border border-border bg-surfaceAlt px-3 text-sm text-textPrimary" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={isPublic} onClick={() => setIsPublic(true)}
            className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${isPublic ? 'border-accent bg-accent text-accentText' : 'border-border bg-surfaceAlt'}`}>
            {lang === 'uz' ? 'Ochiq' : 'Открытая'}
          </button>
          <button type="button" aria-pressed={!isPublic} onClick={() => setIsPublic(false)}
            className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${!isPublic ? 'border-accent bg-accent text-accentText' : 'border-border bg-surfaceAlt'}`}>
            {lang === 'uz' ? 'Yopiq' : 'Закрытая'}
          </button>
        </div>
      </div>}


      <form onSubmit={handleCreate} className="space-y-4">
        <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <label className="block text-xs font-bold text-textSecondary">
            {t.lobby_choose_case}
            <select
              value={caseId}
              onChange={(e) => handleSelectCase(e.target.value as CaseId)}
              className="w-full mt-1.5 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
            >
              {LOBBY_CASE_LIST.map((c) => (
                <option key={c.id} value={c.id}>
                  {lang === 'uz' ? c.titleUz : c.titleRu}
                </option>
              ))}
            </select>
          </label>
          <div className="p-3 rounded-xl bg-surfaceAlt border border-border text-xs space-y-1.5">
            <div>
              <strong>{t.lobby_case_goal}:</strong> {lang === 'uz' ? selectedCase.goalUz : selectedCase.goalRu}
            </div>
            <div>
              <strong>{t.lobby_case_questions}:</strong>
              <ul className="list-disc pl-4 mt-1 space-y-0.5 text-textSecondary">
                {(lang === 'uz' ? selectedCase.questionsUz : selectedCase.questionsRu).map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-4 space-y-2.5">
          <div className="text-xs font-bold text-textSecondary flex items-center gap-1.5">
            <IconStorefront className="w-4 h-4 text-accent" />
            <span>{t.lobby_choose_industry}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {INDUSTRY_LIST.map((ind) => {
              const active = industryId === ind.id;
              return (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => setIndustryId(ind.id)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    active
                      ? 'border-accent bg-accent text-accentText'
                      : 'border-border bg-surfaceAlt text-textPrimary hover:border-accent'
                  }`}
                >
                  {t[`industry_${ind.id}`]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-bold px-1">{t.lobby_choose_city}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {CITY_LIST.map((city) => {
              const selected = cityId === city.id;
              const eff = getEffectiveCityIndustry(city.id, industryId);
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => {
                    playSfx('click', sfxEnabled);
                    setCityId(city.id);
                  }}
                  className={`text-left p-4 rounded-2xl border transition-colors flex flex-col justify-between gap-2 min-h-[140px] ${
                    selected
                      ? 'border-accent bg-surface ring-2 ring-accent/30'
                      : 'border-border bg-surface hover:border-accent/60'
                  }`}
                >
                  <div>
                    <div className="font-bold text-base flex items-center justify-between">
                      <span>{t[`city_${city.id}`]}</span>
                      {selected && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent text-accentText">
                          ✓
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-textSecondary mt-1">
                      {t[`city_${city.id}_desc`]}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-border text-[11px] space-y-0.5">
                    <div className="flex justify-between">
                      <span className="text-textSecondary">{t.lobby_fc_short}:</span>
                      <strong>{formatUzsCompact(eff.fixedCost, lang)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-textSecondary">{t.lobby_avc_short}:</span>
                      <strong>{formatUzs(eff.avc, lang)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-textSecondary">{t.lobby_wallet_short}:</span>
                      <strong>{formatUzsCompact(eff.walletBase, lang)}</strong>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="text-xs font-medium text-textSecondary">
            {t.lobby_firms_count}
            <select
              value={firmCount}
              onChange={(e) => setFirmCount(Number(e.target.value) as FirmCountOption)}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
            >
              {[4, 6, 8, 10].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-textSecondary">
            {t.lobby_ruler_preset}
            <select
              value={rulerPreset}
              onChange={(e) => setRulerPreset(e.target.value as RulerPreset)}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
            >
              <option value="neoclassic">{t.ruler_neoclassic}</option>
              <option value="keynesian">{t.ruler_keynesian}</option>
            </select>
          </label>

          <label className="text-xs font-medium text-textSecondary">
            {t.lobby_timer}
            <select value={timerSeconds} onChange={(e) => setTimerSeconds(Number(e.target.value) as TimerOption)}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary">
              {ROUND_DURATION_OPTIONS.map((seconds) => (
                <option key={seconds} value={seconds}>{seconds / 60} {lang === "uz" ? "daqiqa" : "мин"}</option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-textSecondary">
            {t.lobby_rounds}
            <select value={totalRounds} onChange={(e) => setTotalRounds(Number(e.target.value) as TotalRoundsOption)}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary">
              {TOTAL_ROUNDS_OPTIONS.map((rounds) => <option key={rounds} value={rounds}>{rounds}</option>)}
            </select>
          </label>

          <label className="text-xs font-medium text-textSecondary">
            {t.lobby_bot_diff}
            <select
              value={botDifficulty}
              onChange={(e) => setBotDifficulty(e.target.value as BotDifficulty)}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
            >
              <option value="easy">{t.lobby_diff_easy}</option>
              <option value="normal">{t.lobby_diff_normal}</option>
              <option value="smart">{t.lobby_diff_smart}</option>
            </select>
          </label>

          <label className="text-xs font-medium text-textSecondary">
            {t.lobby_elections}
            <select
              value={electionInterval}
              onChange={(e) => setElectionInterval(Number(e.target.value) as ElectionInterval)}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
            >
              <option value={3}>3 {t.common_round}</option>
              <option value={5}>5 {t.common_round}</option>
            </select>
          </label>

          <label className="text-xs font-medium text-textSecondary">
            {t.lobby_seed}
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 1)}
              className="w-full mt-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm text-textPrimary"
            />
          </label>

        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full touch-target px-5 py-3 rounded-2xl bg-accent hover:bg-accentHover text-accentText font-bold text-sm sm:text-base shadow-sm disabled:opacity-50"
        >
          {isSubmitting ? t.lobby_working : t.lobby_create_btn}
        </button>
      </form>
      {nameAlert && <p role="alert" className="text-sm font-semibold text-danger">{lang === 'uz' ? 'Nomni tekshirib, qayta kiriting.' : 'Проверьте имя профиля и название комнаты.'}</p>}
      {createError && (
        <div role="alert" className="space-y-2 text-xs text-danger">
          <p>{lang === 'uz'
            ? createError === 'service' ? 'Onlayn xizmat xonani yaratolmadi. Keyinroq qayta urinib ko‘ring.' : createError === 'connection' ? 'Onlayn xizmat bilan aloqa o‘rnatilmadi. Ulanishni tekshirib, qayta urinib ko‘ring.' : 'Mahalliy xonani yaratib bo‘lmadi.'
            : createError === 'service' ? 'Онлайн-сервис не смог создать комнату. Повторите попытку позже.' : createError === 'connection' ? 'Не удалось связаться с онлайн-сервисом. Проверьте подключение и повторите попытку.' : 'Не удалось создать локальную комнату.'}</p>
          {createCode && <p className="font-mono">{createCode}</p>}
          {onlineMode && <button type="button" onClick={() => { setOnlineMode(false); setCreateError(null); }}
            className="touch-target rounded-xl border border-border px-3 font-semibold text-textPrimary">{t.lobby_mode_local}</button>}
        </div>
      )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ProfileCard profile={profile} onChange={updateProfile} />

      



      <button
        type="button"
        onClick={() => { playSfx('click', sfxEnabled); if (isSupabaseConfigured) setOnlineMode(true); setShowJoin(true); setShowCreate(false); window.scrollTo(0, 0); }}
        className="w-full min-h-[52px] touch-target px-5 py-3 rounded-2xl bg-accent hover:bg-accentHover text-accentText font-bold text-base shadow-sm"
      >
        {lang === 'uz' ? 'Boshlash' : 'Начать'}
      </button>

      <button
        type="button"
        onClick={() => { playSfx('click', sfxEnabled); setShowCreate(true); window.scrollTo(0, 0); }}
        className="w-full min-h-[52px] touch-target px-5 py-3 rounded-2xl border border-accent text-accent font-bold text-base hover:bg-surfaceAlt"
      >
        {t.lobby_create_btn}
      </button>
      {showJoin && <>
      <button type="button" onClick={() => { setShowJoin(false); window.scrollTo(0, 0); }}
        className="touch-target rounded-xl border border-border bg-surface px-4 text-sm font-semibold">
        ← {lang === 'uz' ? 'Orqaga' : 'Назад'}
      </button>
      <div className="bg-surface border border-border rounded-2xl p-4 space-y-2">
        <div className="text-xs font-bold text-textSecondary">{t.lobby_transport_mode}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setOnlineMode(false)}
            className={`touch-target px-3 py-2 rounded-xl border text-xs font-semibold ${
              !onlineMode
                ? 'bg-accent text-accentText border-accent'
                : 'bg-surfaceAlt border-border text-textPrimary'
            }`}
          >
            {t.lobby_mode_local}
          </button>
          <button
            type="button"
            disabled={!isSupabaseConfigured}
            onClick={() => setOnlineMode(true)}
            className={`touch-target px-3 py-2 rounded-xl border text-xs font-semibold disabled:opacity-45 ${
              onlineMode && isSupabaseConfigured
                ? 'bg-accent text-accentText border-accent'
                : 'bg-surfaceAlt border-border text-textPrimary'
            }`}
          >
            {t.lobby_mode_online}
          </button>
        </div>
        {!isSupabaseConfigured && (
          <p className="text-[11px] text-textSecondary">{t.lobby_online_unconfigured}</p>
        )}
      </div>

      <form
        onSubmit={handleJoin}
        className="bg-surface border border-border rounded-2xl p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            placeholder={t.lobby_room_code}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            maxLength={6}
            required
            className="flex-1 min-h-[44px] px-3 rounded-xl border border-border bg-surfaceAlt text-sm uppercase"
          />
          <button
            type="submit"
            disabled={isSubmitting}
            className="touch-target px-5 rounded-xl border border-accent text-accent font-semibold text-sm hover:bg-surfaceAlt disabled:opacity-50"
          >
            {isSubmitting ? t.lobby_working : t.lobby_join_btn}
          </button>
        </div>
        {joinError && (
          <p role="alert" className="text-xs text-danger">
            {joinError === 'not_found' ? t.lobby_join_not_found : t.lobby_request_failed}
          </p>
        )}
      </form>
      {onlineMode && isSupabaseConfigured && <section className="bg-surface border border-border rounded-2xl p-4 space-y-3" aria-labelledby="public-rooms-heading">
        <div className="flex items-center justify-between gap-2">
          <h2 id="public-rooms-heading" className="font-bold">{lang === 'uz' ? 'Ochiq xonalar' : 'Открытые комнаты'}</h2>
          <button type="button" disabled={roomsLoading} onClick={() => {
            setRoomsError(false);
            void getActiveTransport(true).listPublicRooms().then(setPublicRooms).catch((error: unknown) => {
              console.error('Failed to load public rooms', error);
              setRoomsError(true);
            });
          }} className="touch-target rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50">
            {lang === 'uz' ? 'Yangilash' : 'Обновить'}
          </button>
        </div>
        {roomsError && <p role="alert" className="text-sm text-danger">{lang === 'uz' ? 'Xonalarni yuklab bo‘lmadi. Qayta urinib ko‘ring.' : 'Не удалось загрузить комнаты. Проверьте соединение и обновите список.'}</p>}
        {!roomsError && publicRooms.length === 0 && <p className="text-sm text-textSecondary">
          {roomsLoading ? t.lobby_working : lang === 'uz' ? 'Hozircha ochiq xonalar yo‘q. Kod bilan kirishingiz mumkin.' : 'Пока нет открытых комнат. Можно войти по коду.'}
        </p>}
        <div className="grid gap-2">
          {publicRooms.map((room) => <button key={room.roomCode} type="button" disabled={isSubmitting}
            onClick={() => { setJoinCode(room.roomCode); setJoinError(null); }}
            className={`w-full rounded-xl border px-3 py-3 text-left transition-colors ${joinCode === room.roomCode ? 'border-accent bg-accent/10' : 'border-border bg-surfaceAlt hover:border-accent'}`}>
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{room.roomName}</span>
                <span className="mt-1 block text-xs text-textSecondary">{t[`city_${room.cityId}` as keyof typeof t] ?? room.cityId} · {t[`industry_${room.industryId}` as keyof typeof t] ?? room.industryId}</span>
              </span>
              <span className="shrink-0 rounded-lg border border-border bg-surface px-2 py-1 font-mono text-xs">{room.roomCode}</span>
            </span>
            <span className="mt-2 block text-xs text-textSecondary">
              {lang === 'uz' ? `${room.humanPlayers} o‘yinchi · ${room.currentRound}/${room.totalRounds} raund` : `${room.humanPlayers} игрок. · раунд ${room.currentRound}/${room.totalRounds}`}
            </span>
          </button>)}
        </div>
        {joinCode && publicRooms.some((room) => room.roomCode === joinCode) && <button type="button" disabled={isSubmitting}
          onClick={(event) => { event.preventDefault(); void handleJoin({ preventDefault: () => undefined } as React.FormEvent); }}
          className="w-full touch-target rounded-xl bg-accent px-4 font-bold text-accentText disabled:opacity-50">
          {isSubmitting ? t.lobby_working : lang === 'uz' ? 'Tanlangan xonaga kirish' : 'Войти в выбранную комнату'}
        </button>}
      </section>}
      </>}
    </div>
  );
};
