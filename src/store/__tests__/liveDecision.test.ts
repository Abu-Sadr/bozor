import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { buildInitialRoomState } from '../../transport/localTransport';
import type { RoomSettings } from '../../engine/types';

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

const { useAppStore } = await import('../useAppStore');

const settings: RoomSettings = {
  roomCode: 'LIVE01',
  cityId: 'tashkent',
  industryId: 'bakery',
  firmCount: 4,
  rulerPreset: 'neoclassic',
  timerSeconds: 300,
  electionInterval: 3,
  learningMode: false,
  totalRounds: 5,
  botDifficulty: 'normal',
  seed: 1
};

function prepareRoom(deadlineMs = Date.now() + 60_000) {
  const gameState = buildInitialRoomState(settings, 'host-player', 'Host', 'Host firm');
  gameState.phaseDeadlineMs = deadlineMs;
  useAppStore.setState({
    gameState,
    localPlayerId: 'host-player',
    onlineMode: false
  });
  return gameState;
}

afterEach(() => {
  useAppStore.setState({ gameState: null, localPlayerId: '' });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('live business decisions', () => {
  it('allows another live decision after confirming readiness and enforces the price ceiling', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const gameState = prepareRoom();
    gameState.policy.priceCeilingEnabled = true;
    gameState.policy.priceCeiling = 5_000;
    useAppStore.setState({ gameState });
    const firm = gameState.firms[0];

    useAppStore.getState().updateLiveDecision({
      ...firm.lastDecision,
      price: 9_000,
      quantity: 4_000,
      advertising: 600_000
    });

    const liveState = useAppStore.getState().gameState!;
    expect(liveState.phase).toBe('business');
    expect(liveState.readyPlayerIds).toEqual([]);
    expect(liveState.pendingDecisions[firm.id]).toMatchObject({
      price: 5_000,
      quantity: 4_000,
      advertising: 600_000
    });

    await useAppStore.getState().submitBusinessDecision({
      ...firm.lastDecision,
      price: 9_000
    });
    expect(useAppStore.getState().gameState?.phase).toBe('consumer');

    useAppStore.getState().updateLiveDecision({
      ...useAppStore.getState().gameState!.pendingDecisions[firm.id],
      price: 4_500
    });
    const nextState = useAppStore.getState().gameState!;
    expect(nextState.phase).toBe('consumer');
    expect(nextState.pendingDecisions[firm.id].price).toBe(4_500);
    expect(nextState.reports).toHaveLength(0);
  });

  it('rejects live changes after the round deadline', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const gameState = prepareRoom(Date.now() - 1);
    const firm = gameState.firms[0];

    useAppStore.getState().updateLiveDecision({
      ...firm.lastDecision,
      price: firm.lastDecision.price + 500
    });

    expect(useAppStore.getState().gameState?.pendingDecisions[firm.id]).toBeUndefined();
  });
});
