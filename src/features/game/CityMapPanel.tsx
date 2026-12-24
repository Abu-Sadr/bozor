import React from 'react';
import type { FirmState, GameState, Language, PlayerState } from '../../engine/types';
import { getSeasonalMultiplier } from '../../engine/demand';
import { formatUzs } from '../../engine/format';
import { CITIES } from '../../data/cities';
import { useTranslation } from '../../i18n/useTranslation';

export interface CityFirmOfferInfo {
  firm: FirmState;
  owner: PlayerState | undefined;
  effectivePrice: number;
  stock: number;
  isOwn: boolean;
}

interface CityMapPanelProps {
  offers: CityFirmOfferInfo[];
  gameState: GameState;
  lang: Language;
  onSelectFirm: (firmId: string) => void;
}

const CityScenery: React.FC<{ cityId: GameState['settings']['cityId'] }> = ({ cityId }) => (
  <svg
    viewBox="0 0 1000 1000"
    preserveAspectRatio="none"
    className="absolute inset-0 h-full w-full"
    aria-hidden="true"
  >
    <defs>
      <pattern id="city-map-grid" width="48" height="48" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M 0 0 L 0 48 M 0 0 L 48 0" className="stroke-border" strokeWidth="1" opacity=".35" />
      </pattern>
      <pattern id="city-map-brick" width="36" height="20" patternUnits="userSpaceOnUse">
        <path d="M0 0H36M0 10H36M18 0V10M0 10V20M36 10V20" className="stroke-warning" strokeWidth="1" opacity=".18" />
      </pattern>
    </defs>
    <rect width="1000" height="1000" className="fill-surfaceAlt" />
    <rect width="1000" height="1000" fill="url(#city-map-grid)" opacity=".55" />

    {cityId === 'tashkent' && (
      <g>
        <path d="M-40 300H1040M-40 710H1040M330 -40V1040M720 -40V1040" className="stroke-border" strokeWidth="52" />
        <path d="M-40 300H1040M-40 710H1040M330 -40V1040M720 -40V1040" className="stroke-surface" strokeWidth="32" />
        <path d="M0 300H1000M0 710H1000M330 0V1000M720 0V1000" className="stroke-warning" strokeWidth="2" strokeDasharray="12 16" opacity=".6" />
        <rect x="70" y="70" width="180" height="150" rx="8" className="fill-success/15 stroke-success/40" strokeWidth="4" />
        <rect x="785" y="785" width="150" height="130" rx="8" className="fill-success/15 stroke-success/40" strokeWidth="4" />
        <path d="M100 120h120v55H100zM815 825h90v45h-90z" className="fill-success/25 stroke-success/40" strokeWidth="3" />
        <path d="M390 90h250v150H390zM390 770h250v140H390zM80 390h180v250H80zM780 390h150v250H780z" className="fill-surface stroke-border" strokeWidth="4" />
        <path d="M430 125h55v75h-55zM510 125h55v75h-55zM430 805h55v65h-55zM510 805h55v65h-55z" className="fill-accent/20" />
      </g>
    )}

    {cityId === 'samarkand' && (
      <g>
        <path d="M-40 500H1040M500 -40V1040" className="stroke-warning/30" strokeWidth="44" />
        <path d="M-40 500H1040M500 -40V1040" className="stroke-surface" strokeWidth="27" />
        <path d="M170 195h660v610H170z" className="fill-accent/10 stroke-accent/50" strokeWidth="5" />
        <path d="M230 700V410a105 105 0 0 1 210 0v290M560 700V410a105 105 0 0 1 210 0v290" className="fill-surface stroke-accent" strokeWidth="18" />
        <path d="M280 700V420a55 55 0 0 1 110 0v280M610 700V420a55 55 0 0 1 110 0v280" className="fill-accent/10 stroke-accent/60" strokeWidth="7" />
        <path d="M440 340a60 60 0 0 1 120 0v55H440zM445 340a55 55 0 0 1 110 0" className="fill-accent/25 stroke-accent" strokeWidth="8" />
        <path d="M110 100h130v60H110zM760 100h130v60H760zM110 840h130v60H110zM760 840h130v60H760z" className="fill-warning/10 stroke-warning/40" strokeWidth="4" />
        <path d="M500 560v130M470 600h60M470 650h60" className="stroke-accent/50" strokeWidth="6" />
      </g>
    )}

    {cityId === 'bukhara' && (
      <g>
        <path d="M-20 440H1020M-20 620H1020" className="stroke-warning/30" strokeWidth="34" />
        <path d="M-20 440H1020M-20 620H1020" className="stroke-surface" strokeWidth="19" />
        <path d="M120 95h250v275H120zM630 85h250v285H630zM80 690h270v220H80zM650 690h250v220H650z" fill="url(#city-map-brick)" className="stroke-warning/50" strokeWidth="5" />
        <path d="M190 370V260a55 55 0 0 1 110 0v110M700 370V245a55 55 0 0 1 110 0v125M150 890V790a60 60 0 0 1 120 0v100M700 890V785a65 65 0 0 1 130 0v105" className="fill-surface stroke-warning" strokeWidth="12" />
        <path d="M165 210a80 80 0 0 1 160 0v25H165zM675 195a80 80 0 0 1 160 0v25H675z" className="fill-warning/20 stroke-warning" strokeWidth="9" />
        <path d="M460 80v310M410 145h100M410 265h100M430 690v230" className="stroke-warning/50" strokeWidth="8" strokeDasharray="10 14" />
      </g>
    )}

    {cityId === 'fergana' && (
      <g>
        <path d="M-40 330H1040M-40 690H1040" className="stroke-border" strokeWidth="38" />
        <path d="M-40 330H1040M-40 690H1040" className="stroke-surface" strokeWidth="22" />
        <path d="M90 90h300v175H90zM610 90h300v175H610zM100 745h320v165H100zM590 745h320v165H590z" className="fill-success/10 stroke-success/40" strokeWidth="5" />
        <path d="M140 130h75v95h-75zM245 130h105v95H245zM660 130h95v95h-95zM785 130h85v95h-85zM150 785h100v85H150zM275 785h105v85H275zM640 785h100v85H640zM770 785h95v85h-95z" className="fill-surface stroke-border" strokeWidth="4" />
        <path d="M425 85h150v180H425zM440 105h120v140H440zM430 750h140v160H430z" className="fill-success/15 stroke-success/50" strokeWidth="5" />
        <path d="M465 130h70v70h-70zM455 785h90v80h-90z" className="fill-accent/20 stroke-accent/40" strokeWidth="4" />
        <path d="M-20 510h1040M500 -20v1040" className="stroke-accent/30" strokeWidth="14" />
        <path d="M-20 510h1040M500 -20v1040" className="stroke-surface" strokeWidth="7" />
      </g>
    )}
  </svg>
);

