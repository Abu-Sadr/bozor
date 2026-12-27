import { describe, expect, it } from 'vitest';
import {
  advanceRoomRoundIfReady,
  buildInitialRoomState,
  castRoomElectionVote,
  createElectionForNextRound,
  markRoomReadyForNextRound,
  markRoomReadyForRestart,
  markPlayerLeftRoom
} from '../roomLifecycle';
import { migrateGameState } from '../../transport/localTransport';
import type { RoomSettings } from '../types';

const settings: RoomSettings = {
  roomCode: 'ROOM5',
  cityId: 'tashkent',
  industryId: 'bakery',
  firmCount: 4,
  rulerPreset: 'neoclassic',
  timerSeconds: 300,
  electionInterval: 3,
  learningMode: false,
  totalRounds: 5,
  botDifficulty: 'normal',
  seed: 1,
  electionsEnabled: true
};

function addSecondHuman(state: ReturnType<typeof buildInitialRoomState>) {
  const botSeat = 1;
  const botPlayer = state.players[botSeat];
  const botFirm = state.firms[botSeat];
  state.players[botSeat] = {
    ...botPlayer,
    id: 'guest-player',
    name: 'Guest',
    isBot: false
  };
  state.firms[botSeat] = {
    ...botFirm,
    ownerId: 'guest-player',
    name: 'Guest firm',
    isBot: false
  };
  return state;
}

describe('room lifecycle', () => {
  it('preserves valid room timing when migrating', () => {
    const oldState = buildInitialRoomState(settings, 'host-player', 'Host', 'Host firm');
    const legacyState = {
      ...oldState,
      settings: { ...oldState.settings, totalRounds: 8 }
    };

    expect(migrateGameState(legacyState)?.settings.totalRounds).toBe(8);
  });

  it('keeps the selected duration and round count through the room lifecycle', () => {
    const before = Date.now();
    const state = buildInitialRoomState({ ...settings, timerSeconds: 900, totalRounds: 10 }, 'host-player', 'Host', 'Host firm');
    expect(state.settings.timerSeconds).toBe(900);
    expect(state.settings.totalRounds).toBe(10);
    expect(state.phaseDeadlineMs).toBeGreaterThanOrEqual(before + 900_000);
    expect(state.phaseDeadlineMs).toBeLessThanOrEqual(Date.now() + 900_000);
    state.phase = 'report';
    state.nextRoundReadyPlayerIds = ['host-player'];
    const next = advanceRoomRoundIfReady(state);
    expect(next.currentRound).toBe(2);
    expect(next.settings.timerSeconds).toBe(900);
    expect(next.phaseDeadlineMs).toBeGreaterThanOrEqual(before + 900_000);
  });

  it('requires an online player election before round three and waits for every player', () => {
    const state = addSecondHuman(buildInitialRoomState(settings, 'host-player', 'Host', 'Host firm'));
    state.phase = 'report';
    state.currentRound = 2;
    state.electionState = createElectionForNextRound(state);
    expect(state.electionState?.round).toBe(3);
    expect(state.electionState?.candidates.map((candidate) => candidate.playerId)).toEqual([
      'host-player',
      'guest-player'
    ]);

    let updated = markRoomReadyForNextRound(state, 'host-player');
    updated = markRoomReadyForNextRound(updated, 'guest-player');
    expect(updated.phase).toBe('report');

    updated = castRoomElectionVote(updated, 'host-player', 'guest-player');
    expect(updated.electionState?.status).toBe('voting');
    updated = castRoomElectionVote(updated, 'guest-player', 'guest-player');
    updated = advanceRoomRoundIfReady(updated);
    expect(updated.phase).toBe('business');
    expect(updated.currentRound).toBe(3);
    expect(updated.currentMayorPlayerId).toBe('guest-player');
  });

  it('skips elections offline and starts only after all restart approvals', () => {
    const state = addSecondHuman(buildInitialRoomState({
      ...settings,
      electionsEnabled: false
    }, 'host-player', 'Host', 'Host firm'));
    state.phase = 'report';
    state.currentRound = 2;
    state.electionState = createElectionForNextRound(state);
    expect(state.electionState).toBeNull();

    let updated = markRoomReadyForNextRound(state, 'host-player');
    updated = markRoomReadyForNextRound(updated, 'guest-player');
    expect(updated.currentRound).toBe(3);

    updated.phase = 'finished';
    updated.currentRound = settings.totalRounds;
    const firstApproval = markRoomReadyForRestart(updated, 'host-player');
    expect(firstApproval.phase).toBe('finished');
    const restarted = markRoomReadyForRestart(firstApproval, 'guest-player');
    expect(restarted.phase).toBe('business');
    expect(restarted.currentRound).toBe(1);
    expect(restarted.reports).toEqual([]);
    expect(restarted.players.filter((player) => !player.isBot).map((player) => player.id)).toEqual([
      'host-player',
      'guest-player'
    ]);
    expect(restarted.restartReadyPlayerIds).toEqual([]);
  });

  it('turns a leaving human into a bot and lets the remaining humans restart', () => {
    const state = addSecondHuman(
      buildInitialRoomState(settings, 'host-player', 'Host', 'Host firm')
    );
    state.phase = 'finished';
    state.currentRound = settings.totalRounds;

    const afterHostLeaves = markPlayerLeftRoom(state, 'host-player');
    expect(afterHostLeaves.players.find((player) => player.id === 'host-player')?.isBot).toBe(true);
    expect(afterHostLeaves.firms.find((firm) => firm.ownerId === 'host-player')?.isBot).toBe(true);
    expect(afterHostLeaves.players.find((player) => player.id === 'guest-player')?.isHost).toBe(true);
    expect(afterHostLeaves.phase).toBe('finished');
    expect(afterHostLeaves.restartReadyPlayerIds).toEqual([]);

    const restarted = markRoomReadyForRestart(afterHostLeaves, 'guest-player');
    expect(restarted.phase).toBe('business');
    expect(restarted.currentRound).toBe(1);
    expect(restarted.players.filter((player) => !player.isBot).map((player) => player.id)).toEqual([
      'guest-player'
    ]);
  });

  it('lets the bot take over an early leaver and unblocks the business phase', () => {
    const state = addSecondHuman(
      buildInitialRoomState(settings, 'host-player', 'Host', 'Host firm')
    );
    state.readyPlayerIds = ['guest-player'];
    const hostFirmId = state.players.find((player) => player.id === 'host-player')!.firmId;
    state.pendingDecisions[hostFirmId] = {
      ...state.firms[0].lastDecision,
      firmId: hostFirmId,
      price: 99_000
    };

    const updated = markPlayerLeftRoom(state, 'host-player');

    expect(updated.players.find((player) => player.id === 'host-player')?.isBot).toBe(true);
    expect(updated.firms.find((firm) => firm.id === hostFirmId)?.isBot).toBe(true);
    expect(updated.pendingDecisions[hostFirmId]).toBeUndefined();
    expect(updated.phase).toBe('consumer');
    expect(updated.readyPlayerIds).toEqual([]);
    expect(updated.players.find((player) => player.id === 'guest-player')?.isHost).toBe(true);
  });
});
