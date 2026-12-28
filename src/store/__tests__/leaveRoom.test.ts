import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildInitialRoomState } from '../../transport/localTransport';
import type { RoomSettings } from '../../engine/types';

const { sendMessage } = vi.hoisted(() => ({ sendMessage: vi.fn() }));
vi.mock('../../transport', () => ({ getActiveTransport: () => ({ sendMessage }) }));
vi.mock('../../transport/supabaseClient', () => ({ isSupabaseConfigured: true }));
const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
  clear: () => storage.clear(),
  key: (index: number) => Array.from(storage.keys())[index] ?? null,
  get length() { return storage.size; }
});
const { useAppStore } = await import('../useAppStore');

const settings: RoomSettings = {
  roomCode: 'EXIT01', cityId: 'tashkent', industryId: 'bakery',
  firmCount: 4, rulerPreset: 'neoclassic', timerSeconds: 300,
  electionInterval: 3, learningMode: false, totalRounds: 5,
  botDifficulty: 'normal', seed: 1
};

afterEach(() => {
  sendMessage.mockReset();
  useAppStore.setState({ gameState: null, lastActionError: null });
});

describe('leaving an online room', () => {
  it('closes locally when the server fails and ignores stale updates', async () => {
    const gameState = buildInitialRoomState(settings, 'host', 'Host', 'Firm');
    useAppStore.setState({
      gameState, localPlayerId: 'host', onlineMode: true,
      route: 'game', roomOverlayOpen: true, lastActionError: null
    });
    let rejectRequest!: (reason: Error) => void;
    sendMessage.mockReturnValue(new Promise((_, reject) => { rejectRequest = reject; }));
    const leaving = useAppStore.getState().leaveRoom();
    expect(useAppStore.getState().gameState).toBeNull();
    expect(useAppStore.getState().route).toBe('home');
    expect(useAppStore.getState().roomOverlayOpen).toBe(false);
    useAppStore.getState().handleTransportSync(gameState);
    expect(useAppStore.getState().gameState).toBeNull();
    rejectRequest(new Error('Request failed'));
    await leaving;
    expect(useAppStore.getState().lastActionError).toBe('room_leave_unconfirmed');
    expect(sendMessage).toHaveBeenCalledWith({ type: 'LEAVE_ROOM', roomCode: 'EXIT01', playerId: 'host' });
  });
});
