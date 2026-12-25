import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  IconBook,
  IconChartBar,
  IconCoins,
  IconDomeBuilding,
  IconShieldCheck,
  IconStorefront
} from '../../components/Icons';
import { getEffectiveCityIndustry } from '../../data/industries';
import { buildFirmAccountingStatements } from '../../engine/accounting';
import { decideBotFirmMove } from '../../engine/bots';
import { computeMarketDemand, getEffectivePrice } from '../../engine/demand';
import { formatUzs, formatUzsCompact } from '../../engine/format';
import { computeLeaderboard } from '../../engine/round';
import { isRoundTimerExpired } from '../../engine/timer';
import type { FirmDecision } from '../../engine/types';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { playSfx } from '../../utils/sfx';
import { CityMapPanel, type CityFirmOfferInfo } from './CityMapPanel';
import { FirmDrawerModal, type DrawerTab } from './FirmDrawerModal';
import { LiveMarketChart, type LiveMarketTick } from './LiveMarketChart';

function formatUnits(value: number, lang: 'ru' | 'uz'): string {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return new Intl.NumberFormat(lang === 'uz' ? 'uz-UZ' : 'ru-RU')
    .format(safeValue)
    .replace(/[ \u00a0\u202f]/g, '\u00a0');
}

export const GameRoomPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const gameState = useAppStore((s) => s.gameState);
  const localPlayerId = useAppStore((s) => s.localPlayerId);
  const sfxEnabled = useAppStore((s) => s.sfxEnabled);
  const appliedToTurnDecision = useAppStore((s) => s.appliedToTurnDecision);
  const clearAppliedDecision = useAppStore((s) => s.clearAppliedDecision);
  const setSandboxDraft = useAppStore((s) => s.setSandboxDraft);
  const setRoute = useAppStore((s) => s.setRoute);

  const submitBusinessDecision = useAppStore((s) => s.submitBusinessDecision);
  const updateLiveDecision = useAppStore((s) => s.updateLiveDecision);
  const updateBotLiveDecisions = useAppStore((s) => s.updateBotLiveDecisions);
  const donateSadaqa = useAppStore((s) => s.donateSadaqa);
  const finishConsumerAndResolveRound = useAppStore((s) => s.finishConsumerAndResolveRound);
  const advanceToNextRound = useAppStore((s) => s.advanceToNextRound);
  const restartGame = useAppStore((s) => s.restartGame);
  const leaveRoom = useAppStore((s) => s.leaveRoom);
  const respondToDealOffer = useAppStore((s) => s.respondToDealOffer);

  const me = gameState?.players.find((p) => p.id === localPlayerId);
  const myFirm = gameState?.firms.find(
    (f) => f.id === me?.firmId || f.musharakaShares?.some((s) => s.playerId === me?.id)
  );
  const activeHumanPlayers = gameState?.players.filter((player) => !player.isBot) ?? [];
  const nextRoundReadyIds = gameState?.nextRoundReadyPlayerIds ?? [];
  const restartReadyIds = gameState?.restartReadyPlayerIds ?? [];
  const currentEvent = gameState?.activeEvents?.find((e) => e.round === gameState.currentRound);
  const isRoundActive = gameState?.phase === 'business' || gameState?.phase === 'consumer';

  const city = useMemo(
    () =>
      gameState
        ? getEffectiveCityIndustry(
            gameState.settings.cityId,
            gameState.settings.industryId ?? 'bakery',
            currentEvent?.costMultiplier ?? 1.0
          )
        : getEffectiveCityIndustry('tashkent', 'bakery'),
    [gameState?.settings.cityId, gameState?.settings.industryId, currentEvent?.costMultiplier]
  );

  const [price, setPrice] = useState(city.priceRef);
  const [quantity, setQuantity] = useState(3_000);
  const [advertising, setAdvertising] = useState(300_000);
  const [quality, setQuality] = useState(1.0);
  const [declaredQuality, setDeclaredQuality] = useState(1.0);
  const [confirmedDecision, setConfirmedDecision] = useState<FirmDecision | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [selectedFirmId, setSelectedFirmId] = useState<string | null>(null);
  const [selectedFirmTab, setSelectedFirmTab] = useState<DrawerTab>('buy');
  const [mobileMarketPanel, setMobileMarketPanel] = useState<'map' | 'chart' | 'controls'>('map');
  const [isDesktopLayout, setIsDesktopLayout] = useState(false);
  const [marketTicks, setMarketTicks] = useState<LiveMarketTick[]>([]);
  const [quizAnswer, setQuizAnswer] = useState<string | null>(null);

  const syncedTurnKeyRef = useRef<string>('');
  const lastAppliedNonceRef = useRef<number>(0);
  const timeoutHandledRef = useRef<string>('');
  const marketSnapshotRef = useRef<Omit<LiveMarketTick, 'timestamp'> | null>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const updateLayout = () => setIsDesktopLayout(mediaQuery.matches);
    updateLayout();
    mediaQuery.addEventListener('change', updateLayout);
    return () => mediaQuery.removeEventListener('change', updateLayout);
  }, []);

  useEffect(() => {
    if (!me?.isHost || !isRoundActive || gameState?.isPaused) return;
    updateBotLiveDecisions();
    const timerId = window.setInterval(updateBotLiveDecisions, 5_000);
    return () => window.clearInterval(timerId);
  }, [
    me?.isHost,
    isRoundActive,
    gameState?.isPaused,
    gameState?.currentRound,
    gameState?.phase,
    updateBotLiveDecisions
  ]);

  // 1) Sync initial sliders once per (round, firmId)
  useEffect(() => {
    if (!myFirm || !gameState || !me) return;
    const turnKey = `${gameState.currentRound}-${myFirm.id}`;
    if (syncedTurnKeyRef.current !== turnKey) {
      syncedTurnKeyRef.current = turnKey;
      const decision = gameState.pendingDecisions[myFirm.id] ?? myFirm.lastDecision;
      setPrice(getEffectivePrice(decision.price, gameState.policy));
      setQuantity(decision.quantity);
      setAdvertising(decision.advertising);
      setQuality(decision.quality || 1.0);
      setDeclaredQuality(decision.declaredQuality ?? decision.quality ?? 1.0);
      setConfirmedDecision(gameState.readyPlayerIds.includes(me.id) ? { ...decision } : null);
      setQuizAnswer(null);
    }
  }, [gameState?.currentRound, myFirm?.id, me?.id]);

  // 2) Apply Sandbox draft every time user clicks "Apply to turn"
  useEffect(() => {
    if (!appliedToTurnDecision || !myFirm || !gameState) return;
    if (lastAppliedNonceRef.current === appliedToTurnDecision.appliedNonce) return;
    lastAppliedNonceRef.current = appliedToTurnDecision.appliedNonce;

    const currentDecision = gameState.pendingDecisions[myFirm.id] ?? myFirm.lastDecision;
    const nextPrice = getEffectivePrice(
      appliedToTurnDecision.price ?? currentDecision.price,
      gameState.policy
    );
    const nextQuantity = appliedToTurnDecision.quantity ?? currentDecision.quantity;
    const nextAdvertising = appliedToTurnDecision.advertising ?? currentDecision.advertising;
    const nextQuality = currentDecision.quality || 1.0;
    const nextDeclaredQuality = currentDecision.declaredQuality ?? nextQuality;

    syncedTurnKeyRef.current = `${gameState.currentRound}-${myFirm.id}`;
    setPrice(nextPrice);
    setQuantity(nextQuantity);
    setAdvertising(nextAdvertising);
    setQuality(nextQuality);
    setDeclaredQuality(nextDeclaredQuality);

    updateLiveDecision({
      ...currentDecision,
      price: nextPrice,
      quantity: nextQuantity,
      advertising: nextAdvertising,
      quality: nextQuality,
      declaredQuality: nextDeclaredQuality
    });
    clearAppliedDecision();
  }, [appliedToTurnDecision, myFirm, gameState, updateLiveDecision, clearAppliedDecision]);

  useEffect(() => {
    if (!myFirm || !gameState || gameState.phase !== 'consumer' || confirmedDecision) return;
    const currentDecision = gameState.pendingDecisions[myFirm.id] ?? myFirm.lastDecision;
    setConfirmedDecision({ ...currentDecision });
  }, [gameState?.phase, myFirm?.id, confirmedDecision]);

  useEffect(() => {
    if (!gameState?.phaseDeadlineMs || gameState.isPaused) {
      setSecondsLeft(null);
      return;
    }
    const phaseKey = `${gameState.currentRound}-${gameState.phase}`;
    const tick = () => {
      const diff = Math.max(0, Math.ceil((gameState.phaseDeadlineMs! - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff === 0 && me?.isHost && timeoutHandledRef.current !== phaseKey) {
        timeoutHandledRef.current = phaseKey;
        if (gameState.phase === 'business' && myFirm) {
          const currentDecision = gameState.pendingDecisions[myFirm.id] ?? myFirm.lastDecision;
          void submitBusinessDecision(
            {
              firmId: myFirm.id,
              price: currentDecision.price,
              quantity: currentDecision.quantity,
              advertising: currentDecision.advertising,
              quality: currentDecision.quality || 1.0,
              declaredQuality: currentDecision.declaredQuality ?? 1.0
            },
            true
          );
        } else if (gameState.phase === 'consumer') {
          finishConsumerAndResolveRound();
        }
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [
    gameState?.phaseDeadlineMs,
    gameState?.isPaused,
    gameState?.currentRound,
    gameState?.phase,
    me?.isHost,
    myFirm,
    submitBusinessDecision,
    finishConsumerAndResolveRound
  ]);

  const latestReport = gameState?.reports[gameState.reports.length - 1];

  const consumerSnapshot = useMemo(() => {
    if (!gameState || !me) {
      return {
        availableWallet: 0,
        realWallet: 0,
        firmOffers: [] as CityFirmOfferInfo[]
      };
    }
    const projectedIncome = city.walletBase;
    const projectedSubsidy =
      gameState.treasuryBalance >= gameState.policy.residentSubsidy
        ? gameState.policy.residentSubsidy
        : 0;

    const firmOffers: CityFirmOfferInfo[] = gameState.firms.map((f) => {
      const owner = gameState.players.find((p) => p.id === f.ownerId);
      const isOwn =
        f.id === me.firmId || Boolean(f.musharakaShares?.some((s) => s.playerId === me.id));
      const latestFirmRep = latestReport?.firmReports.find((r) => r.firmId === f.id);

      if (f.status !== 'active') {
        return {
          firm: f,
          owner,
          effectivePrice: f.lastDecision.price || city.priceRef,
          stock: 0,
          isOwn,
          spoiledUnits: latestFirmRep?.spoiledUnits ?? 0,
          unmetDemand: latestFirmRep?.unmetDemand ?? 0
        };
      }

      const decision =
        gameState.pendingDecisions[f.id] ??
        (f.isBot
          ? decideBotFirmMove(
              f,
              gameState.firms,
              city,
              gameState.currentRound,
              gameState.settings.seed,
              gameState.settings.botDifficulty
            )
          : f.lastDecision);

      const effPrice = Math.max(1, getEffectivePrice(decision.price, gameState.policy));
      const unitAvc = Math.max(1, Math.round(city.avc * (decision.quality || 1.0)));
      const maxAff = Math.max(
        0,
        Math.floor(Math.max(0, f.cash - (f.fixedCost ?? city.fixedCost) - decision.advertising) / unitAvc)
      );
      const ijaraBonus = (f.ijaraContracts ?? [])
        .filter((ij) => ij.active && ij.roundsRemaining > 0)
        .reduce((s, ij) => s + ij.capacityBonus, 0);
      const produced = Math.min(
        f.capacity + ijaraBonus,
        maxAff,
        Math.max(0, Math.round(decision.quantity))
      );
      const alreadyBought = gameState.pendingPurchases
        .filter((o) => o.targetFirmId === f.id)
        .reduce((s, o) => s + o.quantity, 0);
      const stock = Math.max(0, f.inventory + produced - alreadyBought);

      return {
        firm: f,
        owner,
        effectivePrice: effPrice,
        stock,
        isOwn,
        spoiledUnits: latestFirmRep?.spoiledUnits ?? 0,
        unmetDemand: latestFirmRep?.unmetDemand ?? 0
      };
    });

    const myPendingSpend = gameState.pendingPurchases
      .filter((o) => o.buyerPlayerId === me.id)
      .reduce((sum, o) => {
        const offer = firmOffers.find((fo) => fo.firm.id === o.targetFirmId);
        return sum + (offer ? offer.effectivePrice * o.quantity : 0);
      }, 0);

    const myPendingSadaqa = (gameState.pendingSadaqa ?? [])
      .filter((s) => s.playerId === me.id)
      .reduce((sum, s) => sum + s.amount, 0);

    const availableWallet = Math.max(
      0,
      me.personalCash + projectedIncome + projectedSubsidy - myPendingSpend - myPendingSadaqa
    );
    const realWallet = Math.round(availableWallet / Math.max(0.1, gameState.prevPriceIndex));

    return { availableWallet, realWallet, firmOffers };
  }, [gameState, me, city, latestReport]);

  const liveProjection = useMemo(() => {
    if (!gameState || !myFirm) return null;

    const demandInputs = gameState.firms
      .filter((firm) => firm.status === 'active')
      .map((firm) => {
        const decision =
          gameState.pendingDecisions[firm.id] ??
          (firm.id === myFirm.id && gameState.phase === 'business'
            ? {
                ...firm.lastDecision,
                price: getEffectivePrice(price, gameState.policy),
                quantity,
                advertising,
                quality
              }
            : firm.isBot
              ? decideBotFirmMove(
                  firm,
                  gameState.firms,
                  city,
                  gameState.currentRound,
                  gameState.settings.seed,
                  gameState.settings.botDifficulty
                )
              : firm.lastDecision);
        const ijaraCap = (firm.ijaraContracts ?? [])
          .filter((ij) => ij.active && ij.roundsRemaining > 0)
          .reduce((sum, ij) => sum + ij.capacityBonus, 0);
        return {
          firm,
          decision,
          effectiveCap: firm.capacity + ijaraCap,
          demandInput: {
            firmId: firm.id,
            price: decision.price,
            effectivePrice: getEffectivePrice(decision.price, gameState.policy),
            advertising: decision.advertising,
            adStockPrev: firm.adStock,
            quality: decision.declaredQuality ?? decision.quality,
            availableStock:
              firm.inventory +
              Math.min(Math.max(0, decision.quantity), firm.capacity + ijaraCap),
            fixedCost: firm.fixedCost ?? city.fixedCost,
            avc: Math.round(city.avc * (decision.quality || 1.0))
          }
        };
      });

    const demandByFirm = computeMarketDemand(
      city,
      demandInputs.map((entry) => entry.demandInput),
      gameState.policy,
      gameState.currentRound,
      gameState.settings.firmCount,
      {
        priceRef: city.priceRef,
        budgetShare: city.budgetShare,
        demandMultiplier: currentEvent?.demandMultiplier ?? 1
      }
    );
    const ownInput = demandInputs.find((entry) => entry.firm.id === myFirm.id);
    if (!ownInput) return null;
    const averagePrice =
      demandInputs.length > 0
        ? demandInputs.reduce((sum, entry) => sum + entry.demandInput.effectivePrice, 0) /
          demandInputs.length
        : ownInput.demandInput.effectivePrice;

    const produced = Math.min(Math.max(0, ownInput.decision.quantity), ownInput.effectiveCap);
    const stockAvailable = myFirm.inventory + produced;
    const pendingPurchases = gameState.pendingPurchases
      .filter((order) => order.targetFirmId === myFirm.id)
      .reduce((sum, order) => sum + order.quantity, 0);
    const expectedSales = Math.min(
      stockAvailable,
      Math.max(demandByFirm[myFirm.id] ?? 0, pendingPurchases)
    );
    const effectivePrice = ownInput.demandInput.effectivePrice;
    const revenue = expectedSales * effectivePrice;
    const unitAvc = Math.round(city.avc * (ownInput.decision.quality || 1.0));
    const rawCost = produced * unitAvc;
    const advertisingCost = Math.max(0, ownInput.decision.advertising);
    const unsoldEstimate = Math.max(0, stockAvailable - expectedSales);
    const storageCost = unsoldEstimate * city.storageCostPerUnit;
    const ijaraRent = (myFirm.ijaraContracts ?? [])
      .filter((ij) => ij.active && ij.roundsRemaining > 0)
      .reduce((sum, contract) => sum + contract.rentPerRound, 0);
    const ijaraPaid = Math.min(myFirm.cash, ijaraRent);
    const salesTax = Math.floor(revenue * (gameState.policy.salesTaxRate ?? 0));
    const fixedCost = myFirm.fixedCost ?? city.fixedCost;
    const preTaxProfit =
      revenue - rawCost - fixedCost - advertisingCost - storageCost - ijaraPaid - salesTax;
    const profitTax =
      preTaxProfit > 0 ? Math.floor(preTaxProfit * gameState.policy.profitTaxRate) : 0;

    return {
      expectedDemand: demandByFirm[myFirm.id] ?? 0,
      expectedSales,
      revenue,
      netProfit: preTaxProfit - profitTax,
      averagePrice,
      ownPrice: effectivePrice,
      shortage: (demandByFirm[myFirm.id] ?? 0) > stockAvailable
    };
  }, [gameState, myFirm, city, currentEvent, price, quantity, advertising, quality]);

  const marketSnapshot = useMemo(() => {
    if (!liveProjection) return null;
    return {
      demand: liveProjection.expectedDemand,
      averagePrice: liveProjection.averagePrice,
      ownPrice: liveProjection.ownPrice,
      shortage: liveProjection.shortage
    };
  }, [liveProjection]);

  useEffect(() => {
    marketSnapshotRef.current = marketSnapshot;
  }, [marketSnapshot]);

  const pushMarketTick = useCallback((snapshot: Omit<LiveMarketTick, 'timestamp'>) => {
    const timestamp = Date.now();
    setMarketTicks((ticks) => {
      const latest = ticks[ticks.length - 1];
      if (latest && timestamp - latest.timestamp < 250) {
        return [...ticks.slice(0, -1), { ...snapshot, timestamp }];
      }
      return [...ticks, { ...snapshot, timestamp }].slice(-200);
    });
  }, []);

  useEffect(() => {
    setMarketTicks([]);
    if (!gameState || (gameState.phase !== 'business' && gameState.phase !== 'consumer')) return;
    const snapshot = marketSnapshotRef.current;
    if (snapshot) pushMarketTick(snapshot);
  }, [gameState?.currentRound, isRoundActive, pushMarketTick]);

  useEffect(() => {
    if (!isRoundActive || gameState?.isPaused) return;
    const timerId = window.setInterval(() => {
      const snapshot = marketSnapshotRef.current;
      if (snapshot) pushMarketTick(snapshot);
    }, 1500);
    return () => window.clearInterval(timerId);
  }, [gameState?.currentRound, gameState?.isPaused, isRoundActive, pushMarketTick]);

  useEffect(() => {
    if (
      !gameState ||
      (gameState.phase !== 'business' && gameState.phase !== 'consumer') ||
      gameState.isPaused
    ) {
      return;
    }
    if (marketSnapshot) pushMarketTick(marketSnapshot);
  }, [marketSnapshot, isRoundActive, gameState?.currentRound, pushMarketTick]);

  if (!gameState || !me || !myFirm) {
    return (
      <div className="bg-surface border border-border rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm text-textSecondary">{t.game_no_room}</p>
        <button
          type="button"
          onClick={() => setRoute('lobby')}
          className="touch-target px-5 py-2.5 rounded-xl bg-accent text-accentText text-sm font-semibold"
        >
          {t.game_go_lobby}
        </button>
      </div>
    );
  }

  const ijaraBonus = (myFirm.ijaraContracts ?? [])
    .filter((ij) => ij.active && ij.roundsRemaining > 0)
    .reduce((s, ij) => s + ij.capacityBonus, 0);
  const effectiveCapacity = myFirm.capacity + ijaraBonus;
  const safeQuality = Number.isFinite(quality) ? Math.max(0.8, Math.min(1.4, quality)) : 1;
  const unitAvcWithQuality = Math.max(1, Math.round(city.avc * safeQuality));
  const fixedCost = Number.isFinite(myFirm.fixedCost)
    ? Math.max(0, myFirm.fixedCost!)
    : Math.max(0, city.fixedCost);
  const safeAdvertising = Number.isFinite(advertising) ? Math.max(0, advertising) : 0;
  const maxAffordableQty = Math.max(
    0,
    Math.floor(Math.max(0, myFirm.cash - fixedCost - safeAdvertising) / unitAvcWithQuality)
  );
  const plannedQuantity = Math.min(effectiveCapacity, quantity, maxAffordableQty);
  const plannedRawCost = plannedQuantity * unitAvcWithQuality;
  const plannedTotalCost = plannedRawCost + fixedCost + safeAdvertising;
  const plannedCashAfter = Math.max(0, myFirm.cash - plannedTotalCost);
  const breakEvenUnits = price > unitAvcWithQuality
    ? Math.ceil((fixedCost + safeAdvertising) / (price - unitAvcWithQuality))
    : null;
  const alreadySubmittedBiz = gameState.readyPlayerIds.includes(me.id);
  const draftDecision: FirmDecision = {
    firmId: myFirm.id,
    price: getEffectivePrice(price, gameState.policy),
    quantity: Math.min(quantity, maxAffordableQty),
    advertising,
    quality,
    declaredQuality
  };
  const hasUnconfirmedChanges = Boolean(
    confirmedDecision &&
      (confirmedDecision.price !== draftDecision.price ||
        confirmedDecision.quantity !== draftDecision.quantity ||
        confirmedDecision.advertising !== draftDecision.advertising ||
        confirmedDecision.quality !== draftDecision.quality ||
        confirmedDecision.declaredQuality !== draftDecision.declaredQuality)
  );
  const priceFloor = Math.round(city.avc * 0.8);
  const priceCeiling =
    gameState.policy.priceCeilingEnabled && gameState.policy.priceCeiling
      ? Math.round(gameState.policy.priceCeiling)
      : null;
  const priceMax = Math.max(
    1,
    Math.min(city.priceRef * 3, priceCeiling ?? Number.MAX_SAFE_INTEGER)
  );
  const priceMin = Math.min(priceFloor, priceMax);
  const isDecisionWindowOpen =
    isRoundActive && !gameState.isPaused && !isRoundTimerExpired(gameState.phaseDeadlineMs);
  const myRoundReport = latestReport?.firmReports.find((r) => r.firmId === myFirm.id);
  const ownProjectedStock =
    consumerSnapshot.firmOffers.find((offer) => offer.firm.id === myFirm.id)?.stock ?? myFirm.inventory;
  const myStatements =
    myRoundReport ? buildFirmAccountingStatements(myFirm, myRoundReport, city.avc) : null;

  const leaderboard =
    gameState.phase === 'finished'
      ? computeLeaderboard(gameState.players, gameState.firms)
      : [];

  const relevantOffers = (gameState.dealOffers ?? []).filter(
    (o) => o.toPlayerId === me.id || o.fromPlayerId === me.id
  );
  const selectedOfferInfo = consumerSnapshot.firmOffers.find((o) => o.firm.id === selectedFirmId);
  const openFirmDrawer = (firmId: string, initialTab: DrawerTab = 'buy') => {
    setSelectedFirmTab(initialTab);
    setSelectedFirmId(firmId);
  };
  const publishLiveDecision = (changes: Partial<FirmDecision>) => {
    const currentDecision = gameState.pendingDecisions[myFirm.id] ?? myFirm.lastDecision;
    updateLiveDecision({
      ...currentDecision,
      price,
      quantity: Math.min(quantity, maxAffordableQty),
      advertising,
      quality,
      declaredQuality,
      ...changes
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-border rounded-2xl p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IconStorefront className="w-5 h-5 text-accent" />
            <span className="font-bold text-base">
              {t[`city_${gameState.settings.cityId}`]} · {t[`industry_${gameState.settings.industryId}`]} · {t.common_round} {gameState.currentRound} {t.common_of} {gameState.settings.totalRounds}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {gameState.isPaused && (
              <span className="px-2.5 py-1 rounded-lg bg-surfaceAlt border border-warning text-warning text-xs font-bold">
                {t.teach_paused_badge}
              </span>
            )}
            {secondsLeft !== null && !gameState.isPaused && (
              <span className="px-2.5 py-1 rounded-lg bg-surfaceAlt border border-border text-xs font-mono font-bold">
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-accent text-accentText text-xs font-semibold">
              {gameState.phase === 'business'
                ? t.game_phase_business
                : gameState.phase === 'consumer'
                  ? t.game_phase_consumer
                  : gameState.phase === 'report'
                    ? t.game_phase_report
                    : t.game_phase_finished}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            void leaveRoom();
          }}
          className="touch-target w-full rounded-xl border border-border bg-surfaceAlt px-4 py-2 text-sm font-semibold text-textSecondary"
        >
          {t.game_btn_leave_room}
        </button>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-textSecondary border-t border-border pt-2">
          <span>{t.game_policy_bar}: <strong>{t[`ruler_${gameState.policy.rulerPreset}`]}</strong></span>
          <span>{t.game_tax_short}: <strong>{Math.round(gameState.policy.profitTaxRate * 100)}%</strong></span>
          {(gameState.policy.salesTaxRate ?? 0) > 0 && (
            <span>{t.game_sales_tax_short}: <strong>{Math.round((gameState.policy.salesTaxRate ?? 0) * 100)}%</strong></span>
          )}
          <span>
            {t.game_ceiling_short}:{' '}
            <strong>
              {gameState.policy.priceCeilingEnabled && gameState.policy.priceCeiling
                ? formatUzs(gameState.policy.priceCeiling, lang)
                : t.game_ceiling_none}
            </strong>
          </span>
          <span>{t.game_subsidy_short}: <strong>{formatUzs(gameState.policy.residentSubsidy, lang)}</strong></span>
          <span>{t.game_trust_score}: <strong>{me.trustScore}</strong></span>
        </div>

        {currentEvent && (
          <div className="p-2.5 rounded-xl bg-surfaceAlt border border-accent/40 text-xs font-medium">
            {t.game_event_banner}: {lang === 'uz' ? currentEvent.titleUz : currentEvent.titleRu}
          </div>
        )}
      </div>

      {me.isBankrupt && (
        <div className="p-4 rounded-2xl border border-warning bg-surfaceAlt text-xs sm:text-sm font-medium">
          {t.game_bankrupt_banner}
        </div>
      )}

      {liveProjection && (gameState.phase === 'business' || gameState.phase === 'consumer') && (
        <section className="rounded-2xl border border-accent/30 bg-surface p-4" aria-live="polite">
          <h2 className="mb-3 text-sm font-bold text-accent">{t.game_live_metrics}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-surfaceAlt p-3">
              <div className="text-[11px] text-textSecondary">{t.game_live_estimated_demand}</div>
              <strong className="text-sm">{formatUnits(liveProjection.expectedDemand, lang)} {t.common_units}</strong>
            </div>
            <div className="rounded-xl border border-border bg-surfaceAlt p-3">
              <div className="text-[11px] text-textSecondary">{t.game_live_estimated_sales}</div>
              <strong className="text-sm">{formatUnits(liveProjection.expectedSales, lang)} {t.common_units}</strong>
            </div>
            <div className="rounded-xl border border-border bg-surfaceAlt p-3">
              <div className="text-[11px] text-textSecondary">{t.game_live_estimated_revenue}</div>
              <strong className="text-sm">{formatUzsCompact(liveProjection.revenue, lang)}</strong>
            </div>
            <div className="rounded-xl border border-border bg-surfaceAlt p-3">
              <div className="text-[11px] text-textSecondary">{t.game_live_estimated_profit}</div>
              <strong className={`text-sm ${liveProjection.netProfit >= 0 ? 'text-success' : 'text-danger'}`}>
                {formatUzsCompact(liveProjection.netProfit, lang)}
              </strong>
            </div>
          </div>
        </section>
      )}

      {relevantOffers.length > 0 && (
        <div className="bg-surface border border-border rounded-2xl p-4 space-y-2.5">
          <div className="font-bold text-sm">{t.game_pending_offers}</div>
          <div className="space-y-2">
            {relevantOffers.map((off) => {
              const incoming = off.toPlayerId === me.id && off.status === 'pending';
              const fromFirm = gameState.firms.find((f) => f.id === off.fromFirmId);
              const toFirm = gameState.firms.find((f) => f.id === off.toFirmId);
              return (
                <div key={off.id} className="p-3 rounded-xl bg-surfaceAlt border border-border text-xs space-y-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-bold">{off.kind.toUpperCase()}: {fromFirm?.name} → {toFirm?.name}</span>
                    <span className="uppercase font-semibold text-accent">{off.status}</span>
                  </div>
                  {off.buyoutPrice && <div>{t.drawer_buyout_price}: {formatUzs(off.buyoutPrice, lang)}</div>}
                  {off.musharakaSenderShare && (
                    <div>{t.drawer_mush_share}: {Math.round(off.musharakaSenderShare * 100)}% / {Math.round((1 - off.musharakaSenderShare) * 100)}%</div>
                  )}
                  {off.mudarabaAmount && <div>{t.drawer_mud_amount}: {formatUzs(off.mudarabaAmount, lang)}</div>}
                  {off.comment && <div className="text-textSecondary">{off.comment}</div>}
                  {off.responseNote && <div className="text-textSecondary">{(() => {
                    const responseNote = off.responseNote ?? '';
                    const match = responseNote.match(/Accepted: proposed share \((\d+)%\) matches capital contribution \((\d+)%\)\./);
                    return match
                      ? t.mna_accepted_share.replace('{proposed}', match[1]).replace('{fair}', match[2])
                      : responseNote;
                  })()}</div>}
                  {incoming && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button type="button" onClick={() => { playSfx('confirm', sfxEnabled); respondToDealOffer(off.id, true); }} className="touch-target px-3 rounded-lg bg-accent text-accentText font-semibold">{t.game_offer_accept}</button>
                      <button type="button" onClick={() => { playSfx('click', sfxEnabled); respondToDealOffer(off.id, false); }} className="touch-target px-3 rounded-lg border border-border bg-surface font-semibold">{t.game_offer_reject}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LIVE ROUND */}
      {isRoundActive && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <nav className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surfaceAlt p-1 lg:hidden" aria-label={t.game_market_tabs}>
            {([
              ['map', t.game_tab_map],
              ['chart', t.game_tab_chart],
              ['controls', t.game_tab_controls]
            ] as const).map(([panel, label]) => (
              <button
                key={panel}
                type="button"
                aria-pressed={mobileMarketPanel === panel}
                onClick={() => setMobileMarketPanel(panel)}
                className={`touch-target min-w-0 rounded-lg px-2 text-xs font-semibold ${mobileMarketPanel === panel ? 'bg-accent text-accentText' : 'text-textSecondary'}`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className={`lg:col-span-4 space-y-3 ${mobileMarketPanel === 'controls' ? 'block' : 'hidden'} lg:block`}>
            <div className="bg-surface border border-border rounded-2xl p-4 space-y-2">
              <div className="font-bold text-sm text-accent">{myFirm.name}</div>
              <div className="flex justify-between text-xs"><span className="text-textSecondary">{t.game_firm_cash}</span><strong>{formatUzs(myFirm.cash, lang)}</strong></div>
              <div className="flex justify-between text-xs"><span className="text-textSecondary">{gameState.phase === 'consumer' ? t.game_planned_stock : t.game_inventory}</span><strong>{formatUnits(gameState.phase === 'consumer' ? ownProjectedStock : myFirm.inventory, lang)} {t.common_units}</strong></div>
              <div className="flex justify-between text-xs"><span className="text-textSecondary">{t.game_capacity}</span><strong>{formatUnits(effectiveCapacity, lang)} {t.common_units}</strong></div>
              <div className="flex justify-between text-xs"><span className="text-textSecondary">{t.game_max_affordable}</span><strong>{formatUnits(maxAffordableQty, lang)} {t.common_units}</strong></div>
            </div>

            <button
              type="button"
              onClick={() => setRoute('bank')}
              className="w-full touch-target px-4 py-2.5 rounded-xl border border-border bg-surface hover:border-accent text-xs font-semibold flex items-center justify-center gap-2"
            >
              <IconCoins className="w-4 h-4 text-accent" />
              <span>{t.nav_bank}</span>
            </button>
          </div>

          <div className={`lg:col-span-8 bg-surface border border-border rounded-2xl p-4 space-y-4 ${mobileMarketPanel === 'controls' ? 'block' : 'hidden'} lg:block`}>
            {me.isBankrupt ? (
              <p className="rounded-xl border border-warning bg-surfaceAlt p-3 text-xs text-textSecondary">{t.game_bankrupt_banner}</p>
            ) : (
              <>
                <p className="rounded-xl border border-accent/30 bg-accent/5 p-3 text-xs text-textSecondary">
                  {t.game_live_decision_hint}
                </p>
                <label className="block text-xs font-medium text-textSecondary">
                  {t.game_price_slider}: <strong className="text-textPrimary text-sm">{formatUzs(getEffectivePrice(price, gameState.policy), lang)}</strong>
                  <input type="range" disabled={!isDecisionWindowOpen} min={priceMin} max={priceMax} step={Math.max(100, Math.round(city.avc * 0.05))} value={Math.max(priceMin, Math.min(priceMax, price))} onChange={(e) => { const nextPrice = Math.min(priceMax, Number(e.target.value)); setPrice(nextPrice); publishLiveDecision({ price: nextPrice }); }} className="mt-2 w-full accent-teal-600" />
                </label>
                {priceCeiling !== null && priceCeiling < city.priceRef * 3 && (
                  <p className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-xs text-warning">{t.game_live_price_ceiling_warning}</p>
                )}

                <label className="block text-xs font-medium text-textSecondary">
                  {t.game_qty_slider}: <strong className="text-textPrimary text-sm">{formatUnits(plannedQuantity, lang)} {t.common_units}</strong>
                  <input type="range" disabled={!isDecisionWindowOpen} min={0} max={Math.min(effectiveCapacity, Math.max(500, maxAffordableQty))} step={100} value={Math.min(quantity, maxAffordableQty)} onChange={(e) => { const nextQuantity = Number(e.target.value); setQuantity(nextQuantity); publishLiveDecision({ quantity: nextQuantity }); }} className="mt-2 w-full accent-teal-600" />
                </label>

                <label className="block text-xs font-medium text-textSecondary">
                  {t.game_ad_slider}: <strong className="text-textPrimary text-sm">{formatUzs(advertising, lang)}</strong>
                  <input type="range" disabled={!isDecisionWindowOpen} min={0} max={3_000_000} step={100_000} value={advertising} onChange={(e) => { const nextAdvertising = Number(e.target.value); setAdvertising(nextAdvertising); publishLiveDecision({ advertising: nextAdvertising }); }} className="mt-2 w-full accent-teal-600" />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-textSecondary">
                    {t.game_quality_slider}: <strong className="text-textPrimary">{quality.toFixed(1)}</strong>
                    <input type="range" disabled={!isDecisionWindowOpen} min={0.8} max={1.4} step={0.1} value={quality} onChange={(e) => { const nextQuality = Number(e.target.value); setQuality(nextQuality); publishLiveDecision({ quality: nextQuality }); }} className="mt-1.5 w-full accent-teal-600" />
                  </label>
                  <label className="block text-xs font-medium text-textSecondary">
                    {t.game_declared_quality_slider}: <strong className="text-textPrimary">{declaredQuality.toFixed(1)}</strong>
                    <input type="range" disabled={!isDecisionWindowOpen} min={0.8} max={1.4} step={0.1} value={declaredQuality} onChange={(e) => { const nextQuality = Number(e.target.value); setDeclaredQuality(nextQuality); publishLiveDecision({ declaredQuality: nextQuality }); }} className="mt-1.5 w-full accent-teal-600" />
                  </label>
                </div>

                <div className="p-3 rounded-xl bg-surfaceAlt border border-border grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div><span className="text-textSecondary">{t.game_est_raw}:</span> <strong>{formatUzs(plannedRawCost, lang)}</strong></div>
                  <div><span className="text-textSecondary">{t.game_est_fixed}:</span> <strong>{formatUzs(fixedCost, lang)}</strong></div>
                  <div><span className="text-textSecondary">{t.game_est_ads}:</span> <strong>{formatUzs(safeAdvertising, lang)}</strong></div>
                  <div><span className="text-textSecondary">{t.game_est_total}:</span> <strong>{formatUzs(plannedTotalCost, lang)}</strong></div>
                  <div><span className="text-textSecondary">{t.game_est_cash_after}:</span> <strong>{formatUzs(plannedCashAfter, lang)}</strong></div>
                  <div><span className="text-textSecondary">{t.game_est_break_even}:</span> <strong>{breakEvenUnits === null ? t.game_est_negative_margin : `${formatUnits(breakEvenUnits, lang)} ${t.common_units}`}</strong></div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!isDecisionWindowOpen}
                    onClick={() => {
                      playSfx('click', sfxEnabled);
                      setSandboxDraft({
                        cityId: gameState.settings.cityId,
                        fixedCost,
                        avc: unitAvcWithQuality,
                        price,
                        quantity: Math.min(quantity, maxAffordableQty),
                        advertising
                      });
                      setRoute('sandbox');
                    }}
                    className="touch-target px-4 py-2.5 rounded-xl border border-accent text-accent font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surfaceAlt disabled:opacity-40"
                  >
                    <IconChartBar className="w-4 h-4" />
                    <span>{t.game_btn_to_sandbox}</span>
                  </button>

                  {gameState.phase === 'consumer' ? (
                    <button
                      type="button"
                      disabled={!isDecisionWindowOpen}
                      onClick={() => {
                        playSfx('confirm', sfxEnabled);
                        setConfirmedDecision(draftDecision);
                        publishLiveDecision({});
                      }}
                      className="touch-target rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accentText hover:bg-accentHover disabled:opacity-50"
                    >
                      {hasUnconfirmedChanges ? t.game_btn_confirm_changes : t.game_btn_apply_live}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!isDecisionWindowOpen}
                      onClick={() => {
                        playSfx('confirm', sfxEnabled);
                        setConfirmedDecision(draftDecision);
                        void submitBusinessDecision(draftDecision);
                      }}
                      className="touch-target px-4 py-2.5 rounded-xl bg-accent hover:bg-accentHover text-accentText font-semibold text-sm disabled:opacity-50"
                    >
                      {alreadySubmittedBiz
                        ? hasUnconfirmedChanges
                          ? t.game_btn_confirm_changes
                          : t.game_live_ready
                        : t.game_btn_submit_biz}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          <section className={`space-y-3 lg:col-span-12 ${mobileMarketPanel === 'map' ? 'block' : 'hidden'} lg:block`}>
            {gameState.phase === 'consumer' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-textSecondary">{t.game_wallet_nominal}</div><div className="text-base font-bold text-accent">{formatUzs(consumerSnapshot.availableWallet, lang)}</div></div>
                <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-textSecondary">{t.game_wallet_real}</div><div className="text-base font-bold">{formatUzs(consumerSnapshot.realWallet, lang)}</div></div>
                <div className="rounded-xl border border-border bg-surface p-3"><div className="text-xs text-textSecondary">{t.game_mudaraba_bal}</div><div className="text-base font-bold text-success">{formatUzs(me.mudarabaFundBalance, lang)}</div></div>
              </div>
            )}
            <div className="space-y-3 rounded-2xl border border-border bg-surface p-3 sm:p-4">
              <h2 className="font-bold text-sm">{t.game_buy_from_others}</h2>
              <CityMapPanel
                offers={consumerSnapshot.firmOffers}
                gameState={gameState}
                lang={lang}
                onSelectFirm={openFirmDrawer}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {consumerSnapshot.firmOffers.map((offer) => (
                  <button
                    key={offer.firm.id}
                    type="button"
                    onClick={() => openFirmDrawer(offer.firm.id)}
                    className="touch-target flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-surfaceAlt px-3 text-left text-xs hover:border-accent"
                  >
                    <span className="min-w-0 truncate font-semibold">{offer.firm.name}</span>
                    <span className="shrink-0 text-right">
                      {offer.firm.status === 'bankrupt' ? (
                        <strong className="text-danger">{t.game_map_bankrupt}</strong>
                      ) : (
                        <>
                          <strong className="text-accent">{formatUzs(offer.effectivePrice, lang)}</strong>
                          <span className="ml-2 text-textSecondary">{t.game_stock_left}: {offer.stock}</span>
                        </>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {gameState.phase === 'consumer' && (
              <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-surface p-3">
                <span className="flex min-h-[44px] items-center text-xs text-textSecondary">{t.game_wait_round_timer}</span>
                <button type="button" disabled={consumerSnapshot.availableWallet < 100_000} onClick={() => { playSfx('coin', sfxEnabled); donateSadaqa(100_000); }} className="touch-target rounded-xl border border-border bg-surfaceAlt px-4 text-xs font-semibold hover:border-accent disabled:opacity-40">{t.game_sadaqa_btn}</button>
                <button type="button" onClick={() => setRoute('bank')} className="touch-target rounded-xl border border-border bg-surfaceAlt px-4 text-xs font-semibold hover:border-accent">{t.nav_bank}</button>
              </div>
            )}
          </section>
          {(isDesktopLayout || mobileMarketPanel === 'chart') && (
            <section className="lg:col-span-12">
              <LiveMarketChart ticks={marketTicks} lang={lang} />
            </section>
          )}
        </div>
      )}

      {/* PHASE 3: REPORT + STAGE 3 LEARNING LAYER */}
      {gameState.phase === 'report' && latestReport && (
        <div className="space-y-4">
          {latestReport.sanctions && latestReport.sanctions.length > 0 && (
            <div className="bg-surface border border-warning rounded-2xl p-4 space-y-2">
              <div className="font-bold text-sm text-warning flex items-center gap-1.5"><IconShieldCheck className="w-4 h-4" /><span>{t.game_muhtasib_alerts}</span></div>
              {latestReport.sanctions.map((san) => (
                <div key={san.id} className="p-2.5 rounded-xl bg-surfaceAlt border border-border text-xs">
                  <strong>{san.targetFirmName}:</strong> {lang === 'uz' ? san.noteUz : san.noteRu}
                </div>
              ))}
            </div>
          )}

          {gameState.settings.learningMode && myRoundReport && myStatements && (
            <div className="bg-surface border border-accent rounded-2xl p-4 space-y-4">
              <div className="font-bold text-sm text-accent flex items-center gap-1.5">
                <IconBook className="w-4 h-4" />
                <span>{t.learn_breakdown_title}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-surfaceAlt border border-border">
                  <div>{t.game_rep_elasticity}: <strong>{myRoundReport.numericalElasticity}</strong></div>
                  <div className="text-textSecondary mt-1">{t.game_rep_best_price}: <strong>{formatUzs(myRoundReport.bestPriceEstimate, lang)}</strong> ({formatUzsCompact(myRoundReport.bestPriceExpectedProfit, lang)})</div>
                </div>
                <div className="p-3 rounded-xl bg-surfaceAlt border border-border sm:col-span-2">
                  <div className="font-bold mb-1">{t.learn_quiz_title}</div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setQuizAnswer('correct')} className="px-2.5 py-1 rounded bg-surface border border-border hover:border-accent">
                      {lang === 'uz' ? 'Elastiklik > 1 -> narx pasayishi tushumni oshiradi' : 'При |E| > 1 снижение цены растит выручку'}
                    </button>
                    <button type="button" onClick={() => setQuizAnswer('wrong')} className="px-2.5 py-1 rounded bg-surface border border-border hover:border-accent">
                      {lang === 'uz' ? 'Narx oshishi har doim foydali' : 'Рост цены всегда растит выручку'}
                    </button>
                  </div>
                  {quizAnswer && (
                    <div className={`mt-1.5 font-semibold ${quizAnswer === 'correct' ? 'text-success' : 'text-warning'}`}>
                      {quizAnswer === 'correct' ? t.learn_quiz_correct : t.learn_quiz_wrong}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-xs">{t.learn_statements_title}</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-surfaceAlt border border-border space-y-1">
                    <div className="font-bold text-accent">{t.learn_pnl}</div>
                    <div>{t.game_rep_rev}: {formatUzsCompact(myStatements.pnl.revenue, lang)}</div>
                    <div>{t.game_sales_tax_short}: {formatUzsCompact(myStatements.pnl.salesTax, lang)}</div>
                    <div>{t.game_est_raw}: {formatUzsCompact(myStatements.pnl.rawMaterialCost, lang)}</div>
                    <div>{t.game_rep_net}: <strong>{formatUzsCompact(myStatements.pnl.netProfit, lang)}</strong></div>
                  </div>
                  <div className="p-3 rounded-xl bg-surfaceAlt border border-border space-y-1">
                    <div className="font-bold text-accent">{t.learn_cashflow}</div>
                    <div>{lang === 'uz' ? 'Tushum' : 'Поступления'}: {formatUzsCompact(myStatements.cashFlow.operatingCashIn, lang)}</div>
                    <div>{lang === 'uz' ? 'Chiqim' : 'Расходы'}: {formatUzsCompact(myStatements.cashFlow.operatingCashOut + myStatements.cashFlow.taxesAndBankOut, lang)}</div>
                    <div>{lang === 'uz' ? 'Yakuniy pul' : 'Деньги на конец'}: <strong>{formatUzsCompact(myStatements.cashFlow.endingCash, lang)}</strong></div>
                  </div>
                  <div className="p-3 rounded-xl bg-surfaceAlt border border-border space-y-1">
                    <div className="font-bold text-accent">{t.learn_balance}</div>
                    <div>{lang === 'uz' ? 'Aktivlar' : 'Активы'}: {formatUzsCompact(myStatements.balanceSheet.totalAssets, lang)}</div>
                    <div>{lang === 'uz' ? 'Majburiyatlar' : 'Обязательства'}: {formatUzsCompact(myStatements.balanceSheet.totalLiabilities, lang)}</div>
                    <div>{lang === 'uz' ? 'Kapital' : 'Капитал'}: <strong>{formatUzsCompact(myStatements.balanceSheet.ownerEquity, lang)}</strong></div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-2"><IconDomeBuilding className="w-4 h-4 text-accent" /><span>{t.game_macro_title}</span></h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border"><div className="text-textSecondary">{t.game_macro_gdp}</div><strong className="text-sm">{formatUzsCompact(latestReport.macro.gdp, lang)}</strong></div>
              <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border"><div className="text-textSecondary">{t.game_macro_cpi}</div><strong className="text-sm">{latestReport.macro.priceIndex.toFixed(2)}</strong></div>
              <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border"><div className="text-textSecondary">{t.game_macro_inflation}</div><strong className="text-sm">{(latestReport.macro.inflationRate * 100).toFixed(1)}%</strong></div>
              <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border"><div className="text-textSecondary">{t.game_macro_gini}</div><strong className="text-sm">{latestReport.macro.giniWealth}</strong></div>
              <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border"><div className="text-textSecondary">{t.game_macro_hhi}</div><strong className="text-sm">{latestReport.macro.hhi}</strong></div>
              <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border"><div className="text-textSecondary">{t.game_macro_treasury}</div><strong className="text-sm">{formatUzsCompact(latestReport.macro.treasuryBalance, lang)}</strong></div>
              <div className="p-2.5 rounded-xl bg-surfaceAlt border border-border"><div className="text-textSecondary">{t.game_macro_shortage}</div><strong className="text-sm text-warning">{formatUnits(latestReport.macro.visibleShortageUnits, lang)} {t.common_units}</strong></div>
            </div>
          </div>

          <div className="bg-surface border border-border rounded-2xl p-4">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={latestReport.firmReports}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="firmName" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={60} tickFormatter={(v) => formatUzsCompact(Number(v), lang)} />
                  <Tooltip formatter={(val) => formatUzs(Number(val), lang)} />
                  <Bar dataKey="revenue" name={t.game_rep_rev} fill="#0f766e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="netProfit" name={t.game_rep_net} fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-2.5">
            <h2 className="font-bold text-sm px-1">{t.game_report_title}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {latestReport.firmReports.map((fr) => {
                const isMine = fr.firmId === myFirm.id;
                const totalCosts = fr.rawMaterialCost + fr.fixedCost + fr.advertisingCost + fr.storageCost;
                return (
                  <div key={fr.firmId} className={`p-4 rounded-2xl border space-y-2 text-xs ${isMine ? 'border-accent bg-surface ring-2 ring-accent/20' : 'border-border bg-surface'}`}>
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm">{fr.firmName} {isMine && `(${t.common_you_tag})`}</span>
                      <span className="font-semibold text-accent">{formatUzs(fr.effectivePrice, lang)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>{t.game_rep_rev}: <strong>{formatUzsCompact(fr.revenue, lang)}</strong></div>
                      <div>{t.game_rep_costs}: <strong>{formatUzsCompact(totalCosts, lang)}</strong></div>
                      <div>{t.game_rep_tax}: <strong>{formatUzsCompact(fr.taxPaid, lang)}</strong></div>
                      <div>{t.game_rep_net}: <strong className={fr.netProfit >= 0 ? 'text-success' : 'text-danger'}>{formatUzsCompact(fr.netProfit, lang)}</strong></div>
                      <div>{t.game_rep_sold}: <strong>{fr.humanUnitsSold}/{fr.botUnitsSold}/{fr.spilloverUnitsSold}</strong></div>
                      <div>{t.game_rep_spoiled}: <strong>{fr.spoiledUnits}</strong></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {gameState.electionState?.status === 'voting' && (
            <div className="rounded-2xl border border-warning bg-warning/10 p-4 space-y-3">
              <p className="text-sm font-semibold">{t.game_round_waiting_for_election}</p>
              <p className="text-xs text-textSecondary">
                {Object.keys(gameState.electionState.humanVotes).length}/{activeHumanPlayers.length}
              </p>
              <button type="button" onClick={() => setRoute('mayor')} className="touch-target w-full rounded-xl border border-accent px-4 py-2.5 text-sm font-semibold text-accent">
                {t.nav_mayor}
              </button>
            </div>
          )}
          {gameState.phase === 'report' && gameState.currentRound < gameState.settings.totalRounds && (
            <div className="space-y-2">
              <button
                type="button"
                disabled={nextRoundReadyIds.includes(me.id) || gameState.electionState?.status === 'voting'}
                onClick={() => { playSfx('confirm', sfxEnabled); advanceToNextRound(); }}
                className="w-full touch-target px-5 py-3 rounded-2xl bg-accent hover:bg-accentHover text-accentText font-bold text-sm disabled:opacity-50"
              >
                {t.game_btn_next_round} ({nextRoundReadyIds.filter((id) => activeHumanPlayers.some((player) => player.id === id)).length}/{activeHumanPlayers.length})
              </button>
              {nextRoundReadyIds.includes(me.id) && (
                <p className="text-center text-xs text-textSecondary">{t.game_round_ready_waiting}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* PHASE 4: FINISHED */}
      {gameState.phase === 'finished' && (
        <div className="bg-surface border border-border rounded-2xl p-4 sm:p-6 space-y-4">
          <h2 className="text-lg font-bold">{t.game_final_title}</h2>
          <div className="space-y-2.5">
            {leaderboard.map((row, idx) => (
              <div key={row.playerId} className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${row.playerId === me.id ? 'border-accent bg-surfaceAlt' : 'border-border bg-surfaceAlt/50'}`}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-accent text-accentText font-bold flex items-center justify-center text-xs">#{idx + 1}</div>
                  <div>
                    <div className="font-bold text-sm">{row.name} <span className="text-xs font-normal text-textSecondary">({row.isBot ? t.common_bot_tag : t.common_you_tag})</span></div>
                    <div className="text-xs text-textSecondary">{formatUzsCompact(row.endingCapital, lang)}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="px-2 py-1 rounded bg-surface border border-border">{t.game_final_cap_score}: {Math.round(row.capitalScore)}</span>
                  <span className="px-2 py-1 rounded bg-surface border border-border">{t.game_final_share_score}: {Math.round(row.marketShareScore)}</span>
                  <span className="px-2 py-1 rounded bg-surface border border-border">{t.game_final_social_score}: {Math.round(row.socialScore)}</span>
                  <span className="px-2 py-1 rounded bg-surface border border-border">{t.game_final_forecast_score}: {Math.round(row.forecastScore)}</span>
                  <span className="px-2.5 py-1 rounded bg-accent text-accentText font-bold">{t.game_final_score}: {Math.round(row.totalScore)}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <button
              type="button"
              disabled={restartReadyIds.includes(me.id)}
              onClick={() => { playSfx('confirm', sfxEnabled); restartGame(); }}
              className="w-full touch-target px-5 py-3 rounded-xl bg-accent text-accentText font-bold text-sm disabled:opacity-50"
            >
              {t.game_btn_restart_room} ({restartReadyIds.filter((id) => activeHumanPlayers.some((player) => player.id === id)).length}/{activeHumanPlayers.length})
            </button>
            {restartReadyIds.includes(me.id) && (
              <p className="text-center text-xs text-textSecondary">{t.game_restart_waiting}</p>
            )}
          </div>
        </div>
      )}

      <FirmDrawerModal
        firmId={selectedFirmId}
        initialTab={selectedFirmTab}
        availableWallet={consumerSnapshot.availableWallet}
        firmStock={selectedOfferInfo?.stock ?? 0}
        effectivePrice={selectedOfferInfo?.effectivePrice ?? city.priceRef}
        onClose={() => setSelectedFirmId(null)}
      />
    </div>
  );
};
