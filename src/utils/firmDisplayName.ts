import type { FirmState, PlayerState } from '../engine/types';

export function getFirmDisplayName(
  firm: Pick<FirmState, 'name' | 'ownerId' | 'isBot'>,
  players: readonly PlayerState[]
): string {
  if (firm.isBot) return firm.name;
  return players.find((player) => player.id === firm.ownerId)?.name.trim() || firm.name;
}
