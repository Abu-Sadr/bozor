import type { CaseId } from '../data/cases';

export type Language = 'ru' | 'uz';
export type ThemeMode = 'light' | 'dark';

export type CityId = 'tashkent' | 'samarkand' | 'bukhara' | 'fergana';
export type IndustryId = 'bakery' | 'dried_fruits' | 'ceramics' | 'textiles' | 'guesthouses';

export type BotPersonality = 'discounter' | 'premium' | 'cautious';
export type BotDifficulty = 'easy' | 'normal' | 'smart';
export type RulerPreset = 'neoclassic' | 'keynesian';

export type TimerOption = 60 | 300 | 600 | 900 | 1200 | 1500;
export type ElectionInterval = 3 | 5;
export type TotalRoundsOption = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type FirmCountOption = 4 | 6 | 8 | 10;

export interface CityConfig {
  id: CityId;
  fixedCost: number;
  avc: number;
  walletBase: number;
  storageCostPerUnit: number;
  capacityDefault: number;
  alphaSegments: [number, number, number];
  thetaSegments: [number, number, number];
  seasonalAmplitude: number;
  seasonalPeriod: number;
}

export interface IndustryPreset {
  id: IndustryId;
  enabledInStage1: boolean;
  priceMultiplier: number;
  costMultiplier: number;
  budgetShare: number;
}

export interface HokimPolicy {
  rulerName: string;
  rulerPreset: RulerPreset;
  profitTaxRate: number; // 0..0.60
  priceCeilingEnabled: boolean;
  priceCeiling: number | null;
  residentSubsidy: number;
  murabahaMarkupPerUnit: number;
  mudarabaBankShare: number;
  salesTaxRate?: number; // Stage 3: 0..0.15
}

export interface FirmDecision {
  firmId: string;
  price: number;
  quantity: number;
  advertising: number;
  quality: number;
  declaredQuality?: number;
  // Stage 3: pre-turn forecast
  forecastUnits?: number;
  forecastProfit?: number;
}

export type MurabahaStatus = 'purchased_by_bank' | 'sold_to_player' | 'completed';

export interface MurabahaContract {
  id: string;
  firmId: string;
  roundCreated: number;
  units: number;
  supplierCost: number;
  bankMarkup: number;
  totalAmount: number;
  installmentsTotal: number;
  installmentsPaid: number;
  remainingAmount: number;
  deferredCount: number;
  ownershipStatus: MurabahaStatus;
}

export interface MudarabaBusinessContract {
  id: string;
  firmId: string;
  investorType: 'bank' | 'pool' | 'player';
  investorPlayerId?: string;
  roundCreated: number;
  investedCapital: number;
  remainingCapital: number;
  managerShare: number;
  investorShare: number;
  active: boolean;
  totalProfitPaidToInvestor: number;
}

export interface QardAlHasanContract {
  id: string;
  firmId: string;
  roundCreated: number;
  principal: number;
  installmentsTotal: number;
  installmentsPaid: number;
  remainingAmount: number;
  deferredCount: number;
  active: boolean;
}

// Stage 3 Islamic Finance Contracts
export interface IjaraContract {
  id: string;
  firmId: string;
  roundCreated: number;
  capacityBonus: number;
  rentPerRound: number;
  roundsRemaining: number;
  deferredCount: number;
  active: boolean;
}

export interface SalamContract {
  id: string;
  firmId: string;
  roundCreated: number;
  deliveryRound: number;
  units: number;
  prepaidAmount: number;
  delivered: boolean;
}

export interface RahnPledge {
  id: string;
  firmId: string;
  roundCreated: number;
  pledgedUnits: number;
  assessedValue: number;
  active: boolean;
}

export interface MusharakaShare {
  playerId: string;
  playerName: string;
  shareRatio: number;
  isManager: boolean;
}

export interface FirmState {
  id: string;
  ownerId: string;
  name: string;
  isBot: boolean;
  botPersonality?: BotPersonality;
  botDifficulty?: BotDifficulty;
  cash: number;
  inventory: number;
  capacity: number;
  /** Round fixed operating costs; absent in legacy saves, where city cost is used. */
  fixedCost?: number;
  adStock: number;
  quality: number;
  status: 'active' | 'bankrupt';
  mergedIntoFirmId?: string | null;
  musharakaShares?: MusharakaShare[];
  lastDecision: FirmDecision;
  lastRevenue: number;
  lastNetProfit: number;
  lastUnitsSold: number;
  lastUnmetDemand?: number;
  lastMarketShare: number;
  murabahaContracts: MurabahaContract[];
  mudarabaContracts: MudarabaBusinessContract[];
  qardContracts: QardAlHasanContract[];
  ijaraContracts?: IjaraContract[];
  salamContracts?: SalamContract[];
  rahnPledges?: RahnPledge[];
}

