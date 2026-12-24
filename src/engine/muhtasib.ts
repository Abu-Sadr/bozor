import { getEffectiveCityIndustry } from '../data/industries';
import { createLedgerTx } from './ledger';
import { createRng, deriveSeed } from './rng';
import type {
  FirmDecision,
  GameState,
  LedgerTransaction,
  MarketEvent,
  MuhtasibSanction,
  MuhtasibViolationType,
  RoundReport
} from './types';

export function generateRoundEvent(
  state: GameState,
  round: number
): MarketEvent {
  const caseId = state.settings.caseId ?? 'free_market';

  if (caseId === 'raw_spike' && round >= 2 && round <= 4) {
    return {
      id: `ev_r${round}`,
      round,
      kind: 'raw_cost_surge',
      costMultiplier: 1.45,
      demandMultiplier: 1.0,
      titleRu: 'Шок предложения: стоимость сырья выросла на 45%!',
      titleUz: 'Taklif shoki: xomashyo narxi 45% ga oshdi!' // TODO: проверить носителем
    };
  }
  if (caseId === 'tourist_season' && round % 2 === 0) {
    return {
      id: `ev_r${round}`,
      round,
      kind: 'demand_boom',
      costMultiplier: 1.0,
      demandMultiplier: 1.35,
      titleRu: 'Туристический наплыв: городской спрос +35%!',
      titleUz: 'Sayyohlik mavsumi: shahar talabi +35%!' // TODO: проверить носителем
    };
  }
  if (caseId === 'demand_slump' && round >= 2 && round <= 5) {
    return {
      id: `ev_r${round}`,
      round,
      kind: 'demand_slump',
      costMultiplier: 1.0,
      demandMultiplier: 0.72,
      titleRu: 'Спад доходов жителей: спрос снижен на 28%.',
      titleUz: 'Aholi daromadlari pasayishi: talab 28% ga kamaydi.' // TODO: проверить носителем
    };
  }
  if (caseId === 'free_market') {
    return {
      id: `ev_r${round}`,
      round,
      kind: 'normal_market',
      costMultiplier: 1.0,
      demandMultiplier: 1.0,
      titleRu: 'Стабильный рыночный раунд без внешних шоков.',
      titleUz: 'Tashqi shoklarsiz barqaror bozor raundi.' // TODO: проверить носителем
    };
  }

  if (round === 1) {
    return {
      id: `ev_r${round}`,
      round,
      kind: 'normal_market',
      costMultiplier: 1.0,
      demandMultiplier: 1.0,
      titleRu: 'Открытие рынка: базовые условия города.',
      titleUz: 'Bozor ochilishi: shaharning asosiy sharoitlari.' // TODO: проверить носителем
    };
  }

  const rng = createRng(deriveSeed(state.settings.seed, round, 777));
  const roll = rng();
  if (roll < 0.15) {
    return {
      id: `ev_r${round}`,
      round,
      kind: 'raw_cost_surge',
      costMultiplier: 1.2,
      demandMultiplier: 1.0,
      titleRu: 'Логистическая задержка: сырьё +20% в этом раунде.',
      titleUz: 'Logistika kechikishi: xomashyo bu raundda +20%.' // TODO: проверить носителем
    };
  }
  if (roll > 0.85) {
    return {
      id: `ev_r${round}`,
      round,
      kind: 'demand_boom',
      costMultiplier: 1.0,
      demandMultiplier: 1.2,
      titleRu: 'Праздничная ярмарка: спрос в городе +20%!',
      titleUz: 'Bayram yarmarkasi: shaharda talab +20%!' // TODO: проверить носителем
    };
  }
  return {
    id: `ev_r${round}`,
    round,
    kind: 'normal_market',
    costMultiplier: 1.0,
    demandMultiplier: 1.0,
    titleRu: 'Обычный рыночный день: стабильный спрос и поставки.',
    titleUz: 'Odatiy bozor kuni: barqaror talab va yetkazib berish.' // TODO: проверить носителем
  };
}

/**
 * Muhtasib market inspector (Stage 2).
 * Inspects current-round decisions, post-round endingCash, direct messages, and deal proposals.
 * Refunds are strictly capped by actual post-round endingCash so ledger === endingCash delta.
 * Sanctions have ZERO monetary fines — only disgorgement of excess profit + trustScore reduction.
 */
