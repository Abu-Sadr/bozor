import { describe, expect, it } from 'vitest';
import { normalizeDirectMessage } from '../directMessages';

describe('normalizeDirectMessage', () => {
  it('migrates messages stored with the previous field names', () => {
    expect(
      normalizeDirectMessage(
        {
          id: 'legacy-message',
          round: 2,
          senderId: 'player-a',
          recipientId: 'player-b',
          text: 'Hello',
          timestamp: 1234
        },
        'ROOM1'
      )
    ).toEqual({
      id: 'legacy-message',
      roomCode: 'ROOM1',
      round: 2,
      fromPlayerId: 'player-a',
      toPlayerId: 'player-b',
      text: 'Hello',
      createdAt: 1234
    });
  });
});
