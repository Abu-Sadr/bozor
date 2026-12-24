import type {
  ElectionCandidate,
  ElectionState,
  GameState,
  HokimPolicy,
  MayorTermReport,
  RoundReport
} from './types';

/**
 * Constrained Mayor policy update (takes effect next round).
 * Tax step capped at +/-10 p.p. per round; sales tax capped at 0..15%; treasury cannot go negative.
 */
export function applyMayorPolicyConstraints(
  current: HokimPolicy,
  proposed: Partial<HokimPolicy>,
  treasuryBalance: number,
  residentCount: number
): HokimPolicy {
  const targetTax = proposed.profitTaxRate ?? current.profitTaxRate;
  const maxStep = 0.1;
  const clampedDelta = Math.max(
    -maxStep,
    Math.min(maxStep, targetTax - current.profitTaxRate)
  );
  const nextTax = Number(
    Math.max(0, Math.min(0.6, current.profitTaxRate + clampedDelta)).toFixed(2)
  );

  const nextSalesTax = Number(
    Math.max(0, Math.min(0.15, proposed.salesTaxRate ?? current.salesTaxRate ?? 0)).toFixed(2)
  );

  const requestedSubsidy = Math.max(
    0,
    Math.round(proposed.residentSubsidy ?? current.residentSubsidy)
  );
  const maxAffordableSubsidy = Math.floor(
    Math.max(0, treasuryBalance) / Math.max(1, residentCount)
  );
  const nextSubsidy = Math.min(requestedSubsidy, maxAffordableSubsidy);

  const ceilingEnabled = proposed.priceCeilingEnabled ?? current.priceCeilingEnabled;
  const nextCeiling = ceilingEnabled
    ? Math.max(1_000, Math.round(proposed.priceCeiling ?? current.priceCeiling ?? 5_000))
    : null;

  return {
    ...current,
    profitTaxRate: nextTax,
    salesTaxRate: nextSalesTax,
    priceCeilingEnabled: ceilingEnabled,
    priceCeiling: nextCeiling,
    residentSubsidy: nextSubsidy,
    murabahaMarkupPerUnit: Math.max(
      0,
      Math.round(proposed.murabahaMarkupPerUnit ?? current.murabahaMarkupPerUnit)
    ),
    mudarabaBankShare: Number(
      Math.max(0.1, Math.min(0.7, proposed.mudarabaBankShare ?? current.mudarabaBankShare)).toFixed(2)
    )
  };
}

export function evolveKeynesianBotPolicy(
  current: HokimPolicy,
  reports: RoundReport[],
  treasuryBalance: number,
  residentCount: number
): HokimPolicy {
  if (current.rulerPreset !== 'keynesian') return current;
  if (reports.length < 3) {
    return applyMayorPolicyConstraints(
      current,
      { profitTaxRate: 0.25 },
      treasuryBalance,
      residentCount
    );
  }
  const r1 = reports[reports.length - 1].macro.gdp;
  const r2 = reports[reports.length - 2].macro.gdp;
  const r3 = reports[reports.length - 3].macro.gdp;

  if (r1 < r2 && r2 < r3) {
    return applyMayorPolicyConstraints(
      current,
      {
        profitTaxRate: Math.max(0.15, current.profitTaxRate - 0.05),
        residentSubsidy: 180_000
      },
      treasuryBalance,
      residentCount
    );
  }
  return applyMayorPolicyConstraints(
    current,
    { profitTaxRate: 0.25, residentSubsidy: 80_000 },
    treasuryBalance,
    residentCount
  );
}

export function createElectionCandidates(state: GameState): ElectionCandidate[] {
  const candidates: ElectionCandidate[] = [];

  for (const p of state.players.filter((pl) => !pl.isBot)) {
    candidates.push({
      playerId: p.id,
      name: p.name,
      isBot: false,
      rulerPreset: state.policy.rulerPreset,
      proposedTaxRate: state.policy.profitTaxRate,
      proposedCeilingEnabled: state.policy.priceCeilingEnabled,
      proposedCeiling: state.policy.priceCeiling,
      proposedSubsidy: state.policy.residentSubsidy,
      programRu: 'Программа предпринимателя: баланс налогов и роста.',
      programUz: "Tadbirkor dasturi: soliq va o'sish muvozanati." // TODO: проверить носителем
    });
  }

  return candidates;
}

export function resolveElection(
  state: GameState,
  election: ElectionState
): {
  winner: ElectionCandidate;
  nextPolicy: HokimPolicy;
  completedElection: ElectionState;
  termReport: MayorTermReport | null;
} {
  const votesCount: Record<string, number> = {};
  for (const c of election.candidates) {
    votesCount[c.playerId] = 0;
  }

  for (const candId of Object.values(election.humanVotes)) {
    if (votesCount[candId] !== undefined) {
      votesCount[candId] += 1;
    }
  }

  let winner = election.candidates[0];
  let maxVotes = -1;
  for (const c of election.candidates) {
    if (votesCount[c.playerId] > maxVotes) {
      maxVotes = votesCount[c.playerId];
      winner = c;
    }
  }

  const nextPolicy = applyMayorPolicyConstraints(
    {
      ...state.policy,
      rulerName: winner.name,
      rulerPreset: winner.rulerPreset
    },
    {
      profitTaxRate: winner.proposedTaxRate,
      priceCeilingEnabled: winner.proposedCeilingEnabled,
      priceCeiling: winner.proposedCeiling,
      residentSubsidy: winner.proposedSubsidy
    },
    state.treasuryBalance,
    state.players.length
  );

  let termReport: MayorTermReport | null = null;
  const latestMacro = state.reports[state.reports.length - 1]?.macro;
  if (state.mayorBaselineMacro && latestMacro && state.currentMayorPlayerId) {
    const prevMayor = state.players.find((p) => p.id === state.currentMayorPlayerId);
    termReport = {
      termStartRound: state.mayorTermStartRound ?? 1,
      termEndRound: state.currentRound,
      mayorPlayerId: state.currentMayorPlayerId,
      mayorName: prevMayor?.name ?? state.policy.rulerName,
      conflictFirmId: prevMayor?.firmId ?? null,
      gdpBefore: state.mayorBaselineMacro.gdp,
      gdpAfter: latestMacro.gdp,
      cpiBefore: state.mayorBaselineMacro.priceIndex,
      cpiAfter: latestMacro.priceIndex,
      giniBefore: state.mayorBaselineMacro.giniWealth,
      giniAfter: latestMacro.giniWealth
    };
  }

  return {
    winner,
    nextPolicy,
    completedElection: {
      ...election,
      status: 'completed',
      winnerPlayerId: winner.playerId
    },
    termReport
  };
}