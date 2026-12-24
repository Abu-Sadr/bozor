import { createClient } from '@supabase/supabase-js';
import { containsProhibitedDealTerms } from '../../../src/engine/dealProposals.ts';
import {
  evaluateBotDealResponse,
  executeBuyoutDeal,
  executeMusharakaDeal,
  executeP2pMudarabaDeal
} from '../../../src/engine/mna.ts';
import type { DealOffer, FirmDealProposal, GameState } from '../../../src/engine/types.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json'
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders
  });
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isUnitRatio(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0.05 && value <= 0.95;
}

function validateOffer(
  offer: DealOffer | undefined,
  gs: GameState,
  allowPastRound = false
): string | null {
  if (!offer) return 'Offer payload is required';
  if (offer.roomCode !== gs.settings.roomCode) return 'Room code mismatch';
  if (!['buyout', 'musharaka', 'mudaraba_p2p'].includes(offer.kind)) return 'Invalid deal kind';
  if (typeof offer.id !== 'string' || offer.id.length === 0) return 'Invalid offer id';
  if (!Number.isInteger(offer.roundCreated) || !Number.isInteger(offer.expiresRound)) {
    return 'Invalid deal round';
  }
  if (!allowPastRound && offer.roundCreated !== gs.currentRound) {
    return 'Deal offer does not belong to the current round';
  }
  if (allowPastRound && (offer.roundCreated > gs.currentRound || offer.roundCreated < 1)) {
    return 'Invalid deal creation round';
  }
  if (offer.expiresRound < offer.roundCreated || offer.status !== 'pending') {
    return 'Invalid or expired deal offer';
  }

  const sender = gs.players.find((p) => p.id === offer.fromPlayerId);
  const target = gs.players.find((p) => p.id === offer.toPlayerId);
  const senderFirm = gs.firms.find((f) => f.id === offer.fromFirmId);
  const targetFirm = gs.firms.find((f) => f.id === offer.toFirmId);

  if (!sender || !target || !senderFirm || !targetFirm) return 'Invalid deal entities';
  if (senderFirm.ownerId !== sender.id || targetFirm.ownerId !== target.id) {
    return 'Deal player does not own the proposed firm';
  }
  if (senderFirm.status !== 'active' || targetFirm.status !== 'active') {
    return 'Deal requires active firms';
  }
  if (senderFirm.id === targetFirm.id) return 'Sender and target firms must differ';

  if (offer.kind === 'buyout') {
    if (!isPositiveInteger(offer.buyoutPrice) || offer.buyoutPrice > senderFirm.cash) {
      return 'Invalid or unaffordable buyout price';
    }
  } else if (offer.kind === 'musharaka') {
    if (
      typeof offer.musharakaSenderShare !== 'number' ||
      !isUnitRatio(offer.musharakaSenderShare)
    ) {
      return 'Invalid Musharaka share';
    }
  } else if (
    !isPositiveInteger(offer.mudarabaAmount) ||
    typeof offer.mudarabaInvestorShare !== 'number' ||
    !isUnitRatio(offer.mudarabaInvestorShare)
  ) {
    return 'Invalid Mudaraba investment';
  } else if (sender.personalCash < (offer.mudarabaAmount ?? 0)) {
    return 'Insufficient funds for Mudaraba investment';
  }

  return null;
}