export const CityMapPanel: React.FC<CityMapPanelProps> = ({
  offers,
  gameState,
  lang,
  onSelectFirm
}) => {
  const { t } = useTranslation();
  const city = CITIES[gameState.settings.cityId];
  const seasonalMultiplier = getSeasonalMultiplier(city, gameState.currentRound);
  const latestReport = gameState.reports[gameState.reports.length - 1];
  const previousReport = gameState.reports[gameState.reports.length - 2];
  const eventItems: Array<{ id: string; round: number; label: string; detail: string; tone: string }> = [];

  if (latestReport) {
    for (const firmReport of latestReport.firmReports) {
      const previousFirmReport = previousReport?.firmReports.find((item) => item.firmId === firmReport.firmId);
      if (previousFirmReport && previousFirmReport.effectivePrice !== firmReport.effectivePrice) {
        const firm = gameState.firms.find((item) => item.id === firmReport.firmId);
        const owner = gameState.players.find((player) => player.id === firm?.ownerId);
        eventItems.push({
          id: `price-${latestReport.round}-${firmReport.firmId}`,
          round: latestReport.round,
          label: t.game_map_price_change,
          detail: `${owner?.name ?? firmReport.firmName} · ${firmReport.firmName}: ${formatUzs(firmReport.effectivePrice, lang)}`,
          tone: 'text-accent'
        });
      }
      if (firmReport.unmetDemand > 0) {
        eventItems.push({
          id: `shortage-${latestReport.round}-${firmReport.firmId}`,
          round: latestReport.round,
          label: t.game_map_shortage,
          detail: `${firmReport.firmName}: ${firmReport.unmetDemand} ${t.common_units}`,
          tone: 'text-danger'
        });
      }
    }

    for (const offer of offers) {
      const previousFirmReport = latestReport?.firmReports.find((item) => item.firmId === offer.firm.id);
      if (previousFirmReport && previousFirmReport.effectivePrice !== offer.effectivePrice) {
        eventItems.push({
          id: `current-price-${gameState.currentRound}-${offer.firm.id}`,
          round: gameState.currentRound,
          label: t.game_map_price_change,
          detail: `${offer.owner?.name ?? offer.firm.name} · ${offer.firm.name}: ${formatUzs(offer.effectivePrice, lang)}`,
          tone: 'text-accent'
        });
      }
      if (offer.stock === 0) {
        eventItems.push({
          id: `current-shortage-${gameState.currentRound}-${offer.firm.id}`,
          round: gameState.currentRound,
          label: t.game_map_shortage,
          detail: offer.firm.name,
          tone: 'text-danger'
        });
      }
    }

    const currentMarketEvent = (gameState.activeEvents ?? []).find(
      (event) => event.round === gameState.currentRound
    );
    if (currentMarketEvent) {
      eventItems.push({
        id: `current-market-event-${currentMarketEvent.id}`,
        round: currentMarketEvent.round,
        label: t.game_event_banner,
        detail: lang === 'uz' ? currentMarketEvent.titleUz : currentMarketEvent.titleRu,
        tone: 'text-warning'
      });
    }

    if (latestReport.event) {
      eventItems.push({
        id: `market-event-${latestReport.event.id}`,
        round: latestReport.round,
        label: t.game_event_banner,
        detail: lang === 'uz' ? latestReport.event.titleUz : latestReport.event.titleRu,
        tone: 'text-warning'
      });
    }
  }

  if (gameState.pendingPolicyNextRound) {
    eventItems.push({
      id: 'mayor-policy-next-round',
      round: gameState.currentRound,
      label: t.game_map_mayor_decree,
      detail: `${t.game_sales_tax_short}: ${Math.round((gameState.pendingPolicyNextRound.salesTaxRate ?? 0) * 100)}%`,
      tone: 'text-accent'
    });
  }

  for (const report of (gameState.muhtasibReports ?? []).slice(-3)) {
    const reporter = gameState.players.find((player) => player.id === report.reporterPlayerId);
    const firm = gameState.firms.find((item) => item.id === report.targetFirmId);
    eventItems.push({
      id: `muhtasib-${report.round}-${report.targetFirmId}-${report.reporterPlayerId}`,
      round: report.round,
      label: t.game_map_muhtasib_warning,
      detail: `${firm?.name ?? ''}${reporter ? ` · ${reporter.name}` : ''}`,
      tone: 'text-warning'
    });
  }

  for (const entry of (gameState.eventLog ?? []).slice(-3)) {
    if (entry.type === 'ROUND_RESOLVED') {
      eventItems.push({
        id: `round-${entry.round}-${entry.timestamp}`,
        round: entry.round,
        label: t.game_map_round_resolved,
        detail: `${t.common_round} ${entry.round}`,
        tone: 'text-textSecondary'
      });
    }
  }

  const sortedEvents = eventItems
    .sort((a, b) => b.round - a.round)
    .slice(0, 8);
  const columns = 2;
  const rows = Math.ceil(offers.length / columns);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 rounded-xl border border-border bg-surfaceAlt p-3 text-xs">
        <span className="font-bold text-accent">{t.game_map_situation}</span>
        <span>{t.game_tax_short}: <strong>{Math.round(gameState.policy.profitTaxRate * 100)}%</strong></span>
        <span>{t.game_sales_tax_short}: <strong>{Math.round((gameState.policy.salesTaxRate ?? 0) * 100)}%</strong></span>
        <span>
          {t.game_ceiling_short}:{' '}
          <strong>
            {gameState.policy.priceCeilingEnabled && gameState.policy.priceCeiling
              ? formatUzs(gameState.policy.priceCeiling, lang)
              : t.game_ceiling_none}
          </strong>
        </span>
        {city.seasonalAmplitude > 0 && (
          <span className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 font-semibold text-accent">
            {t.game_map_seasonal_wave}: {seasonalMultiplier >= 1 ? '+' : ''}
            {Math.round((seasonalMultiplier - 1) * 100)}%
          </span>
        )}
      </div>

      <div className="relative isolate aspect-[3/4] overflow-hidden rounded-2xl border border-border sm:aspect-[16/10]">
        <CityScenery cityId={gameState.settings.cityId} />
        <div className="absolute inset-0 bg-gradient-to-br from-surface/5 via-transparent to-accent/10" aria-hidden="true" />
        {offers.map(({ firm, effectivePrice, stock, isOwn }, index) => {
          const row = Math.floor(index / columns);
          const column = index % columns;
          const left = column === 0 ? '4%' : '52%';
          const top = `${((row + 0.5) / rows) * 100}%`;
          const stockPct = firm.capacity > 0 ? Math.min(100, Math.round((stock / firm.capacity) * 100)) : 0;
          const stockColor = stock === 0
            ? 'bg-danger'
            : stockPct <= 25
              ? 'bg-warning'
              : 'bg-success';
          const monogram = firm.name.replace(/[^A-Za-zА-Яа-я0-9]/g, '').slice(0, 2).toUpperCase() || 'BZ';

          return (
            <button
              key={firm.id}
              type="button"
              onClick={() => onSelectFirm(firm.id)}
              aria-label={`${firm.name}, ${formatUzs(effectivePrice, lang)}`}
              className={`absolute z-10 flex min-h-[76px] w-[44%] max-w-72 -translate-y-1/2 flex-col justify-between rounded-xl border p-2 text-left shadow-lg backdrop-blur-sm transition hover:-translate-y-[53%] hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                isOwn
                  ? 'border-accent bg-surface/95 ring-2 ring-accent/30'
                  : 'border-border bg-surface/95 hover:border-accent'
              }`}
              style={{ left, top }}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[10px] font-black ${isOwn ? 'border-accent/50 bg-accent/15 text-accent' : 'border-border bg-surfaceAlt text-textPrimary'}`}>
                  {monogram}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-bold">{firm.name}</span>
              </span>
              <span className="flex items-center justify-between gap-1 text-[10px]">
                <span className="truncate font-semibold text-accent">{formatUzs(effectivePrice, lang)}</span>
                {isOwn && <span className="shrink-0 rounded bg-accent/15 px-1 text-[9px] font-bold text-accent">{t.game_map_own_firm}</span>}
                {stock === 0 && <span className="shrink-0 rounded bg-danger/10 px-1 text-[9px] font-bold text-danger">{t.game_map_shortage}</span>}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border/60">
                  <span className={`block h-full ${stockColor}`} style={{ width: `${stockPct}%` }} />
                </span>
                <span className="shrink-0 text-[9px] text-textSecondary">{stock}</span>
              </span>
            </button>
          );
        })}
      </div>

      <section className="rounded-xl border border-border bg-surfaceAlt p-3" aria-label={t.game_map_event_feed}>
        <h3 className="mb-2 text-xs font-bold">{t.game_map_event_feed}</h3>
        {sortedEvents.length === 0 ? (
          <p className="text-xs text-textSecondary">{t.game_map_no_events}</p>
        ) : (
          <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
            {sortedEvents.map((event) => (
              <li key={event.id} className="flex items-start gap-2 text-xs">
                <span className="shrink-0 font-mono text-textSecondary">{event.round}</span>
                <span className={`${event.tone} font-semibold`}>{event.label}</span>
                <span className="min-w-0 break-words text-textSecondary">{event.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