export interface PlayerPurchaseOrder {
  buyerPlayerId: string;
  targetFirmId: string;
  quantity: number;
}

export interface PendingSadaqaOrder {
  playerId: string;
  amount: number;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  firmId: string;
  personalCash: number;
  mudarabaFundBalance: number;
  sadaqaGiven: number;
  zakatPaidTotal?: number;
  trustScore: number;
  forecastAccuracySum: number;
  forecastCount: number;
  isBankrupt: boolean;
  exitedViaBuyout?: boolean;
  lastSubsidyReceived: number;
  lastDividendReceived: number;
}

export interface LedgerPosting {
  accountId: string;
  amount: number;
}

export interface LedgerTransaction {
  id: string;
  round: number;
  type:
    | 'resident_income'
    | 'subsidy'
    | 'player_purchase'
    | 'bot_demand'
    | 'raw_materials'
    | 'fixed_cost'
    | 'advertising'
    | 'storage'
    | 'profit_tax'
    | 'sales_tax'
    | 'murabaha_purchase'
    | 'murabaha_installment'
    | 'mudaraba_invest'
    | 'mudaraba_payout'
    | 'mudaraba_loss'
    | 'mudaraba_p2p'
    | 'qard_issue'
    | 'qard_repay'
    | 'ijara_rent'
    | 'salam_prepay'
    | 'zakat'
    | 'sadaqa'
    | 'owner_draw'
    | 'bankruptcy_liquidation'
    | 'mna_buyout'
    | 'musharaka_share'
    | 'muhtasib_refund';
  description: string;
  entries: LedgerPosting[];
}

export interface FirmRoundReport {
  firmId: string;
  firmName: string;
  effectivePrice: number;
  produced: number;
  availableStock: number;
  humanUnitsSold: number;
  botUnitsSold: number;
  spilloverUnitsSold: number;
  totalUnitsSold: number;
  unmetDemand: number;
  spoiledUnits: number;
  endingInventory: number;
  revenue: number;
  rawMaterialCost: number;
  fixedCost: number;
  advertisingCost: number;
  storageCost: number;
  ijaraRentPaid?: number;
  salesTaxPaid?: number;
  preTaxProfit: number;
  taxPaid: number;
  mudarabaInvestorSharePaid: number;
  netProfit: number;
  endingCash: number;
  marketShare: number;
  numericalElasticity: number;
  bestPriceEstimate: number;
  bestPriceExpectedProfit: number;
  forecastAccuracyPct?: number;
  wentBankrupt: boolean;
}

export interface MacroStats {
  round: number;
  gdp: number;
  priceIndex: number;
  inflationRate: number;
  giniWealth: number;
  hhi: number;
  treasuryBalance: number;
  unmetDemandShare: number;
  visibleShortageUnits: number;
}

export type DealOfferKind = 'musharaka' | 'buyout' | 'mudaraba_p2p';
export type DealOfferStatus = 'pending' | 'accepted' | 'rejected' | 'expired';

export type BankActionPayload =
  | { kind: 'murabaha'; units: number; installments: number }
  | { kind: 'mudaraba_biz'; amount: number }
  | { kind: 'mudaraba_invest'; amount: number }
  | { kind: 'mudaraba_withdraw'; amount: number }
  | { kind: 'qard'; amount: number }
  | { kind: 'ijara' }
  | { kind: 'salam'; units: number }
  | { kind: 'rahn'; units: number };

export interface DealOffer {
  id: string;
  roomCode: string;
  kind: DealOfferKind;
  fromPlayerId: string;
  fromFirmId: string;
  toPlayerId: string;
  toFirmId: string;
  roundCreated: number;
  expiresRound: number;
  status: DealOfferStatus;
  comment: string;
  buyoutPrice?: number;
  musharakaSenderShare?: number;
  managerIsSender?: boolean;
  mudarabaAmount?: number;
  mudarabaInvestorShare?: number;
  hhiForecast?: number;
  mergedShareForecast?: number;
  responseNote?: string;
}

export interface DirectMessage {
  id: string;
  roomCode: string;
  round: number;
  fromPlayerId: string;
  toPlayerId: string;
  text: string;
  createdAt: number;
}

export type FirmDealProposalKind =
  | 'merger'
  | 'acquisition'
  | 'mudaraba_partner'
  | 'custom_agreement';
export type FirmDealProposalStatus = 'pending' | 'accepted' | 'rejected';

