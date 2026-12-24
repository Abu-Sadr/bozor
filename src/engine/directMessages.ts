import type { DirectMessage } from './types';

export function normalizeDirectMessage(
  value: unknown,
  fallbackRoomCode: string
): DirectMessage | null {
  if (!value || typeof value !== 'object') return null;
  const message = value as Record<string, unknown>;
  const fromPlayerId = message.fromPlayerId ?? message.senderId;
  const toPlayerId = message.toPlayerId ?? message.recipientId;
  const rawCreatedAt = message.createdAt ?? message.timestamp;
  const createdAt =
    typeof rawCreatedAt === 'number'
      ? rawCreatedAt
      : typeof rawCreatedAt === 'string'
        ? Date.parse(rawCreatedAt)
        : Number.NaN;

  if (
    typeof message.id !== 'string' ||
    typeof fromPlayerId !== 'string' ||
    typeof toPlayerId !== 'string' ||
    typeof message.text !== 'string' ||
    !Number.isInteger(message.round) ||
    !Number.isFinite(createdAt)
  ) {
    return null;
  }

  return {
    id: message.id,
    roomCode: typeof message.roomCode === 'string' ? message.roomCode : fallbackRoomCode,
    round: message.round as number,
    fromPlayerId,
    toPlayerId,
    text: message.text,
    createdAt
  };
}