export function inspectMarketWithMuhtasib(
  state: GameState,
  report: RoundReport,
  currentDecisions?: Record<string, FirmDecision>
): {
  sanctions: MuhtasibSanction[];
  ledger: LedgerTransaction[];
  trustUpdates: Record<string, number>;
  cashDeductions: Record<string, number>;
  sadaqaAdded: number;
} {
  const sanctions: MuhtasibSanction[] = [];
  const ledger: LedgerTransaction[] = [];
  const trustUpdates: Record<string, number> = {};
  const cashDeductions: Record<string, number> = {};
  let sadaqaAdded = 0;

  const effCity = getEffectiveCityIndustry(state.settings.cityId, state.settings.industryId);
  const round = report.round;
  const recentMessages = (state.directMessages ?? []).filter(
    (m) => m.round === round || m.round === round - 1
  );
  const recentProposals = (state.dealProposals ?? []).filter(
    (proposal) => proposal.round === round && proposal.status !== 'rejected'
  );

  for (const fr of report.firmReports) {
    const firm = state.firms.find((f) => f.id === fr.firmId);
    if (!firm || firm.status !== 'active') continue;

    const decision = currentDecisions?.[firm.id] ?? firm.lastDecision;
    const actualQuality = decision.quality || 1.0;
    const declaredQuality = decision.declaredQuality ?? actualQuality;

    // 1. Ghash / Tadlis: declared quality materially above produced quality in current round
    if (declaredQuality - actualQuality > 0.15 && fr.revenue > 0) {
      const availablePostRoundCash = Math.max(0, fr.endingCash - (cashDeductions[firm.id] ?? 0));
      const refund = Math.min(availablePostRoundCash, Math.floor(fr.revenue * 0.1));
      cashDeductions[firm.id] = (cashDeductions[firm.id] ?? 0) + refund;
      sadaqaAdded += refund;
      trustUpdates[firm.ownerId] = (trustUpdates[firm.ownerId] ?? 0) - 12;

      const tx = createLedgerTx(
        `muh_ghash_r${round}_${firm.id}`,
        round,
        'muhtasib_refund',
        `Muhtasib refund for quality mismatch (ghash) at ${firm.name}`,
        `firm:${firm.id}`,
        'ext:sadaqa_fund',
        refund
      );
      if (tx) ledger.push(tx);

      sanctions.push({
        id: `san_ghash_${round}_${firm.id}`,
        round,
        targetFirmId: firm.id,
        targetFirmName: firm.name,
        violation: 'ghash',
        refundAmount: refund,
        trustPenalty: 12,
        noteRu: `Гашш/тадлис: заявленное качество не совпало с фактическим. Возврат выгоды ${refund} сум без денежных пени.`,
        noteUz: `G'ashsh/tadlis: e'lon qilingan sifat haqiqiy sifatga mos kelmadi. Jarimasiz ${refund} so'm qaytarildi.` // TODO: проверить носителем
      });
    }

    // 2. Ihtikar: hoarding while market has shortage & excessive markup
    if (
      report.macro.visibleShortageUnits > 50 &&
      fr.endingInventory > Math.max(500, fr.produced * 0.5) &&
      fr.effectivePrice > effCity.priceRef * 1.6
    ) {
      const availablePostRoundCash = Math.max(0, fr.endingCash - (cashDeductions[firm.id] ?? 0));
      const refund = Math.min(
        availablePostRoundCash,
        Math.floor(Math.max(0, fr.netProfit) * 0.15)
      );
      cashDeductions[firm.id] = (cashDeductions[firm.id] ?? 0) + refund;
      sadaqaAdded += refund;
      trustUpdates[firm.ownerId] = (trustUpdates[firm.ownerId] ?? 0) - 10;

      const tx = createLedgerTx(
        `muh_iht_r${round}_${firm.id}`,
        round,
        'muhtasib_refund',
        `Muhtasib disgorgement for hoarding (ihtikar) at ${firm.name}`,
        `firm:${firm.id}`,
        'ext:sadaqa_fund',
        refund
      );
      if (tx) ledger.push(tx);

      sanctions.push({
        id: `san_iht_${round}_${firm.id}`,
        round,
        targetFirmId: firm.id,
        targetFirmName: firm.name,
        violation: 'ihtikar',
        refundAmount: refund,
        trustPenalty: 10,
        noteRu: 'Ихтикар: удержание крупных запасов при дефиците и высокой цене. Снижен trustScore.',
        noteUz: "Ihtikor: taqchillik va yuqori narx sharoitida zaxirani ushlab turish. Ishonch reytingi pasaydi." // TODO: проверить носителем
      });
    }
  }

  // 3. Price collusion anomaly after 1-on-1 chat
  const highPriceFirms = report.firmReports.filter(
    (fr) => fr.effectivePrice >= effCity.priceRef * 1.35
  );
  if (highPriceFirms.length >= 2 && recentMessages.length > 0) {
    for (const fr of highPriceFirms) {
      const firm = state.firms.find((f) => f.id === fr.firmId);
      if (!firm) continue;
      const chatted = recentMessages.some(
        (m) => m.fromPlayerId === firm.ownerId || m.toPlayerId === firm.ownerId
      );
      if (!chatted) continue;

      const availablePostRoundCash = Math.max(0, fr.endingCash - (cashDeductions[firm.id] ?? 0));
      const refund = Math.min(
        availablePostRoundCash,
        Math.floor(Math.max(0, fr.netProfit) * 0.12)
      );
      cashDeductions[firm.id] = (cashDeductions[firm.id] ?? 0) + refund;
      sadaqaAdded += refund;
      trustUpdates[firm.ownerId] = (trustUpdates[firm.ownerId] ?? 0) - 10;

      const tx = createLedgerTx(
        `muh_col_r${round}_${firm.id}`,
        round,
        'muhtasib_refund',
        `Muhtasib collusion check refund at ${firm.name}`,
        `firm:${firm.id}`,
        'ext:sadaqa_fund',
        refund
      );
      if (tx) ledger.push(tx);

      sanctions.push({
        id: `san_col_${round}_${firm.id}`,
        round,
        targetFirmId: firm.id,
        targetFirmName: firm.name,
        violation: 'collusion',
        refundAmount: refund,
        trustPenalty: 10,
        noteRu: 'Подозрение на ценовой сговор после личной переписки: возврат сверхвыгоды без пени.',
        noteUz: "Shaxsiy yozishmadan keyin narx kelishuvi shubhasi: ortiqcha foyda jarimasiz qaytarildi." // TODO: проверить носителем
      });
    }
  }

  const collusionPattern =
    /(сговор|зафиксируем цену|не снижать цену|держать цену|согласуем цены|price.?fix|collusion|narxni kelish|narxni tushirmay)/i;
  const boycottPattern =
    /(бойкот|не покупать|не продавать|не поставлять|бойкотировать|boycott|sotib olma|sotmang|yetkazib bermang)/i;
  const suspiciousParticipants = new Map<string, MuhtasibViolationType>();

  for (const message of recentMessages) {
    const violation = collusionPattern.test(message.text)
      ? 'collusion'
      : boycottPattern.test(message.text)
        ? 'boycott'
        : null;
    if (!violation) continue;

    for (const playerId of [message.fromPlayerId, message.toPlayerId]) {
      const player = state.players.find((item) => item.id === playerId);
      const firm = player && state.firms.find((item) => item.id === player.firmId);
      if (firm?.status === 'active' && !suspiciousParticipants.has(firm.id)) {
        suspiciousParticipants.set(firm.id, violation);
      }
    }
  }

  for (const proposal of recentProposals) {
    const violation =
      collusionPattern.test(proposal.termsSummary)
        ? 'collusion'
        : boycottPattern.test(proposal.termsSummary)
          ? 'boycott'
          : null;
    if (!violation) continue;

    for (const firmId of [proposal.fromFirmId, proposal.toFirmId]) {
      const firm = state.firms.find((item) => item.id === firmId && item.status === 'active');
      if (firm && !suspiciousParticipants.has(firm.id)) {
        suspiciousParticipants.set(firm.id, violation);
      }
    }
  }

  for (const [firmId, violation] of suspiciousParticipants) {
    const firm = state.firms.find((item) => item.id === firmId);
    if (!firm) continue;
    if (
      sanctions.some(
        (sanction) => sanction.targetFirmId === firmId && sanction.violation === violation
      )
    ) {
      continue;
    }
    const trustPenalty = violation === 'boycott' ? 8 : 10;
    trustUpdates[firm.ownerId] = (trustUpdates[firm.ownerId] ?? 0) - trustPenalty;
    sanctions.push({
      id: `san_${violation}_${round}_${firm.id}`,
      round,
      targetFirmId: firm.id,
      targetFirmName: firm.name,
      violation,
      refundAmount: 0,
      trustPenalty,
      noteRu:
        violation === 'boycott'
          ? 'Подозрительная договорённость о бойкоте конкурента: требуется проверка Мухтасиба; денежные штрафы и пени не применяются.'
          : 'Подозрительная договорённость о ценовом сговоре: требуется проверка Мухтасиба; денежные штрафы и пени не применяются.',
      noteUz:
        violation === 'boycott'
          ? "Raqibni boykot qilish bo'yicha shubhali kelishuv: Muhtasib tekshiruvi talab qilinadi; pul jarimasi va penya qo'llanmaydi."
          : "Narx kelishuvi bo'yicha shubhali bitim: Muhtasib tekshiruvi talab qilinadi; pul jarimasi va penya qo'llanmaydi."
    });
  }

  return { sanctions, ledger, trustUpdates, cashDeductions, sadaqaAdded };
}