export interface FirmDealProposal {
  id: string;
  round: number;
  fromFirmId: string;
  toFirmId: string;
  kind: FirmDealProposalKind;
  termsSummary: string;
  amount?: number;
  status: FirmDealProposalStatus;
}

export type MuhtasibViolationType = 'ihtikar' | 'collusion' | 'ghash' | 'boycott';

export interface MuhtasibSanction {
  id: string;
  round: number;
  targetFirmId: string;
  targetFirmName: string;
  violation: MuhtasibViolationType;
  refundAmount: number;
  trustPenalty: number;
  noteRu: string;
  noteUz: string;
}

export interface MarketEvent {
  id: string;
  round: number;
  kind: 'raw_cost_surge' | 'demand_boom' | 'demand_slump' | 'normal_market';
  costMultiplier: number;
  demandMultiplier: number;
  titleRu: string;
  titleUz: string;
}

export interface ElectionCandidate {
  playerId: string;
  name: string;
  isBot: boolean;
  rulerPreset: RulerPreset;
  proposedTaxRate: number;
  proposedCeilingEnabled: boolean;
  proposedCeiling: number | null;
  proposedSubsidy: number;
  programRu: string;
  programUz: string;
}

export interface MayorTermReport {
  termStartRound: number;
  termEndRound: number;
  mayorPlayerId: string;
  mayorName: string;
  conflictFirmId: string | null;
  gdpBefore: number;
  gdpAfter: number;
  cpiBefore: number;
  cpiAfter: number;
  giniBefore: number;
  giniAfter: number;
}

export interface ElectionState {
  round: number;
  status: 'voting' | 'completed';
  candidates: ElectionCandidate[];
  humanVotes: Record<string, string>;
  winnerPlayerId: string | null;
}

export interface RoundReport {
  round: number;
  policyUsed: HokimPolicy;
  firmReports: FirmRoundReport[];
  macro: MacroStats;
  ledger: LedgerTransaction[];
  event?: MarketEvent;
  sanctions?: MuhtasibSanction[];
}

export type GamePhase = 'lobby' | 'business' | 'consumer' | 'report' | 'finished';

export interface RoomSettings {
  roomCode: string;
  roomName?: string;
  isPublic?: boolean;
  cityId: CityId;
  industryId: IndustryId;
  caseId?: CaseId;
  firmCount: FirmCountOption;
  rulerPreset: RulerPreset;
  timerSeconds: TimerOption;
  electionInterval: ElectionInterval;
  learningMode: boolean;
  totalRounds: TotalRoundsOption;
  botDifficulty: BotDifficulty;
  seed: number;
  electionsEnabled?: boolean;
}

export interface GameEventLog {
  schemaVersion: 1;
  roomId: string;
  round: number;
  type: string;
  timestamp: number;
  payload: unknown;
}

export interface GameState {
  schemaVersion: 1;
  settings: RoomSettings;
  phase: GamePhase;
  currentRound: number;
  phaseDeadlineMs: number | null;
  isPaused?: boolean; // Stage 3 teacher pause
  pendingTeacherEvent?: MarketEvent | null; // Stage 3 teacher shock injection
  policy: HokimPolicy;
  pendingPolicyNextRound?: HokimPolicy | null;
  currentMayorPlayerId?: string | null;
  mayorTermStartRound?: number;
  mayorBaselineMacro?: MacroStats | null;
  mayorHistory?: MayorTermReport[];
  electionState?: ElectionState | null;
  treasuryBalance: number;
  mudarabaPoolBalance: number;
  sadaqaPoolBalance: number;
  prevPriceIndex: number;
  firms: FirmState[];
  players: PlayerState[];
  pendingDecisions: Record<string, FirmDecision>;
  botDecisionUpdatedAt?: Record<string, number>;
  botDecisionUpdatedRound?: number;
  pendingPurchases: PlayerPurchaseOrder[];
  pendingSadaqa?: PendingSadaqaOrder[];
  pendingBankLedger?: LedgerTransaction[];
  dealOffers?: DealOffer[];
  directMessages?: DirectMessage[];
  dealProposals?: FirmDealProposal[];
  muhtasibReports?: Array<{ reporterPlayerId: string; targetFirmId: string; round: number; reason: string }>;
  activeEvents?: MarketEvent[];
  readyPlayerIds: string[];
  nextRoundReadyPlayerIds?: string[];
  restartReadyPlayerIds?: string[];
  reports: RoundReport[];
  eventLog: GameEventLog[];
}

export interface LeaderboardEntry {
  playerId: string;
  name: string;
  isBot: boolean;
  capitalScore: number;
  marketShareScore: number;
  socialScore: number;
  forecastScore: number;
  totalScore: number;
  endingCapital: number;
  isBankrupt: boolean;
}
