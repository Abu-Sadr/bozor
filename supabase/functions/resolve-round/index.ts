import { createClient } from '@supabase/supabase-js';
import { CITIES } from '../_shared/data/cities.ts';
import { getEffectiveCityIndustry } from '../_shared/data/industries.ts';
import {
  decideBotFirmMove,
  updateBotLiveDecisions as calculateBotLiveDecisions
} from '../_shared/engine/bots.ts';
import { assertLedgerBalanced, createLedgerTx } from '../_shared/engine/ledger.ts';
import { applyBankAction } from '../_shared/engine/bankActions.ts';
import { normalizeRoomTiming, roundDurationMs } from '../_shared/engine/constants.ts';
import { getEffectivePrice } from '../_shared/engine/demand.ts';
import {
  advanceRoomRoundIfReady,
  castRoomElectionVote,
  completeElection,
  createElectionForNextRound,
  markPlayerLeftRoom,
  markRoomReadyForNextRound,
  markRoomReadyForRestart
} from '../_shared/engine/roomLifecycle.ts';
import { isRoundTimerExpired } from '../_shared/engine/timer.ts';
import { applyMayorPolicyConstraints } from '../_shared/engine/politics.ts';
import { generateRoundEvent } from '../_shared/engine/muhtasib.ts';
import { resolveRound } from '../_shared/engine/round.ts';
import { normalizeDirectMessage } from '../_shared/engine/directMessages.ts';
import type {
  DirectMessage,
  BankActionPayload,
  FirmDecision,
  GameState,
  HokimPolicy,
  MarketEvent,
  PlayerPurchaseOrder
} from '../_shared/engine/types.ts';