function validateFirmDealProposal(
  proposal: FirmDealProposal | undefined,
  gs: GameState,
  senderPlayerId: string
): string | null {
  if (!proposal) return 'Proposal payload is required';
  if (!['merger', 'acquisition', 'mudaraba_partner', 'custom_agreement'].includes(proposal.kind)) {
    return 'Invalid proposal kind';
  }
  if (
    typeof proposal.id !== 'string' ||
    proposal.id.length === 0 ||
    proposal.id.length > 120 ||
    proposal.round !== gs.currentRound ||
    proposal.status !== 'pending'
  ) {
    return 'Invalid proposal id, round, or status';
  }
  if (
    typeof proposal.termsSummary !== 'string' ||
    proposal.termsSummary.trim().length === 0 ||
    proposal.termsSummary.trim().length > 500 ||
    containsProhibitedDealTerms(proposal.termsSummary)
  ) {
    return 'Terms are empty, too long, or contain prohibited interest/penalty language';
  }
  if (
    proposal.amount !== undefined &&
    (!Number.isSafeInteger(proposal.amount) || proposal.amount < 0)
  ) {
    return 'Invalid proposal amount';
  }
  if (
    proposal.kind === 'mudaraba_partner' &&
    (!Number.isSafeInteger(proposal.amount) || (proposal.amount ?? 0) <= 0)
  ) {
    return 'Mudaraba partnership requires a positive capital amount';
  }

  const sender = gs.players.find((player) => player.id === senderPlayerId);
  const fromFirm = gs.firms.find((firm) => firm.id === proposal.fromFirmId);
  const toFirm = gs.firms.find((firm) => firm.id === proposal.toFirmId);
  const target = toFirm && gs.players.find((player) => player.id === toFirm.ownerId);
  if (
    !sender ||
    sender.isBot ||
    fromFirm?.ownerId !== sender.id ||
    fromFirm.status !== 'active' ||
    !toFirm ||
    toFirm.status !== 'active' ||
    !target ||
    sender.id === target.id ||
    fromFirm.id === toFirm.id
  ) {
    return 'Proposal firms or owners are invalid';
  }
  if (
    (gs.dealProposals ?? []).some(
      (item) =>
        item.status === 'pending' &&
        ((item.fromFirmId === fromFirm.id && item.toFirmId === toFirm.id) ||
          (item.fromFirmId === toFirm.id && item.toFirmId === fromFirm.id))
    )
  ) {
    return 'An active proposal already exists between these firms';
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return jsonResponse({ ok: true });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Server configuration is missing' }, 500);
    }
    const admin = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const { action, roomCode } = body as { action?: unknown; roomCode?: unknown };
    if (typeof action !== 'string' || typeof roomCode !== 'string' || roomCode.length === 0) {
      return jsonResponse({ error: 'Invalid request' }, 400);
    }
    if (
      ![
        'create_offer',
        'respond_offer',
        'create_firm_proposal',
        'respond_firm_proposal'
      ].includes(action)
    ) {
      return jsonResponse({ error: 'Unknown action' }, 400);
    }

    const authHeader = req.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return jsonResponse({ error: 'Authentication required' }, 401);
    }
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData?.user) {
      return jsonResponse({ error: 'Authentication failed' }, 401);
    }

    const { data: room, error: fetchErr } = await admin
      .from('rooms')
      .select('id, state_snapshot, state_version')
      .eq('room_code', roomCode)
      .single();

    if (fetchErr || !room?.state_snapshot) {
      return jsonResponse({ error: 'Room not found' }, 404);
    }

    let gs = room.state_snapshot as GameState;
    let insertedProposalId: string | null = null;
    let revertedProposalId: string | null = null;
    const rollbackProposalTableChange = async () => {
      if (insertedProposalId) {
        const { error } = await admin
          .from('deal_proposals')
          .delete()
          .eq('id', insertedProposalId)
          .eq('room_id', room.id);
        if (error) throw new Error(`Failed to roll back deal proposal insert: ${error.message}`);
      }
      if (revertedProposalId) {
        const { error } = await admin
          .from('deal_proposals')
          .update({ status: 'pending' })
          .eq('id', revertedProposalId)
          .eq('room_id', room.id);
        if (error) throw new Error(`Failed to restore deal proposal status: ${error.message}`);
      }
    };

    if (action === 'create_offer') {
      const { offer } = body as { offer: DealOffer };
      const validationError = validateOffer(offer, gs);
      if (validationError) {
        return jsonResponse({ error: validationError }, 400);
      }

      const senderPlayerRow = await admin
        .from('players')
        .select('client_player_id')
        .eq('room_id', room.id)
        .eq('auth_user_id', authData.user.id)
        .eq('client_player_id', offer.fromPlayerId)
        .maybeSingle();
      if (senderPlayerRow.error || !senderPlayerRow.data) {
        return jsonResponse({ error: 'Offer sender is not a room member' }, 403);
      }

      const existing = gs.dealOffers ?? [];
      const duplicate = existing.some(
        (o) =>
          o.status === 'pending' &&
          ((o.fromFirmId === offer.fromFirmId && o.toFirmId === offer.toFirmId) ||
            (o.fromFirmId === offer.toFirmId && o.toFirmId === offer.fromFirmId))
      );
      if (duplicate) {
        return jsonResponse({ error: 'Active offer already exists between firms' }, 400);
      }

      gs = { ...gs, dealOffers: [...existing, offer] };
      const targetPlayer = gs.players.find((p) => p.id === offer.toPlayerId);
      if (targetPlayer?.isBot) {
        const botEval = evaluateBotDealResponse(offer, gs);
        if (!botEval.accepted) {
          gs = {
            ...gs,
            dealOffers: (gs.dealOffers ?? []).map((o) =>
              o.id === offer.id ? { ...o, status: 'rejected', responseNote: botEval.reason } : o
            )
          };
        } else {
          const txPrefix = `srv_mna_${Date.now()}`;
          const res =
            offer.kind === 'buyout'
              ? executeBuyoutDeal(gs, offer, txPrefix)
              : offer.kind === 'musharaka'
                ? executeMusharakaDeal(gs, offer, txPrefix)
                : executeP2pMudarabaDeal(gs, offer, txPrefix);
          gs = res.error
            ? {
                ...gs,
                dealOffers: (gs.dealOffers ?? []).map((o) =>
                  o.id === offer.id ? { ...o, status: 'rejected', responseNote: res.error } : o
                )
              }
            : {
                ...res.nextState,
                dealOffers: (res.nextState.dealOffers ?? []).map((o) =>
                  o.id === offer.id ? { ...o, responseNote: botEval.reason } : o
                )
              };
        }
      }
    } else if (action === 'create_firm_proposal') {
      const { proposal, senderPlayerId } = body as {
        proposal: FirmDealProposal;
        senderPlayerId: string;
      };
      const validationError = validateFirmDealProposal(proposal, gs, senderPlayerId);
      if (validationError) return jsonResponse({ error: validationError }, 400);

      const senderMembership = await admin
        .from('players')
        .select('id')
        .eq('room_id', room.id)
        .eq('auth_user_id', authData.user.id)
        .eq('client_player_id', senderPlayerId)
        .maybeSingle();
      if (senderMembership.error || !senderMembership.data) {
        return jsonResponse({ error: 'Proposal sender is not a room member' }, 403);
      }

      const fromPlayer = gs.players.find((player) => player.id === senderPlayerId);
      const toFirm = gs.firms.find((firm) => firm.id === proposal.toFirmId);
      const toPlayer = toFirm && gs.players.find((player) => player.id === toFirm.ownerId);
      if (!fromPlayer || !toPlayer) {
        return jsonResponse({ error: 'Proposal target is not in this room' }, 400);
      }

      const { data: fromRow, error: fromError } = await admin
        .from('players')
        .select('id')
        .eq('room_id', room.id)
        .eq('client_player_id', fromPlayer.id)
        .single();
      const { data: toRow, error: toError } = await admin
        .from('players')
        .select('id')
        .eq('room_id', room.id)
        .eq('client_player_id', toPlayer.id)
        .single();
      if (fromError || toError || !fromRow || !toRow) {
        throw new Error(fromError?.message ?? toError?.message ?? 'Failed to map proposal owners');
      }

      const storedProposal: FirmDealProposal = {
        ...proposal,
        termsSummary: proposal.termsSummary.trim(),
        status: toPlayer.isBot ? 'rejected' : 'pending'
      };
      const { error: insertError } = await admin.from('deal_proposals').insert({
        id: storedProposal.id,
        room_id: room.id,
        round: storedProposal.round,
        from_player_id: fromRow.id,
        from_firm_id: storedProposal.fromFirmId,
        to_player_id: toRow.id,
        to_firm_id: storedProposal.toFirmId,
        kind: storedProposal.kind,
        terms_summary: storedProposal.termsSummary,
        amount: storedProposal.amount ?? null,
        status: storedProposal.status
      });
      if (insertError) throw new Error(`Failed to persist firm deal proposal: ${insertError.message}`);

      insertedProposalId = storedProposal.id;
      gs = {
        ...gs,
        dealProposals: [...(gs.dealProposals ?? []), storedProposal]
      };
    } else if (action === 'respond_firm_proposal') {
      const { proposalId, responderPlayerId, accepted } = body as {
        proposalId: string;
        responderPlayerId: string;
        accepted: boolean;
      };
      if (
        typeof proposalId !== 'string' ||
        typeof responderPlayerId !== 'string' ||
        typeof accepted !== 'boolean'
      ) {
        return jsonResponse({ error: 'Invalid firm proposal response' }, 400);
      }
      const responderMembership = await admin
        .from('players')
        .select('id')
        .eq('room_id', room.id)
        .eq('auth_user_id', authData.user.id)
        .eq('client_player_id', responderPlayerId)
        .maybeSingle();
      if (responderMembership.error || !responderMembership.data) {
        return jsonResponse({ error: 'Proposal responder is not a room member' }, 403);
      }

      const proposal = (gs.dealProposals ?? []).find((item) => item.id === proposalId);
      const toFirm = gs.firms.find((firm) => firm.id === proposal?.toFirmId);
      if (
        !proposal ||
        proposal.status !== 'pending' ||
        toFirm?.ownerId !== responderPlayerId
      ) {
        return jsonResponse({ error: 'Proposal is not pending for this player' }, 400);
      }
      const status = accepted ? 'accepted' : 'rejected';
      const { data: updatedProposal, error: proposalUpdateError } = await admin
        .from('deal_proposals')
        .update({ status })
        .eq('id', proposal.id)
        .eq('room_id', room.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();
      if (proposalUpdateError || !updatedProposal) {
        return jsonResponse(
          { error: proposalUpdateError?.message ?? 'Proposal was already answered' },
          409
        );
      }
      revertedProposalId = proposal.id;
      gs = {
        ...gs,
        dealProposals: (gs.dealProposals ?? []).map((item) =>
          item.id === proposal.id ? { ...item, status } : item
        )
      };
    } else if (action === 'respond_offer') {
      const { offerId, responderId, accepted } = body as {
        offerId: string;
        responderId: string;
        accepted: boolean;
      };
      if (
        typeof offerId !== 'string' ||
        typeof responderId !== 'string' ||
        typeof accepted !== 'boolean'
      ) {
        return jsonResponse({ error: 'Invalid respond_offer payload' }, 400);
      }

      const responderRow = await admin
        .from('players')
        .select('client_player_id')
        .eq('room_id', room.id)
        .eq('auth_user_id', authData.user.id)
        .eq('client_player_id', responderId)
        .maybeSingle();
      if (responderRow.error || !responderRow.data) {
        return jsonResponse({ error: 'Responder is not a room member' }, 403);
      }

      const offer = (gs.dealOffers ?? []).find((o) => o.id === offerId);
      if (!offer || offer.status !== 'pending' || offer.toPlayerId !== responderId) {
        return jsonResponse({ error: 'Invalid or expired deal offer' }, 400);
      }
      if (gs.currentRound >= offer.expiresRound) {
        gs = {
          ...gs,
          dealOffers: (gs.dealOffers ?? []).map((o) =>
            o.id === offer.id ? { ...o, status: 'expired' } : o
          )
        };
      } else {
        const offerValidationError = validateOffer(offer, gs, true);
        if (offerValidationError) {
          return jsonResponse({ error: offerValidationError }, 400);
        }
        if (!accepted) {
          gs = {
            ...gs,
            dealOffers: (gs.dealOffers ?? []).map((o) =>
              o.id === offer.id ? { ...o, status: 'rejected' } : o
            )
          };
        } else {
          const txPrefix = `srv_mna_${Date.now()}`;
          const res =
            offer.kind === 'buyout'
              ? executeBuyoutDeal(gs, offer, txPrefix)
              : offer.kind === 'musharaka'
                ? executeMusharakaDeal(gs, offer, txPrefix)
                : executeP2pMudarabaDeal(gs, offer, txPrefix);
          gs = res.error
            ? {
                ...gs,
                dealOffers: (gs.dealOffers ?? []).map((o) =>
                  o.id === offer.id ? { ...o, status: 'rejected', responseNote: res.error } : o
                )
              }
            : res.nextState;
        }
      }
    }

    const { data: updatedRoom, error: updateErr } = await admin
      .from('rooms')
      .update({
        treasury_balance: gs.treasuryBalance,
        sadaqa_pool_balance: gs.sadaqaPoolBalance,
        mudaraba_pool_balance: gs.mudarabaPoolBalance,
        current_round: gs.currentRound,
        phase: gs.phase,
        state_snapshot: gs,
        state_version: room.state_version + 1
      })
      .eq('id', room.id)
      .eq('state_version', room.state_version)
      .select('id')
      .maybeSingle();
    if (updateErr) {
      await rollbackProposalTableChange();
      throw new Error(`Failed to persist deal state: ${updateErr.message}`);
    }
    if (!updatedRoom) {
      await rollbackProposalTableChange();
      return jsonResponse({ error: 'Room changed concurrently; retry this action' }, 409);
    }

    return jsonResponse({ state: gs });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return jsonResponse({ error: message }, 400);
  }
});