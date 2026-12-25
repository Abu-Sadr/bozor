import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { buildInitialRoomState, markPlayerLeftRoom } from '../roomLifecycle';
import { computeLeaderboard } from '../round';
import type { RoomSettings } from '../types';

const persistedValues = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => persistedValues.get(key) ?? null,
  setItem: (key: string, value: string) => persistedValues.set(key, value),
  removeItem: (key: string) => persistedValues.delete(key),
  clear: () => persistedValues.clear(),
  key: (index: number) => Array.from(persistedValues.keys())[index] ?? null,
  get length() {
    return persistedValues.size;
  }
});

const { useAppStore } = await import('../../store/useAppStore');

const settings: RoomSettings = {
  roomCode: 'TASKS1',
  cityId: 'tashkent',
  industryId: 'bakery',
  firmCount: 4,
  rulerPreset: 'neoclassic',
  timerSeconds: 300,
  electionInterval: 3,
  learningMode: true,
  totalRounds: 5,
  botDifficulty: 'normal',
  seed: 77
};

afterEach(() => {
  useAppStore.setState({ gameState: null, localPlayerId: 'host-1', route: 'sandbox', onlineMode: false });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('Tasks 1-4 verification suite', () => {
  it('normalizes all leaderboard sub-scores to 0-100 and computes weighted rounded totalScore', () => {
    const state = buildInitialRoomState(settings, 'host-1', 'Host', 'Host Bakery');
    state.firms[0].cash = 100_000_000;
    state.firms[0].lastMarketShare = 0.5;
    state.players[0].personalCash = 0;
    state.players[0].mudarabaFundBalance = 10_000_000;
    state.players[0].sadaqaGiven = 5_000_000;
    state.players[0].trustScore = 100;
    state.players[0].forecastAccuracySum = 1.8;
    state.players[0].forecastCount = 2;

    state.firms[1].cash = 50_000_000;
    state.firms[1].lastMarketShare = 0.25;
    state.players[1].sadaqaGiven = 0;
    state.players[1].mudarabaFundBalance = 0;
    state.players[1].trustScore = 50;
    state.players[1].forecastAccuracySum = 0.5;
    state.players[1].forecastCount = 1;

    const lb = computeLeaderboard(state.players, state.firms);
    for (const entry of lb) {
      expect(entry.capitalScore).toBeGreaterThanOrEqual(0);
      expect(entry.capitalScore).toBeLessThanOrEqual(100);
      expect(entry.marketShareScore).toBeGreaterThanOrEqual(0);
      expect(entry.marketShareScore).toBeLessThanOrEqual(100);
      expect(entry.socialScore).toBeGreaterThanOrEqual(0);
      expect(entry.socialScore).toBeLessThanOrEqual(100);
      expect(entry.forecastScore).toBeGreaterThanOrEqual(0);
      expect(entry.forecastScore).toBeLessThanOrEqual(100);
      expect(Number.isInteger(entry.totalScore)).toBe(true);
      expect(entry.totalScore).toBe(
        Math.round(
          0.4 * entry.capitalScore +
            0.2 * entry.marketShareScore +
            0.25 * entry.socialScore +
            0.15 * entry.forecastScore
        )
      );
    }

    const top = lb.find((e) => e.playerId === 'host-1')!;
    expect(top.capitalScore).toBe(100);
    expect(top.marketShareScore).toBe(100);
    expect(top.socialScore).toBe(100);
    expect(top.forecastScore).toBe(90);
    expect(top.totalScore).toBe(99);
  });

  it('blocks teacher pause and shock actions without active gameState or host rights', () => {
    useAppStore.setState({ gameState: null, localPlayerId: 'host-1' });
    useAppStore.getState().toggleTeacherPause();
    useAppStore.getState().injectTeacherShock({
      id: 's1',
      round: 2,
      kind: 'demand_boom',
      costMultiplier: 1,
      demandMultiplier: 1.4,
      titleRu: 'Boom',
      titleUz: 'Boom'
    });
    expect(useAppStore.getState().gameState).toBeNull();

    const state = buildInitialRoomState(settings, 'host-1', 'Host', 'Host Bakery');
    state.players[1] = { ...state.players[1], id: 'guest-2', isBot: false, isHost: false };
    state.firms[1] = { ...state.firms[1], ownerId: 'guest-2', isBot: false };

    useAppStore.setState({ gameState: state, localPlayerId: 'guest-2' });
    useAppStore.getState().toggleTeacherPause();
    useAppStore.getState().injectTeacherShock({
      id: 's2',
      round: 2,
      kind: 'raw_cost_surge',
      costMultiplier: 1.4,
      demandMultiplier: 1,
      titleRu: 'Spike',
      titleUz: 'Spike'
    });
    expect(useAppStore.getState().gameState?.isPaused).toBeFalsy();
    expect(useAppStore.getState().gameState?.pendingTeacherEvent).toBeUndefined();

    useAppStore.setState({ gameState: state, localPlayerId: 'host-1' });
    useAppStore.getState().handleHostMessage({
      type: 'TEACHER_CONTROL',
      roomCode: settings.roomCode,
      isPaused: true
    });
    expect(useAppStore.getState().gameState?.isPaused).toBeFalsy();

    useAppStore.getState().toggleTeacherPause();
    expect(useAppStore.getState().gameState?.isPaused).toBe(true);
  });

  it('clears timer, pause, and teacher shock when the last human leaves, and switches route to game on create/join', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const state = buildInitialRoomState(settings, 'host-1', 'Host', 'Host Bakery');
    state.isPaused = true;
    state.pendingTeacherEvent = {
      id: 'ev_teach',
      round: 2,
      kind: 'demand_slump',
      costMultiplier: 1,
      demandMultiplier: 0.7,
      titleRu: 'Slump',
      titleUz: 'Slump'
    };
    const afterLeave = markPlayerLeftRoom(state, 'host-1');
    expect(afterLeave.phaseDeadlineMs).toBeNull();
    expect(afterLeave.isPaused).toBe(false);
    expect(afterLeave.pendingTeacherEvent).toBeNull();

    await useAppStore.getState().createGameRoom(settings, 'Host', 'Host Bakery');
    expect(useAppStore.getState().route).toBe('game');
    expect(useAppStore.getState().gameState).not.toBeNull();

    await useAppStore.getState().leaveRoom();
    expect(useAppStore.getState().gameState).toBeNull();
    expect(useAppStore.getState().route).toBe('lobby');
  });
});