const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceKey) {
      return new Response(JSON.stringify({ error: 'Server configuration is missing' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    const admin = createClient(supabaseUrl, serviceKey);

    const authHeader = req.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: 'Authentication failed' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const body = await req.json();
    const { action } = body as { action?: string };

    if (action === 'create_room') {
      const { initialState, authUserId } = body as {
        initialState: GameState;
        authUserId?: string;
      };
      if (authUserId !== authData.user.id || !initialState?.settings?.roomCode) {
        return new Response(JSON.stringify({ error: 'Invalid room creator' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (
        !Array.isArray(initialState.players) ||
        !initialState.players.some((player) => player.isHost && player.id)
      ) {
        return new Response(JSON.stringify({ error: 'Room host is missing' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const ev1 = generateRoundEvent(initialState, 1);
      const state: GameState = {
        ...initialState,
        settings: { ...initialState.settings, ...normalizeRoomTiming(initialState.settings) },
        phaseDeadlineMs: Date.now() + roundDurationMs(initialState.settings.timerSeconds),
        activeEvents: [ev1],
        isPaused: false
      };

      const { data: roomRow, error: roomErr } = await admin
        .from('rooms')
        .insert({
          room_code: state.settings.roomCode,
          room_name: state.settings.roomName?.trim() || state.settings.roomCode,
          is_public: state.settings.isPublic ?? true,
          city_id: state.settings.cityId,
          industry_id: state.settings.industryId,
          case_id: state.settings.caseId ?? 'free_market',
          firm_count: state.settings.firmCount,
          total_rounds: state.settings.totalRounds,
          current_round: 1,
          phase: state.phase,
          seed: state.settings.seed,
          treasury_balance: state.treasuryBalance,
          mudaraba_pool_balance: state.mudarabaPoolBalance,
          sadaqa_pool_balance: state.sadaqaPoolBalance,
          state_snapshot: state
        })
        .select('id')
        .single();

      if (roomErr || !roomRow) {
        throw new Error(roomErr?.message ?? 'Failed to insert room');
      }

      const playerRows = state.players.map((p) => ({
        room_id: roomRow.id,
        auth_user_id: p.isHost && authUserId ? authUserId : null,
        client_player_id: p.id,
        name: p.name,
        is_bot: p.isBot,
        is_host: p.isHost,
        personal_cash: p.personalCash,
        mudaraba_fund_balance: p.mudarabaFundBalance,
        sadaqa_given: p.sadaqaGiven,
        trust_score: p.trustScore,
        is_bankrupt: p.isBankrupt,
        last_seen_at: p.isBot ? null : new Date().toISOString()
      }));
      const { error: playersErr } = await admin.from('players').insert(playerRows);
      if (playersErr) {
        const { error: cleanupErr } = await admin.from('rooms').delete().eq('id', roomRow.id);
        if (cleanupErr) {
          throw new Error(
            `Failed to insert room players: ${playersErr.message}; room cleanup failed: ${cleanupErr.message}`
          );
        }
        throw new Error(`Failed to insert room players: ${playersErr.message}`);
      }

      return new Response(JSON.stringify({ state }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { roomCode } = body as { roomCode: string };
    if (typeof action !== 'string' || typeof roomCode !== 'string' || !roomCode) {
      return new Response(JSON.stringify({ error: 'Invalid request' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    const supportedActions = [
      'join_room',
      'live_decision',
      'submit_decision',
      'submit_purchases',
      'bank_action',
      'sadaqa_submit',
      'zakat_pay',
      'direct_message',
      'muhtasib_signal',
      'election_vote',
      'finalize_election',
      'mayor_policy',
      'teacher_control',
      'resolve_round',
      'next_round',
      'restart_game',
      'leave_room',
      'presence_heartbeat',
      'update_bot_decisions'
    ];
    if (!supportedActions.includes(action)) {
      return new Response(JSON.stringify({ error: 'Unknown action' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    const { data: room, error: fetchErr } = await admin
      .from('rooms')
      .select('id, state_snapshot, state_version')
      .eq('room_code', roomCode)
      .single();

    if (fetchErr || !room?.state_snapshot) {
      return new Response(JSON.stringify({ error: 'Room not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const storedState = room.state_snapshot as GameState;
    const storedMessages = (room.state_snapshot as Record<string, unknown>).directMessages;
    let gs: GameState = {
      ...storedState,
      settings: {
        ...storedState.settings,
        ...normalizeRoomTiming(storedState.settings),
        electionsEnabled: storedState.settings.electionsEnabled ?? false
      },
      phaseDeadlineMs:
        storedState.phaseDeadlineMs ??
        (storedState.phase === 'business' || storedState.phase === 'consumer'
          ? Date.now() + roundDurationMs(storedState.settings.timerSeconds)
          : null),
      directMessages: Array.isArray(storedMessages)
        ? storedMessages.flatMap((message) => {
            const normalized = normalizeDirectMessage(
              message,
              storedState.settings.roomCode
            );
            return normalized ? [normalized] : [];
          })
        : [],
      nextRoundReadyPlayerIds: storedState.nextRoundReadyPlayerIds ?? [],
      restartReadyPlayerIds: storedState.restartReadyPlayerIds ?? []
    };
    let resolvedReport: GameState['reports'][number] | null = null;
    let claimedBot: { id: string; name: string } | null = null;
    const isCallerPlayer = async (playerId: string): Promise<boolean> => {
      const { data: membership, error } = await admin
        .from('players')
        .select('client_player_id')
        .eq('room_id', room.id)
        .eq('auth_user_id', authData.user.id)
        .maybeSingle();
      if (error) throw new Error(`Failed to verify room player: ${error.message}`);
      return membership?.client_player_id === playerId;
    };

    if (action === 'join_room') {
      const { playerId, playerName, firmName, authUserId } = body as {
        playerId: string;
        playerName: string;
        firmName: string;
        authUserId?: string;
      };
      if (
        authUserId !== authData.user.id ||
        typeof playerId !== 'string' ||
        !playerId ||
        typeof playerName !== 'string' ||
        !playerName.trim() ||
        typeof firmName !== 'string' ||
        !firmName.trim()
      ) {
        return new Response(JSON.stringify({ error: 'Invalid join request' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const { data: existingMembership, error: membershipErr } = await admin
        .from('players')
        .select('client_player_id')
        .eq('room_id', room.id)
        .eq('auth_user_id', authData.user.id)
        .maybeSingle();
      if (membershipErr) throw new Error(membershipErr.message);
      if (existingMembership && existingMembership.client_player_id !== playerId) {
        return new Response(JSON.stringify({ error: 'This account already joined with another player ID' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const already = gs.players.some((p) => p.id === playerId);
      if (!already) {
        const botIdx = gs.players.findIndex((p) => p.isBot);
        if (botIdx < 0) {
          return new Response(JSON.stringify({ error: 'Room is full' }), {
            status: 409,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
        const botP = gs.players[botIdx];
        const { data: claimedPlayer, error: claimErr } = await admin
          .from('players')
          .update({
            auth_user_id: authData.user.id,
            client_player_id: playerId,
            name: playerName.trim(),
            is_bot: false,
            last_seen_at: new Date().toISOString()
          })
          .eq('room_id', room.id)
          .eq('client_player_id', botP.id)
          .eq('is_bot', true)
          .is('auth_user_id', null)
          .select('client_player_id')
          .maybeSingle();
        if (claimErr) throw new Error(claimErr.message);
        if (!claimedPlayer) {
          return new Response(JSON.stringify({ error: 'Room slot is no longer available' }), {
            status: 409,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
        claimedBot = { id: botP.id, name: botP.name };
        gs = {
          ...gs,
          players: gs.players.map((p, idx) =>
            idx === botIdx ? { ...p, id: playerId, name: playerName.trim(), isBot: false } : p
          ),
          firms: gs.firms.map((f) =>
            f.id === botP.firmId
              ? { ...f, ownerId: playerId, name: firmName.trim(), isBot: false, botPersonality: undefined }
              : f
          )
        };
      } else {
        const { data: existingPlayer, error: playerErr } = await admin
          .from('players')
          .select('client_player_id')
          .eq('room_id', room.id)
          .eq('client_player_id', playerId)
          .eq('auth_user_id', authData.user.id)
          .maybeSingle();
        if (playerErr) throw new Error(playerErr.message);
        if (!existingPlayer) {
          return new Response(JSON.stringify({ error: 'Player ID is already in use' }), {
            status: 403,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
      }
      const { error: joinPresenceError } = await admin
        .from('players')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('room_id', room.id)
        .eq('client_player_id', playerId)
        .eq('auth_user_id', authData.user.id)
        .eq('is_bot', false);
      if (joinPresenceError) throw new Error(`Failed to record room join presence: ${joinPresenceError.message}`);
    } else {
      const { data: membership, error: membershipErr } = await admin
        .from('players')
        .select('client_player_id, is_host')
        .eq('room_id', room.id)
        .eq('auth_user_id', authData.user.id)
        .maybeSingle();
      if (membershipErr) throw new Error(membershipErr.message);
      if (!membership) {
        return new Response(JSON.stringify({ error: 'You are not a member of this room' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const suppliedPlayerId =
        action === 'live_decision' ||
        action === 'submit_decision' ||
        action === 'submit_purchases' ||
        action === 'bank_action' ||
        action === 'sadaqa_submit' ||
        action === 'zakat_pay' ||
        action === 'mayor_policy' ||
        action === 'leave_room' ||
        action === 'presence_heartbeat'
          ? body.playerId
          : action === 'muhtasib_signal'
            ? body.reporterPlayerId
            : action === 'election_vote'
              ? body.voterPlayerId
              : action === 'direct_message'
              ? body.message?.fromPlayerId ?? body.message?.senderId
                : null;
      if (suppliedPlayerId !== null && suppliedPlayerId !== membership.client_player_id) {
        return new Response(JSON.stringify({ error: 'Player identity does not match the session' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (
        (
          action === 'resolve_round' ||
          action === 'next_round' ||
          action === 'teacher_control' ||
          action === 'finalize_election'
        ) &&
        !membership.is_host
      ) {
        return new Response(JSON.stringify({ error: 'Only the room host can perform this action' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    }

    if (action === 'presence_heartbeat') {
      const { playerId } = body as { playerId?: string };
      if (!playerId || !(await isCallerPlayer(playerId))) {
        return new Response(JSON.stringify({ error: 'Player identity does not match the session' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const { data: activePlayer, error: heartbeatError } = await admin
        .from('players')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('room_id', room.id)
        .eq('client_player_id', playerId)
        .eq('auth_user_id', authData.user.id)
        .eq('is_bot', false)
        .select('id')
        .maybeSingle();
      if (heartbeatError) throw new Error(`Failed to update room presence: ${heartbeatError.message}`);
      if (!activePlayer) {
        return new Response(JSON.stringify({ error: 'Player is no longer active in this room' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (action === 'live_decision') {
      const { playerId, decision } = body as {
        playerId: string;
        decision: FirmDecision;
      };
      const player = gs.players.find((p) => p.id === playerId);
      const firm = gs.firms.find((f) => f.id === decision?.firmId);
      if (
        !decision ||
        !player ||
        player.firmId !== decision?.firmId ||
        !firm ||
        firm.status !== 'active' ||
        !Number.isSafeInteger(decision.price) ||
        decision.price <= 0 ||
        !Number.isSafeInteger(decision.quantity) ||
        decision.quantity < 0 ||
        !Number.isSafeInteger(decision.advertising) ||
        decision.advertising < 0 ||
        !Number.isFinite(decision.quality) ||
        (decision.declaredQuality !== undefined && !Number.isFinite(decision.declaredQuality)) ||
        (decision.forecastUnits !== undefined && !Number.isFinite(decision.forecastUnits)) ||
        (decision.forecastProfit !== undefined && !Number.isFinite(decision.forecastProfit))
      ) {
        return new Response(JSON.stringify({ error: 'Invalid live business decision' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (
        (gs.phase !== 'business' && gs.phase !== 'consumer') ||
        gs.isPaused ||
        isRoundTimerExpired(gs.phaseDeadlineMs)
      ) {
        return new Response(JSON.stringify({ error: 'Live decision window is closed' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const ceiling = gs.policy.priceCeilingEnabled ? gs.policy.priceCeiling : null;
      const safeDecision = {
        ...decision,
        price: ceiling && ceiling > 0
          ? Math.min(decision.price, Math.round(ceiling))
          : decision.price
      };
      gs = {
        ...gs,
        pendingDecisions: {
          ...gs.pendingDecisions,
          [safeDecision.firmId]: safeDecision
        }
      };
    } else if (action === 'submit_decision') {
      const { playerId, decision, forceAdvance = false } = body as {
        playerId: string;
        decision: FirmDecision;
        forceAdvance?: boolean;
      };
      const player = gs.players.find((p) => p.id === playerId);
      if (
        !player ||
        player.firmId !== decision?.firmId ||
        !Number.isSafeInteger(decision.price) ||
        decision.price <= 0 ||
        !Number.isSafeInteger(decision.quantity) ||
        decision.quantity < 0 ||
        !Number.isSafeInteger(decision.advertising) ||
        decision.advertising < 0
      ) {
        return new Response(JSON.stringify({ error: 'Invalid business decision' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (gs.phase !== 'business') {
        return new Response(JSON.stringify({ error: 'Business phase is closed' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (forceAdvance && !player.isHost) {
        return new Response(JSON.stringify({ error: 'Only the room host can advance the timed phase' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (forceAdvance && !isRoundTimerExpired(gs.phaseDeadlineMs)) {
        return new Response(JSON.stringify({ error: 'The round timer has not expired' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const safeDecision = {
        ...decision,
        price: getEffectivePrice(decision.price, gs.policy)
      };
      const nextPending = { ...gs.pendingDecisions, [safeDecision.firmId]: safeDecision };
      if (forceAdvance) {
        for (const waitingPlayer of gs.players) {
          if (waitingPlayer.isBot || waitingPlayer.isBankrupt || nextPending[waitingPlayer.firmId]) continue;
          const waitingFirm = gs.firms.find((firm) => firm.id === waitingPlayer.firmId);
          if (waitingFirm) nextPending[waitingFirm.id] = { ...waitingFirm.lastDecision };
        }
      }
      const nextReady = Array.from(new Set([...gs.readyPlayerIds, playerId]));
      const humans = gs.players.filter((p) => !p.isBot && !p.isBankrupt);
      const allReady = forceAdvance || humans.every((p) => nextReady.includes(p.id));
      gs = {
        ...gs,
        pendingDecisions: nextPending,
        readyPlayerIds: allReady ? [] : nextReady,
        phase: allReady ? 'consumer' : gs.phase
      };
    } else if (action === 'submit_purchases') {
      const { playerId, purchases } = body as { playerId: string; purchases: PlayerPurchaseOrder[] };
      if (
        !Array.isArray(purchases) ||
        purchases.some(
          (purchase) =>
            purchase.buyerPlayerId !== playerId ||
            !gs.firms.some((firm) => firm.id === purchase.targetFirmId) ||
            !Number.isSafeInteger(purchase.quantity) ||
            purchase.quantity < 1
        )
      ) {
        return new Response(JSON.stringify({ error: 'Invalid purchase order' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (gs.phase !== 'consumer') {
        return new Response(JSON.stringify({ error: 'Consumer phase is closed' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = { ...gs, pendingPurchases: [...gs.pendingPurchases, ...purchases] };
    } else if (action === 'bank_action') {
      const { playerId, payload } = body as {
        playerId: string;
        payload: BankActionPayload;
      };
      const validKinds = [
        'murabaha',
        'mudaraba_biz',
        'mudaraba_invest',
        'mudaraba_withdraw',
        'qard',
        'ijara',
        'salam',
        'rahn'
      ];
      if (!payload || !validKinds.includes(payload.kind)) {
        return new Response(JSON.stringify({ error: 'Invalid bank action' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (
        payload.kind !== 'ijara' &&
        (!Number.isSafeInteger('amount' in payload ? payload.amount : payload.units) ||
          ('amount' in payload ? payload.amount : payload.units) <= 0)
      ) {
        return new Response(JSON.stringify({ error: 'Invalid bank action amount' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (payload.kind === 'murabaha' && !Number.isSafeInteger(payload.installments)) {
        return new Response(JSON.stringify({ error: 'Invalid Murabaha installment count' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const result = applyBankAction(gs, playerId, payload);
      if (!result.nextState) {
        return new Response(JSON.stringify({ errorKey: result.errorKey ?? 'online_action_failed' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = result.nextState;
    } else if (action === 'sadaqa_submit') {
      const { playerId, amount } = body as { playerId: string; amount: number };
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        return new Response(JSON.stringify({ error: 'Invalid sadaqa amount' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (gs.phase !== 'consumer') {
        return new Response(JSON.stringify({ error: 'Consumer phase is closed' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const donor = gs.players.find((player) => player.id === playerId);
      const city = CITIES[gs.settings.cityId];
      const projectedSubsidy =
        gs.treasuryBalance >= gs.policy.residentSubsidy ? gs.policy.residentSubsidy : 0;
      const alreadyQueued = (gs.pendingSadaqa ?? [])
        .filter((entry) => entry.playerId === playerId)
        .reduce((total, entry) => total + entry.amount, 0);
      const available = (donor?.personalCash ?? 0) + city.walletBase + projectedSubsidy - alreadyQueued;
      if (!donor || amount > available) {
        return new Response(JSON.stringify({ error: 'Sadaqa exceeds the available balance' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = {
        ...gs,
        pendingSadaqa: [...(gs.pendingSadaqa ?? []), { playerId, amount: Math.round(amount) }]
      };
    } else if (action === 'zakat_pay') {
      const { playerId, amount } = body as { playerId: string; amount: number };
      const payer = gs.players.find((p) => p.id === playerId);
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        return new Response(JSON.stringify({ error: 'Invalid zakat amount' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const safeAmt = amount;
      if (!payer || payer.personalCash < safeAmt) {
        return new Response(JSON.stringify({ error: 'Insufficient personal balance' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const tx = createLedgerTx(
          `srv_zak_${gs.currentRound}_${Date.now()}`,
          gs.currentRound,
          'zakat',
          `Zakat contribution by ${payer.name}`,
          `player_wallet:${payer.id}`,
          'ext:sadaqa_fund',
          safeAmt
        );
      if (!tx) throw new Error('Failed to create Zakat ledger transaction');
      assertLedgerBalanced([tx]);
      gs = {
        ...gs,
        sadaqaPoolBalance: gs.sadaqaPoolBalance + safeAmt,
        pendingBankLedger: [...(gs.pendingBankLedger ?? []), tx],
        players: gs.players.map((p) =>
          p.id === payer.id
            ? {
                ...p,
                personalCash: p.personalCash - safeAmt,
                zakatPaidTotal: (p.zakatPaidTotal ?? 0) + safeAmt,
                sadaqaGiven: p.sadaqaGiven + safeAmt
              }
            : p
        )
      };
    } else if (action === 'direct_message') {
      const rawMessage = (body as { message: unknown }).message;
      const message = normalizeDirectMessage(rawMessage, gs.settings.roomCode);
      if (
        !message ||
        message.id.length === 0 ||
        message.id.length > 120 ||
        message.roomCode !== gs.settings.roomCode ||
        message.fromPlayerId === message.toPlayerId ||
        !gs.players.some((player) => player.id === message.fromPlayerId && !player.isBot) ||
        !gs.players.some((player) => player.id === message.toPlayerId) ||
        typeof message.text !== 'string' ||
        !message.text.trim() ||
        message.text.length > 300
      ) {
        return new Response(JSON.stringify({ error: 'Invalid direct message' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const { data: senderRow, error: senderErr } = await admin
        .from('players')
        .select('id')
        .eq('room_id', room.id)
        .eq('client_player_id', message.fromPlayerId)
        .maybeSingle();
      const { data: recipientRow, error: recipientErr } = await admin
        .from('players')
        .select('id')
        .eq('room_id', room.id)
        .eq('client_player_id', message.toPlayerId)
        .maybeSingle();
      if (senderErr || recipientErr) {
        throw new Error(senderErr?.message ?? recipientErr?.message ?? 'Failed to map chat participants');
      }
      if (!senderRow || !recipientRow) {
        return new Response(JSON.stringify({ error: 'Chat participants are not in this room' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const canonicalMessage: DirectMessage = {
        ...message,
        round: gs.currentRound,
        text: message.text.trim(),
        createdAt: Number.isFinite(message.createdAt) ? message.createdAt : Date.now()
      };
      const { error: insertMessageError } = await admin.from('direct_messages').upsert(
        {
          room_id: room.id,
          round: canonicalMessage.round,
          sender_id: senderRow.id,
          recipient_id: recipientRow.id,
          client_message_id: canonicalMessage.id,
          sender_client_id: canonicalMessage.fromPlayerId,
          recipient_client_id: canonicalMessage.toPlayerId,
          body: canonicalMessage.text,
          created_at: new Date(canonicalMessage.createdAt).toISOString()
        },
        { onConflict: 'room_id,client_message_id', ignoreDuplicates: true }
      );
      if (insertMessageError) throw new Error(`Failed to persist direct message: ${insertMessageError.message}`);

      const currentMessages = gs.directMessages ?? [];
      const isNewMessage = !currentMessages.some(
        (existingMessage) => existingMessage.id === canonicalMessage.id
      );
      const recipient = gs.players.find((player) => player.id === canonicalMessage.toPlayerId);
      const messages = isNewMessage ? [...currentMessages, canonicalMessage] : currentMessages;
      if (isNewMessage && recipient?.isBot) {
        messages.push({
          id: `bot_reply_${canonicalMessage.id}`,
          roomCode: gs.settings.roomCode,
          round: gs.currentRound,
          fromPlayerId: recipient.id,
          toPlayerId: canonicalMessage.fromPlayerId,
          text: 'Спасибо за сообщение. Я отвечаю автоматически и рассматриваю только системные игровые механики.',
          createdAt: Date.now()
        });
      }
      gs = { ...gs, directMessages: messages };
    } else if (action === 'muhtasib_signal') {
      const { reporterPlayerId, targetFirmId, reason } = body as {
        reporterPlayerId: string;
        targetFirmId: string;
        reason: string;
      };
      if (!gs.firms.some((firm) => firm.id === targetFirmId) || !reason?.trim()) {
        return new Response(JSON.stringify({ error: 'Invalid Muhtasib report' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = {
        ...gs,
        muhtasibReports: [
          ...(gs.muhtasibReports ?? []),
          { reporterPlayerId, targetFirmId, round: gs.currentRound, reason }
        ]
      };
    } else if (action === 'election_vote') {
      const { voterPlayerId, candidatePlayerId } = body as {
        voterPlayerId: string;
        candidatePlayerId: string;
      };
      if (
        !(await isCallerPlayer(voterPlayerId)) ||
        gs.electionState?.status !== 'voting' ||
        !gs.electionState?.candidates.some((candidate) => candidate.playerId === candidatePlayerId)
      ) {
        return new Response(JSON.stringify({ error: 'Election is closed or candidate is invalid' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = advanceRoomRoundIfReady(castRoomElectionVote(gs, voterPlayerId, candidatePlayerId));
    } else if (action === 'finalize_election') {
      if (!gs.electionState || gs.electionState.status !== 'voting') {
        return new Response(JSON.stringify({ error: 'Election is not open' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = advanceRoomRoundIfReady(completeElection(gs));
    } else if (action === 'mayor_policy') {
      const { playerId, proposed } = body as { playerId: string; proposed: Partial<HokimPolicy> };
      if (gs.currentMayorPlayerId !== playerId) {
        return new Response(JSON.stringify({ error: 'Only the current mayor can set policy' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = {
        ...gs,
        pendingPolicyNextRound: applyMayorPolicyConstraints(
          gs.policy,
          proposed,
          gs.treasuryBalance,
          gs.players.length
        )
      };
    } else if (action === 'teacher_control') {
      const { isPaused, shock } = body as { isPaused?: boolean; shock?: MarketEvent | null };
      gs = {
        ...gs,
        isPaused: isPaused ?? gs.isPaused,
        pendingTeacherEvent: shock !== undefined ? shock : gs.pendingTeacherEvent
      };
    } else if (action === 'update_bot_decisions') {
      const { hostPlayerId } = body as { hostPlayerId?: string };
      const host = gs.players.find((player) => player.id === hostPlayerId);
      if (!hostPlayerId || !(await isCallerPlayer(hostPlayerId)) || !host?.isHost) {
        return new Response(JSON.stringify({ error: 'Only the room host can update bot decisions' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (
        (gs.phase !== 'business' && gs.phase !== 'consumer') ||
        gs.isPaused ||
        isRoundTimerExpired(gs.phaseDeadlineMs)
      ) {
        return new Response(JSON.stringify({ error: 'Bot decisions are not available now' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const event = gs.activeEvents?.find((item) => item.round === gs.currentRound);
      const city = getEffectiveCityIndustry(
        gs.settings.cityId,
        gs.settings.industryId ?? 'bakery',
        event?.costMultiplier ?? 1
      );
      const updated = calculateBotLiveDecisions(gs, city, event?.demandMultiplier ?? 1);
      if (updated === gs) {
        return new Response(JSON.stringify({ state: gs }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = updated;
    } else if (action === 'resolve_round') {
      if (gs.phase !== 'consumer') {
        return new Response(JSON.stringify({ error: 'Consumer phase is not ready to resolve' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (!isRoundTimerExpired(gs.phaseDeadlineMs)) {
        return new Response(JSON.stringify({ error: 'The round timer has not expired' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const effCity = getEffectiveCityIndustry(gs.settings.cityId, gs.settings.industryId ?? 'bakery');
      const completeDecisions: Record<string, FirmDecision> = { ...gs.pendingDecisions };
      for (const f of gs.firms) {
        if (f.status !== 'active') continue;
        if (f.isBot) {
          completeDecisions[f.id] = gs.pendingDecisions[f.id] ?? decideBotFirmMove(
            f,
            gs.firms,
            effCity,
            gs.currentRound,
            gs.settings.seed,
            gs.settings.botDifficulty
          );
        } else if (!completeDecisions[f.id]) {
          completeDecisions[f.id] = { ...f.lastDecision };
        }
      }

      const result = resolveRound(gs, completeDecisions, gs.pendingPurchases);
      const bankTxs = (gs.pendingBankLedger ?? []).filter((t) => t.round === gs.currentRound);
      const mergedReport = {
        ...result.report,
        ledger: [...bankTxs, ...result.report.ledger]
      };
      resolvedReport = mergedReport;
      assertLedgerBalanced(mergedReport.ledger);

      const isLastRound = gs.currentRound >= gs.settings.totalRounds;
      const electionState = isLastRound
        ? null
        : createElectionForNextRound({
            ...gs,
            players: result.nextPlayers,
            reports: [...gs.reports, mergedReport]
          });

      gs = {
        ...gs,
        phase: isLastRound ? 'finished' : 'report',
        phaseDeadlineMs: null,
        treasuryBalance: result.nextTreasury,
        mudarabaPoolBalance: result.nextMudarabaPool,
        sadaqaPoolBalance: result.nextSadaqaPool,
        prevPriceIndex: result.nextPriceIndex,
        firms: result.nextFirms,
        players: result.nextPlayers,
        pendingDecisions: {},
        pendingPurchases: [],
        pendingSadaqa: [],
        pendingBankLedger: [],
        electionState,
        readyPlayerIds: [],
        nextRoundReadyPlayerIds: [],
        reports: [...gs.reports, mergedReport]
      };
    } else if (action === 'next_round') {
      const { playerId } = body as { playerId?: string };
      if (gs.phase !== 'report' || !playerId || !(await isCallerPlayer(playerId))) {
        return new Response(JSON.stringify({ error: 'Invalid player or round report is not ready' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = markRoomReadyForNextRound(gs, playerId);
    } else if (action === 'restart_game') {
      const { playerId } = body as { playerId?: string };
      if (gs.phase !== 'finished' || !playerId || !(await isCallerPlayer(playerId))) {
        return new Response(JSON.stringify({ error: 'Invalid player or game is not finished' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = markRoomReadyForRestart(gs, playerId);
    } else if (action === 'leave_room') {
      const { playerId } = body as { playerId?: string };
      if (!playerId || !(await isCallerPlayer(playerId))) {
        return new Response(JSON.stringify({ error: 'Invalid player or room membership' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      gs = markPlayerLeftRoom(gs, playerId);
    }

    const { data: updatedRoom, error: updateErr } = await admin
      .from('rooms')
      .update({
        current_round: gs.currentRound,
        phase: gs.phase,
        treasury_balance: gs.treasuryBalance,
        mudaraba_pool_balance: gs.mudarabaPoolBalance,
        sadaqa_pool_balance: gs.sadaqaPoolBalance,
        state_snapshot: gs,
        state_version: room.state_version + 1
      })
      .eq('id', room.id)
      .eq('state_version', room.state_version)
      .select('id')
      .maybeSingle();
    if (updateErr) throw new Error(`Failed to save room state: ${updateErr.message}`);
    if (!updatedRoom) {
      if (claimedBot) {
        const { error: rollbackErr } = await admin
          .from('players')
          .update({
            auth_user_id: null,
            client_player_id: claimedBot.id,
            name: claimedBot.name,
            is_bot: true
          })
          .eq('room_id', room.id)
          .eq('client_player_id', body.playerId);
        if (rollbackErr) {
          throw new Error(`Room join raced and player slot rollback failed: ${rollbackErr.message}`);
        }
      }
      return new Response(JSON.stringify({ error: 'Room changed concurrently; retry this action' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (action === 'leave_room') {
      const playerId = (body as { playerId?: string }).playerId;
      if (!playerId) throw new Error('Leaving player ID is missing.');
      const { data: releasedPlayer, error: leaveErr } = await admin
        .from('players')
        .update({ auth_user_id: null, is_bot: true, is_host: false, last_seen_at: null })
        .eq('room_id', room.id)
        .eq('client_player_id', playerId)
        .select('id')
        .maybeSingle();
      if (leaveErr) throw new Error(`Failed to release leaving player slot: ${leaveErr.message}`);
      if (!releasedPlayer) throw new Error('Leaving player slot was not found.');

      const nextHost = gs.players.find((player) => player.isHost);
      if (nextHost) {
        const { data: promotedPlayer, error: promoteErr } = await admin
          .from('players')
          .update({ is_host: true })
          .eq('room_id', room.id)
          .eq('client_player_id', nextHost.id)
          .select('id')
          .maybeSingle();
        if (promoteErr) throw new Error(`Failed to promote room host: ${promoteErr.message}`);
        if (!promotedPlayer) throw new Error('Promoted room host was not found.');
      }
    }

    if (resolvedReport) {
      const { error: roundErr } = await admin.from('rounds').upsert({
        room_id: room.id,
        round: resolvedReport.macro.round,
        macro_json: resolvedReport.macro,
        firm_reports_json: resolvedReport.firmReports,
        ledger_json: resolvedReport.ledger
      });
      if (roundErr) throw new Error(`Failed to save round report: ${roundErr.message}`);
    }

    return new Response(JSON.stringify({ state: gs }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
