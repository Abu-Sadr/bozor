import { computeLeaderboard } from '../../engine/round';
import { useAppStore } from '../../store/useAppStore';

export interface GameRecord { id: string; date: string; score: number; place: number; bankrupt: boolean; sadaqa: number }
export interface Profile { name: string; avatar: string; history: GameRecord[] }

const KEY = 'bozor-player-profile';

export function loadProfile(): Profile {
  const empty: Profile = { name: 'Sardor', avatar: '', history: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Profile>;
    return {
      ...empty,
      ...saved,
      name: typeof saved.name === 'string' ? saved.name : empty.name,
      avatar: typeof saved.avatar === 'string' && saved.avatar.startsWith('data:image/') ? saved.avatar : '',
      history: Array.isArray(saved.history) ? saved.history : []
    };
  } catch {
    return empty;
  }
}

export function saveProfile(profile: Profile): void {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* хранилище недоступно */ }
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
  profile.history.unshift({
    id, date: new Date().toLocaleDateString('ru-RU'), score: board[index].totalScore,
    place: index + 1, bankrupt: board[index].isBankrupt, sadaqa: me.sadaqaGiven
  });
  profile.history = profile.history.slice(0, 100);
  saveProfile(profile);
});
