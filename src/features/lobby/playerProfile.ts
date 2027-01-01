import { computeLeaderboard } from '../../engine/round';
import { useAppStore } from '../../store/useAppStore';
import { validateDisplayName } from '../../utils/nameFilter';

export interface GameRecord {
  id: string;
  date: string;
  score: number;
  place: number;
  bankrupt: boolean;
  sadaqa: number;
  totalPlayers?: number;
  humanPlayers?: number;
  totalRounds?: number;
  isOnline?: boolean;
  isWin?: boolean;
  isMvp?: boolean;
  trustScore?: number;
  forecastCount?: number;
}

export interface Profile {
  name: string;
  avatar: string;
  history: GameRecord[];
  nameResetReason?: 'invalid';
}

export type ProfileRankKey =
  | 'profile_newbie'
  | 'profile_rank_1'
  | 'profile_rank_2'
  | 'profile_rank_3'
  | 'profile_rank_4'
  | 'profile_rank_5';

export interface RankTier {
  level: number;
  labelKey: ProfileRankKey;
  minGames: number;
  minWinRate: number;
  minMvp: number;
}

export const RANK_RULES = {
  // Для строгого онлайна позже поменяй на onlyOnline: true и minHumanPlayers: 2 (или 3)
  onlyOnline: false,
  minHumanPlayers: 1,
  minRounds: 1
} as const;

export const RANK_TIERS: readonly RankTier[] = [
  { level: 0, labelKey: 'profile_newbie', minGames: 0, minWinRate: 0, minMvp: 0 },
  { level: 1, labelKey: 'profile_rank_1', minGames: 1, minWinRate: 0, minMvp: 0 },
  { level: 2, labelKey: 'profile_rank_2', minGames: 5, minWinRate: 55, minMvp: 1 },
  { level: 3, labelKey: 'profile_rank_3', minGames: 12, minWinRate: 60, minMvp: 3 },
  { level: 4, labelKey: 'profile_rank_4', minGames: 25, minWinRate: 65, minMvp: 6 },
  { level: 5, labelKey: 'profile_rank_5', minGames: 50, minWinRate: 70, minMvp: 12 }
];

export interface ProfileStats {
  gamesCount: number;
  winsCount: number;
  mvpCount: number;
  winRate: number;
  bestScore: number;
  currentRank: RankTier;
  nextRank: RankTier | null;
  progressPct: number;
}

const KEY = 'bozor-player-profile';

export function isTopHalfPlace(place: number, totalPlayers: number): boolean {
  if (!Number.isFinite(place) || place < 1) return false;
  const safeTotal = Number.isFinite(totalPlayers) && totalPlayers >= 1 ? Math.floor(totalPlayers) : 4;
  const cutoff = Math.max(1, Math.floor(safeTotal / 2));
  return place <= cutoff;
}

export function isRecordWin(record: GameRecord): boolean {
  if (typeof record.isWin === 'boolean') return record.isWin;
  // Для старых записей без totalPlayers: в Bozor минимум 4 фирмы (топ-50% = 1–2 место)
  return isTopHalfPlace(record.place, record.totalPlayers ?? 4);
}

export function isRecordMvp(record: GameRecord): boolean {
  if (typeof record.isMvp === 'boolean') return record.isMvp;
  return record.place === 1;
}

export function isRecordEligibleForRank(record: GameRecord): boolean {
  if (RANK_RULES.onlyOnline && !record.isOnline) return false;
  if (typeof record.humanPlayers === 'number' && record.humanPlayers < RANK_RULES.minHumanPlayers) {
    return false;
  }
  if (typeof record.totalRounds === 'number' && record.totalRounds < RANK_RULES.minRounds) {
    return false;
  }
  return true;
}

function meetsRankTier(
  gamesCount: number,
  winsCount: number,
  mvpCount: number,
  tier: RankTier
): boolean {
  if (gamesCount < tier.minGames) return false;
  if (mvpCount < tier.minMvp) return false;
  if (tier.minWinRate > 0) {
    if (gamesCount <= 0) return false;
    if (winsCount * 100 < tier.minWinRate * gamesCount) return false;
  }
  return true;
}

export function computeProfileStats(history: readonly GameRecord[]): ProfileStats {
  const counted = history.filter(isRecordEligibleForRank);
  const gamesCount = counted.length;
  const winsCount = counted.filter(isRecordWin).length;
  const mvpCount = counted.filter(isRecordMvp).length;
  const winRate = gamesCount > 0 ? (winsCount / gamesCount) * 100 : 0;
  const bestScore = gamesCount > 0 ? Math.max(...counted.map((g) => g.score || 0)) : 0;

  let currentRank = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (meetsRankTier(gamesCount, winsCount, mvpCount, tier)) {
      currentRank = tier;
    }
  }

  const nextRank =
    RANK_TIERS.find((tier) => tier.level === currentRank.level + 1) ?? null;

  let progressPct = 100;
  if (nextRank) {
    const parts: number[] = [];
    if (nextRank.minGames > 0) {
      parts.push(Math.min(1, gamesCount / nextRank.minGames));
    }
    if (nextRank.minWinRate > 0) {
      parts.push(Math.min(1, winRate / nextRank.minWinRate));
    }
    if (nextRank.minMvp > 0) {
      parts.push(Math.min(1, mvpCount / nextRank.minMvp));
    }
    progressPct = parts.length
      ? Math.round((parts.reduce((sum, p) => sum + p, 0) / parts.length) * 100)
      : 0;
  }

  return {
    gamesCount,
    winsCount,
    mvpCount,
    winRate,
    bestScore,
    currentRank,
    nextRank,
    progressPct
  };
}

export function mergeHistory(
  primary: readonly GameRecord[],
  secondary: readonly GameRecord[]
): GameRecord[] {
  const seen = new Set<string>();
  const result: GameRecord[] = [];
  for (const item of [...primary, ...secondary]) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result.slice(0, 100);
}

export function loadProfile(): Profile {
  const empty: Profile = { name: 'Игрок', avatar: '', history: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Profile>;
    const validSavedName = typeof saved.name === 'string'
      ? validateDisplayName(saved.name, { maxLength: 24, allowEmpty: false }).ok
      : false;
    const resetName = typeof saved.name === 'string' && saved.name.length > 0 && !validSavedName;
    const loaded: Profile = {
      ...empty,
      ...saved,
      name: typeof saved.name === 'string' && validSavedName ? saved.name.trim() : empty.name,
      nameResetReason: resetName ? 'invalid' : undefined,
      avatar: typeof saved.avatar === 'string' && saved.avatar.startsWith('data:image/') ? saved.avatar : '',
      history: Array.isArray(saved.history) ? saved.history : []
    };
    if (resetName) {
      localStorage.setItem(KEY, JSON.stringify({ ...loaded, nameResetReason: undefined }));
    }
    return loaded;
  } catch {
    return empty;
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* хранилище недоступно */
  }
}

// Записывает результат каждой завершённой партии один раз.
useAppStore.subscribe((state) => {
  const gs = state.gameState;
  if (!gs || gs.phase !== 'finished') return;
  const me = gs.players.find((p) => p.id === state.localPlayerId);
  if (!me) return;
  const id = `${gs.settings.roomCode}-${gs.settings.seed}`;
  const profile = loadProfile();
  if (profile.history.some((g) => g.id === id)) return;
  const board = computeLeaderboard(gs.players, gs.firms);
  const index = board.findIndex((row) => row.playerId === me.id);
  if (index < 0) return;
  const place = index + 1;
  const totalPlayers = board.length;
  const humanPlayers = gs.players.filter((p) => !p.isBot).length;
  profile.history.unshift({
    id,
    date: new Date().toLocaleDateString('ru-RU'),
    score: board[index].totalScore,
    place,
    bankrupt: board[index].isBankrupt,
    sadaqa: me.sadaqaGiven,
    totalPlayers,
    humanPlayers,
    totalRounds: gs.settings.totalRounds,
    isOnline: Boolean(state.onlineMode),
    isWin: isTopHalfPlace(place, totalPlayers),
    isMvp: place === 1,
    trustScore: me.trustScore,
    forecastCount: me.forecastCount
  });
  profile.history = profile.history.slice(0, 100);
  saveProfile(profile);
});
