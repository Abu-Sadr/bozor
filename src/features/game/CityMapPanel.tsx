import React, { useEffect, useRef, useState } from 'react';
import { CITIES } from '../../data/cities';
import { getSeasonalMultiplier } from '../../engine/demand';
import { formatUzs, formatUzsCompact } from '../../engine/format';
import type { CityId, FirmState, GameState, Language, PlayerState } from '../../engine/types';
import { useTranslation } from '../../i18n/useTranslation';
import type { DrawerTab } from './FirmDrawerModal';

export interface CityFirmOfferInfo {
  firm: FirmState;
  owner: PlayerState | undefined;
  effectivePrice: number;
  stock: number;
  isOwn: boolean;
  spoiledUnits?: number;
  unmetDemand?: number;
}

interface CityMapPanelProps {
  offers: CityFirmOfferInfo[];
  gameState: GameState;
  lang: Language;
  onSelectFirm: (firmId: string, initialTab?: DrawerTab) => void;
}

const SVG_W = 960;
const SVG_H = 620;
const ISO_OX = 480;
const ISO_OY = 86;
const ISO_X = 40;
const ISO_Y = 20;

function isoPt(gx: number, gy: number, gz = 0): { x: number; y: number } {
  return {
    x: ISO_OX + (gx - gy) * ISO_X,
    y: ISO_OY + (gx + gy) * ISO_Y - gz
  };
}

function pts(points: Array<{ x: number; y: number }>): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

function quadPoint(
  a: { x: number; y: number }, b: { x: number; y: number },
  c: { x: number; y: number }, d: { x: number; y: number },
  u: number, v: number
): { x: number; y: number } {
  const bottom = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  const top = { x: d.x + (c.x - d.x) * u, y: d.y + (c.y - d.y) * u };
  return { x: bottom.x + (top.x - bottom.x) * v, y: bottom.y + (top.y - bottom.y) * v };
}

function isoTile(gx: number, gy: number, w: number, d: number, gz = 0): string {
  return pts([
    isoPt(gx, gy, gz),
    isoPt(gx + w, gy, gz),
    isoPt(gx + w, gy + d, gz),
    isoPt(gx, gy + d, gz)
  ]);
}

interface IsoBoxProps {
  gx: number;
  gy: number;
  w: number;
  d: number;
  h: number;
  gz?: number;
  topFill: string;
  leftFill: string;
  rightFill: string;
  stroke?: string;
  opacity?: number;
}

const IsoBox: React.FC<IsoBoxProps> = ({
  gx,
  gy,
  w,
  d,
  h,
  gz = 0,
  topFill,
  leftFill,
  rightFill,
  stroke = 'var(--color-border)',
  opacity = 1
}) => {
  const p01 = isoPt(gx, gy + d, gz);
  const p11 = isoPt(gx + w, gy + d, gz);
  const p10 = isoPt(gx + w, gy, gz);

  const t00 = isoPt(gx, gy, gz + h);
  const t10 = isoPt(gx + w, gy, gz + h);
  const t11 = isoPt(gx + w, gy + d, gz + h);
  const t01 = isoPt(gx, gy + d, gz + h);
  const leftWindow = (u: number, v: number) => pts([
    quadPoint(p01, p11, t11, t01, u, v), quadPoint(p01, p11, t11, t01, u + 0.14, v),
    quadPoint(p01, p11, t11, t01, u + 0.14, v + 0.2), quadPoint(p01, p11, t11, t01, u, v + 0.2)
  ]);
  const rightWindow = (u: number, v: number) => pts([
    quadPoint(p11, p10, t10, t11, u, v), quadPoint(p11, p10, t10, t11, u + 0.14, v),
    quadPoint(p11, p10, t10, t11, u + 0.14, v + 0.2), quadPoint(p11, p10, t10, t11, u, v + 0.2)
  ]);

  return (
    <g opacity={opacity} filter="url(#city-building-shadow)">
      <polygon points={pts([p01, p11, t11, t01])} fill={leftFill} stroke={stroke} strokeWidth={1.1} />
      <polygon points={pts([p11, p10, t10, t11])} fill={rightFill} stroke={stroke} strokeWidth={1.1} />
      <polygon points={pts([t00, t10, t11, t01])} fill={topFill} stroke={stroke} strokeWidth={1.1} />
      <polyline points={pts([t01, t11, t10])} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={2.2} />
      {[0.28, 0.62].map((u) => <polygon key={`lw-${u}`} className="city-window" points={leftWindow(u, 0.48)} fill="var(--color-warning)" fillOpacity={0.3} stroke="var(--color-warning)" strokeOpacity={0.55} strokeWidth={0.8} />)}
      {[0.26, 0.6].map((u) => <polygon key={`rw-${u}`} className="city-window" points={rightWindow(u, 0.48)} fill="var(--color-warning)" fillOpacity={0.3} stroke="var(--color-warning)" strokeOpacity={0.55} strokeWidth={0.8} />)}
      <polygon points={pts([
        quadPoint(p01, p11, t11, t01, 0.43, 0), quadPoint(p01, p11, t11, t01, 0.62, 0),
        quadPoint(p01, p11, t11, t01, 0.62, 0.34), quadPoint(p01, p11, t11, t01, 0.43, 0.34)
      ])} fill="rgba(15,23,42,0.42)" stroke="rgba(255,255,255,0.2)" strokeWidth={0.8} />
    </g>
  );
};

interface IsoDomeProps {
  cx: number;
  cy: number;
  gz: number;
  rx: number;
  ry: number;
  height: number;
  fill: string;
  ribColor?: string;
  spireHeight?: number;
}

const IsoDome: React.FC<IsoDomeProps> = ({
  cx,
  cy,
  gz,
  rx,
  ry,
  height,
  fill,
  ribColor = 'rgba(255,255,255,0.28)',
  spireHeight = 14
}) => {
  const center = isoPt(cx, cy, gz);
  return (
    <g filter="url(#city-building-shadow)">
      <ellipse
        cx={center.x}
        cy={center.y}
        rx={rx}
        ry={ry}
        fill={fill}
        stroke="var(--color-border)"
        strokeWidth={1.1}
      />
      <path
        d={`M ${center.x - rx} ${center.y} C ${center.x - rx} ${center.y - height * 1.15}, ${center.x + rx} ${center.y - height * 1.15}, ${center.x + rx} ${center.y} Z`}
        fill={fill}
        stroke="var(--color-border)"
        strokeWidth={1.1}
      />
      <path
        d={`M ${center.x} ${center.y - height * 0.86} C ${center.x - rx * 0.38} ${center.y - height * 0.45}, ${center.x - rx * 0.38} ${center.y - 2}, ${center.x - rx * 0.25} ${center.y + ry * 0.45}`}
        fill="none"
        stroke={ribColor}
        strokeWidth={1.3}
      />
      <path
        d={`M ${center.x} ${center.y - height * 0.86} C ${center.x + rx * 0.38} ${center.y - height * 0.45}, ${center.x + rx * 0.38} ${center.y - 2}, ${center.x + rx * 0.25} ${center.y + ry * 0.45}`}
        fill="none"
        stroke={ribColor}
        strokeWidth={1.3}
      />
      <line
        x1={center.x}
        y1={center.y - height * 0.86}
        x2={center.x}
        y2={center.y - height * 0.86 - spireHeight}
        stroke="var(--color-warning)"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle
        cx={center.x}
        cy={center.y - height * 0.86 - spireHeight}
        r={2.8}
        fill="var(--color-warning)"
      />
    </g>
  );
};

// Pure geometric greenery (zero taswir / living creatures)
const IsoGardenTree: React.FC<{ gx: number; gy: number; gz?: number; scale?: number }> = ({
  gx,
  gy,
  gz = 0,
  scale = 1
}) => {
  const base = isoPt(gx, gy, gz);
  return (
    <g className="city-tree" style={{ animationDelay: `${((gx * 0.31 + gy * 0.17) % 2).toFixed(2)}s`, animationDuration: `${(3.5 + ((gx + gy) % 3) * 0.7).toFixed(1)}s` }}>
      <line
        x1={base.x}
        y1={base.y}
        x2={base.x}
        y2={base.y - 10 * scale}
        stroke="var(--color-warning)"
        strokeWidth={2.2 * scale}
      />
      <polygon
        points={`${base.x},${base.y - 24 * scale} ${base.x + 11 * scale},${base.y - 13 * scale} ${base.x},${base.y - 6 * scale} ${base.x - 11 * scale},${base.y - 13 * scale}`}
        fill="var(--color-success)"
        fillOpacity={0.78}
        stroke="var(--color-border)"
        strokeWidth={0.9}
      />
    </g>
  );
};

const CityRoadDetails: React.FC = () => (
  <g aria-hidden="true">
    {[0, 1, 2, 3, 4].map((i) => {
      const a = isoPt(4.56, 3.55 + i * 0.13, 1);
      const b = isoPt(5.44, 3.55 + i * 0.13, 1);
      return <line key={`cross-a-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="city-crosswalk" />;
    })}
    {[0, 1, 2, 3, 4].map((i) => {
      const a = isoPt(3.55 + i * 0.13, 4.56, 1);
      const b = isoPt(3.55 + i * 0.13, 5.44, 1);
      return <line key={`cross-b-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="city-crosswalk" />;
    })}
    {[0, 1].map((index) => {
      const p = isoPt(index ? 5.58 : 4.42, index ? 4.42 : 5.58, 8);
      return <g key={`signal-${index}`} className={`city-signal city-signal-${index}`} transform={`translate(${p.x} ${p.y})`}>
        <rect x="-4" y="-15" width="8" height="20" rx="2" fill="#263238" />
        <circle className="signal-red" cx="0" cy="-10" r="2" />
        <circle className="signal-yellow" cx="0" cy="-3" r="2" />
        <circle className="signal-green" cx="0" cy="3" r="2" />
      </g>;
    })}
    {[0, 1, 2].map((i) => {
      const a = isoPt(2.5 + i * 0.5, 6.1, 1);
      const b = isoPt(2.9 + i * 0.5, 6.1, 1);
      return <g key={`bench-${i}`} stroke="var(--color-warning)" strokeWidth="2.2" strokeLinecap="round"><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} /><line x1={a.x + 2} y1={a.y} x2={a.x + 2} y2={a.y + 4} /><line x1={b.x - 2} y1={b.y} x2={b.x - 2} y2={b.y + 4} /></g>;
    })}
  </g>
);

const IsometricCityLandmark: React.FC<{ cityId: CityId }> = ({ cityId }) => {
  if (cityId === 'tashkent') {
    return (
      <g>
        <polygon points={isoTile(4.0, 4.0, 2.0, 2.0, 0)} fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth={1.3} />
        <IsoBox gx={4.3} gy={4.3} w={1.4} d={1.4} h={16} topFill="#14b8a6" leftFill="#0f766e" rightFill="#115e59" />
        <IsoDome cx={5.0} cy={5.0} gz={16} rx={36} ry={17} height={36} fill="#0d9488" />
        <IsoBox gx={0.35} gy={0.35} w={0.9} d={0.9} h={46} topFill="#38bdf8" leftFill="#0284c7" rightFill="#0369a1" />
        <IsoBox gx={0.45} gy={0.45} w={0.6} d={0.6} h={16} gz={46} topFill="#7dd3fc" leftFill="#0ea5e9" rightFill="#0284c7" />
        <IsoBox gx={8.75} gy={0.35} w={0.9} d={0.9} h={40} topFill="#2dd4bf" leftFill="#0d9488" rightFill="#0f766e" />
        <IsoGardenTree gx={0.6} gy={9.2} scale={1.1} />
        <IsoGardenTree gx={9.3} gy={9.2} scale={1.1} />
        <IsoGardenTree gx={3.9} gy={4.2} scale={0.85} />
        <IsoGardenTree gx={6.1} gy={5.8} scale={0.85} />
      </g>
    );
  }

  if (cityId === 'samarkand') {
    return (
      <g>
        <polygon points={isoTile(3.85, 3.85, 2.3, 2.3, 0)} fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth={1.4} />
        <IsoBox gx={4.35} gy={4.0} w={1.3} d={0.9} h={28} topFill="#e2c799" leftFill="#c8a56f" rightFill="#a78450" />
        <IsoBox gx={4.7} gy={4.82} w={0.6} d={0.14} h={34} topFill="#2dd4bf" leftFill="#0d9488" rightFill="#0f766e" />
        <IsoDome cx={5.0} cy={4.4} gz={28} rx={22} ry={11} height={28} fill="#0891b2" />
        <IsoDome cx={4.55} cy={4.4} gz={24} rx={13} ry={7} height={18} fill="#0d9488" spireHeight={9} />
        <IsoBox gx={4.2} gy={4.8} w={0.22} d={0.22} h={48} topFill="#5eead4" leftFill="#0f766e" rightFill="#115e59" />
        <IsoBox gx={5.6} gy={4.8} w={0.22} d={0.22} h={48} topFill="#5eead4" leftFill="#0f766e" rightFill="#115e59" />
        <IsoBox gx={0.4} gy={0.4} w={0.95} d={0.95} h={22} topFill="#e2c799" leftFill="#c8a56f" rightFill="#a78450" />
        <IsoDome cx={0.87} cy={0.87} gz={22} rx={17} ry={8.5} height={18} fill="#0d9488" />
        <IsoGardenTree gx={4.2} gy={5.85} scale={0.9} />
        <IsoGardenTree gx={5.85} gy={5.85} scale={0.9} />
      </g>
    );
  }

  if (cityId === 'bukhara') {
    return (
      <g>
        <polygon points={isoTile(4.1, 5.15, 1.8, 0.9, 0)} fill="#0ea5e9" fillOpacity={0.62} stroke="var(--color-border)" strokeWidth={1.5} />
        <IsoBox gx={4.2} gy={3.95} w={1.6} d={1.0} h={16} topFill="#e6c89c" leftFill="#cfa773" rightFill="#b38854" />
        <IsoDome cx={4.65} cy={4.45} gz={16} rx={18} ry={9} height={18} fill="#d97706" />
        <IsoDome cx={5.35} cy={4.45} gz={16} rx={18} ry={9} height={18} fill="#b45309" />
        <IsoBox gx={5.6} gy={3.95} w={0.46} d={0.46} h={58} topFill="#f59e0b" leftFill="#b45309" rightFill="#92400e" />
        <IsoBox gx={5.54} gy={3.89} w={0.58} d={0.58} h={9} gz={58} topFill="#fbbf24" leftFill="#d97706" rightFill="#b45309" />
        <IsoBox gx={8.7} gy={8.7} w={0.9} d={0.9} h={18} topFill="#e6c89c" leftFill="#cfa773" rightFill="#b38854" />
        <IsoDome cx={9.15} cy={9.15} gz={18} rx={16} ry={8} height={16} fill="#b45309" />
        <IsoGardenTree gx={4.05} gy={5.9} scale={0.85} />
        <IsoGardenTree gx={5.95} gy={5.9} scale={0.85} />
      </g>
    );
  }

  return (
    <g>
      <polygon points={isoTile(0.2, 4.15, 9.6, 0.25, 0)} fill="#0ea5e9" fillOpacity={0.5} stroke="none" />
      <polygon points={isoTile(4.1, 4.35, 1.8, 1.5, 0)} fill="var(--color-surface)" stroke="var(--color-success)" strokeWidth={1.3} />
      <IsoBox gx={4.35} gy={4.5} w={1.3} d={1.1} h={20} topFill="#34d399" leftFill="#059669" rightFill="#047857" />
      <IsoDome cx={5.0} cy={5.05} gz={20} rx={24} ry={11} height={22} fill="#0d9488" />
      <polygon points={isoTile(0.3, 0.3, 1.1, 1.1, 0)} fill="var(--color-success)" fillOpacity={0.2} stroke="var(--color-success)" strokeWidth={1} />
      <polygon points={isoTile(8.6, 8.6, 1.1, 1.1, 0)} fill="var(--color-success)" fillOpacity={0.2} stroke="var(--color-success)" strokeWidth={1} />
      <IsoGardenTree gx={0.65} gy={0.65} scale={1.15} />
      <IsoGardenTree gx={1.1} gy={1.05} scale={0.95} />
      <IsoGardenTree gx={9.0} gy={8.9} scale={1.15} />
      <IsoGardenTree gx={9.3} gy={9.4} scale={0.95} />
      <IsoGardenTree gx={4.1} gy={5.7} scale={0.85} />
      <IsoGardenTree gx={5.9} gy={4.5} scale={0.85} />
    </g>
  );
};

const FIRM_LOTS: Array<{ gx: number; gy: number }> = [
  { gx: 1.5, gy: 1.6 },
  { gx: 7.3, gy: 1.6 },
  { gx: 1.5, gy: 7.2 },
  { gx: 7.3, gy: 7.2 },
  { gx: 3.05, gy: 1.35 },
  { gx: 5.75, gy: 1.35 },
  { gx: 1.35, gy: 3.15 },
  { gx: 7.45, gy: 3.15 },
  { gx: 3.05, gy: 7.45 },
  { gx: 5.75, gy: 7.45 }
];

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
  const [carVisible, setCarVisible] = useState(true);
  const carTimerRef = useRef<number | null>(null);
  useEffect(() => {
    setCarVisible(true);
    return () => {
      if (carTimerRef.current !== null) window.clearTimeout(carTimerRef.current);
      carTimerRef.current = null;
    };
  }, [gameState.settings.cityId]);
  const handleCarAnimationEnd = () => {
    setCarVisible(false);
    if (carTimerRef.current !== null) window.clearTimeout(carTimerRef.current);
    carTimerRef.current = window.setTimeout(() => {
      carTimerRef.current = null;
      setCarVisible(true);
    }, 5_000);
  };

  const [zoom, setZoom] = useState<number>(1);
  const [selectedMapFirmId, setSelectedMapFirmId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0
  });

  const handleZoomIn = () => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
  const handleZoomReset = () => {
    setZoom(1);
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!scrollRef.current) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollRef.current.scrollLeft,
      scrollTop: scrollRef.current.scrollTop
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !scrollRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      scrollRef.current.scrollLeft = dragRef.current.scrollLeft - dx;
      scrollRef.current.scrollTop = dragRef.current.scrollTop - dy;
    }
  };

  const handleMouseUp = () => {
    dragRef.current.active = false;
  };

  const selectedOffer = offers.find((o) => o.firm.id === selectedMapFirmId) ?? null;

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

  for (const offer of offers) {
    if (offer.firm.status !== 'active') continue;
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

  const sortedEvents = eventItems.sort((a, b) => b.round - a.round).slice(0, 8);

  const canvasPxWidth = Math.round(680 * zoom);
  const canvasPxHeight = Math.round((canvasPxWidth * SVG_H) / SVG_W);

  return (
    <div className="space-y-3">
      {/* Situation strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surfaceAlt p-3 text-xs">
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

      {/* Zoom / Pan Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surfaceAlt px-3 py-2">
        <span className="text-[11px] text-textSecondary">{t.game_map_pan_hint}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom <= 0.75}
            aria-label={t.game_map_zoom_out}
            className="touch-target px-3 rounded-lg border border-border bg-surface text-sm font-bold disabled:opacity-40 hover:border-accent"
          >
            −
          </button>
          <button
            type="button"
            onClick={handleZoomReset}
            className="touch-target px-3 rounded-lg border border-border bg-surface text-xs font-semibold hover:border-accent"
          >
            {Math.round(zoom * 100)}% · {t.game_map_zoom_reset}
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom >= 2}
            aria-label={t.game_map_zoom_in}
            className="touch-target px-3 rounded-lg border border-border bg-surface text-sm font-bold disabled:opacity-40 hover:border-accent"
          >
            +
          </button>
        </div>
      </div>

      {/* Isometric Viewport (scrollable & draggable from 360px+) */}
      <div
        ref={scrollRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className="w-full max-w-full overflow-auto rounded-2xl border border-border bg-surfaceAlt select-none cursor-grab active:cursor-grabbing"
        style={{ maxHeight: '460px' }}
      >
        <div
          className="relative mx-auto"
          style={{
            width: `${canvasPxWidth}px`,
            height: `${canvasPxHeight}px`,
            minWidth: `${canvasPxWidth}px`
          }}
        >
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="absolute inset-0 h-full w-full block"
            aria-label={t[`city_${gameState.settings.cityId}`]}
          >
            <defs>
              <linearGradient id="iso-ground-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--color-surface)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--color-surface-alt)" stopOpacity="0.95" />
              </linearGradient>
              <filter id="city-building-shadow" x="-35%" y="-35%" width="180%" height="190%" colorInterpolationFilters="sRGB">
                <feDropShadow dx="3" dy="7" stdDeviation="5" floodColor="#0f172a" floodOpacity="0.28" />
              </filter>
            </defs>

            <polygon
              points={isoTile(0, 0, 10, 10, 0)}
              fill="url(#iso-ground-grad)"
              stroke="var(--color-border)"
              strokeWidth={1.6}
            />
            <polygon
              points={pts([
                isoPt(0, 10, 0),
                isoPt(10, 10, 0),
                isoPt(10, 10, -14),
                isoPt(0, 10, -14)
              ])}
              fill="var(--color-border)"
              fillOpacity={0.45}
            />
            <polygon
              points={pts([
                isoPt(10, 10, 0),
                isoPt(10, 0, 0),
                isoPt(10, 0, -14),
                isoPt(10, 10, -14)
              ])}
              fill="var(--color-border)"
              fillOpacity={0.68}
            />

            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((step) => {
              const a1 = isoPt(step, 0);
              const a2 = isoPt(step, 10);
              const b1 = isoPt(0, step);
              const b2 = isoPt(10, step);
              return (
                <g key={step} opacity={0.35}>
                  <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke="var(--color-border)" strokeWidth={0.9} />
                  <line x1={b1.x} y1={b1.y} x2={b2.x} y2={b2.y} stroke="var(--color-border)" strokeWidth={0.9} />
                </g>
              );
            })}

            <polygon points={isoTile(4.5, 0, 1.0, 10, 0)} fill="var(--color-border)" fillOpacity={0.42} />
            <polygon points={isoTile(0, 4.5, 10, 1.0, 0)} fill="var(--color-border)" fillOpacity={0.42} />

            <CityRoadDetails />
            {carVisible && (
              <g className={`city-car city-car-${gameState.settings.cityId}`} onAnimationEnd={handleCarAnimationEnd} aria-hidden="true">
                <rect x="-50" y="-8" width="42" height="18" rx="6" fill="#2563eb" stroke="var(--color-surface)" strokeWidth="2" />
                <rect x="-40" y="-5" width="18" height="12" rx="3" fill="#bfdbfe" />
                <circle cx="-40" cy="11" r="3" fill="#111827" /><circle cx="-18" cy="11" r="3" fill="#111827" />
              </g>
            )}
            <IsometricCityLandmark cityId={gameState.settings.cityId} />

            {[...offers]
              .map((offer, idx) => ({ offer, lot: FIRM_LOTS[idx % FIRM_LOTS.length] }))
              .sort((a, b) => a.lot.gx + a.lot.gy - (b.lot.gx + b.lot.gy))
              .map(({ offer, lot }) => {
                const isBankrupt = offer.firm.status === 'bankrupt';
                const isSelected = selectedMapFirmId === offer.firm.id;
                const stockRatio = offer.firm.capacity > 0
                  ? Math.min(1, offer.stock / offer.firm.capacity)
                  : 0;
                const height = isBankrupt ? 14 : Math.round(22 + stockRatio * 18);

                const topColor = isBankrupt
                  ? 'var(--color-border)'
                  : offer.isOwn
                    ? 'var(--color-accent)'
                    : 'var(--color-warning)';
                const leftColor = isBankrupt
                  ? 'var(--color-surface-alt)'
                  : offer.isOwn
                    ? '#0f766e'
                    : '#d97706';
                const rightColor = isBankrupt
                  ? 'var(--color-surface)'
                  : offer.isOwn
                    ? '#115e59'
                    : '#b45309';

                return (
                  <g
                    key={offer.firm.id}
                    onClick={() => {
                      if (!dragRef.current.moved) {
                        setSelectedMapFirmId(offer.firm.id);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    <polygon
                      points={isoTile(lot.gx - 0.12, lot.gy - 0.12, 1.19, 1.19, 0)}
                      fill={
                        isSelected
                          ? 'var(--color-accent)'
                          : offer.isOwn
                            ? 'var(--color-accent)'
                            : 'var(--color-surface-alt)'
                      }
                      fillOpacity={isSelected ? 0.35 : offer.isOwn ? 0.2 : 0.4}
                      stroke={isSelected || offer.isOwn ? 'var(--color-accent)' : 'var(--color-border)'}
                      strokeWidth={isSelected || offer.isOwn ? 2 : 1}
                    />
                    <IsoBox
                      gx={lot.gx}
                      gy={lot.gy}
                      w={0.95}
                      d={0.95}
                      h={height}
                      topFill={topColor}
                      leftFill={leftColor}
                      rightFill={rightColor}
                      opacity={isBankrupt ? 0.45 : 1}
                    />
                    {!isBankrupt && (
                      <IsoBox
                        gx={lot.gx + 0.12}
                        gy={lot.gy + 0.12}
                        w={0.7}
                        d={0.7}
                        h={5}
                        gz={height}
                        topFill="var(--color-surface)"
                        leftFill="var(--color-surface-alt)"
                        rightFill="var(--color-border)"
                      />
                    )}
                  </g>
                );
              })}
          </svg>

          {offers.map((offer, idx) => {
            const lot = FIRM_LOTS[idx % FIRM_LOTS.length];
            const anchor = isoPt(lot.gx + 0.48, lot.gy + 0.48, 0);
            const leftPct = (anchor.x / SVG_W) * 100;
            const topPct = (anchor.y / SVG_H) * 100;
            const isBankrupt = offer.firm.status === 'bankrupt';
            const isShortage =
              !isBankrupt && (offer.stock === 0 || (offer.unmetDemand ?? 0) > 0);
            const hasSpoilage = !isBankrupt && (offer.spoiledUnits ?? 0) > 0;
            const isSelected = selectedMapFirmId === offer.firm.id;
            const stockPct =
              offer.firm.capacity > 0
                ? Math.min(100, Math.round((offer.stock / offer.firm.capacity) * 100))
                : 0;
            const stockBarColor =
              isBankrupt || offer.stock === 0
                ? 'bg-danger'
                : stockPct <= 25
                  ? 'bg-warning'
                  : 'bg-success';

            return (
              <button
                key={offer.firm.id}
                type="button"
                onClick={() => {
                  if (!dragRef.current.moved) {
                    setSelectedMapFirmId(offer.firm.id);
                  }
                }}
                aria-label={`${offer.firm.name}, ${isBankrupt ? t.game_map_bankrupt : formatUzs(offer.effectivePrice, lang)}`}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/4 min-h-[44px] w-[124px] rounded-xl border px-2 py-1 text-left shadow-md backdrop-blur-sm transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                  isSelected
                    ? 'z-20 border-accent bg-surface ring-2 ring-accent/40'
                    : offer.isOwn
                      ? 'z-10 border-accent bg-surface/95'
                      : isBankrupt
                        ? 'z-10 border-danger/50 bg-surface/85 opacity-80'
                        : 'z-10 border-border bg-surface/95 hover:border-accent'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[10px] font-bold">{offer.firm.name}</span>
                  {offer.isOwn && (
                    <span className="shrink-0 rounded bg-accent/15 px-1 text-[8px] font-bold text-accent">
                      {t.common_you_tag}
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex items-center justify-between gap-1 text-[9px]">
                  {isBankrupt ? (
                    <span className="font-bold text-danger">{t.game_map_bankrupt}</span>
                  ) : (
                    <span className="font-semibold text-accent">
                      {formatUzsCompact(offer.effectivePrice, lang)}
                    </span>
                  )}
                  <span className="text-textSecondary">{offer.stock}</span>
                </div>

                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-border/60">
                  <div className={`h-full ${stockBarColor}`} style={{ width: `${isBankrupt ? 0 : stockPct}%` }} />
                </div>

                {(isShortage || hasSpoilage) && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {isShortage && (
                      <span className="rounded bg-danger/15 px-1 text-[8px] font-bold text-danger">
                        {t.game_map_shortage}
                      </span>
                    )}
                    {hasSpoilage && (
                      <span className="rounded bg-warning/15 px-1 text-[8px] font-bold text-warning">
                        {t.game_map_spoilage}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Building Quick Action Card (Buy / Chat / Deal / Card) */}
      {selectedOffer && (
        <div className="rounded-xl border border-accent bg-surfaceAlt p-3 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="text-sm">{selectedOffer.firm.name}</strong>
                {selectedOffer.isOwn && (
                  <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold text-accent">
                    {t.game_map_own_firm}
                  </span>
                )}
                {selectedOffer.firm.status === 'bankrupt' && (
                  <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold text-danger">
                    {t.game_map_bankrupt}
                  </span>
                )}
                {selectedOffer.firm.status === 'active' &&
                  (selectedOffer.stock === 0 || (selectedOffer.unmetDemand ?? 0) > 0) && (
                    <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold text-danger">
                      {t.game_map_shortage}
                    </span>
                  )}
                {selectedOffer.firm.status === 'active' &&
                  (selectedOffer.spoiledUnits ?? 0) > 0 && (
                    <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold text-warning">
                      {t.game_map_spoilage}: {selectedOffer.spoiledUnits} {t.common_units}
                    </span>
                  )}
              </div>
              <div className="text-xs text-textSecondary mt-0.5">
                {selectedOffer.owner?.name ?? '—'} ·{' '}
                {selectedOffer.firm.status === 'active'
                  ? `${formatUzs(selectedOffer.effectivePrice, lang)} · ${t.game_stock_left}: ${selectedOffer.stock} / ${selectedOffer.firm.capacity}`
                  : t.drawer_status_bankrupt}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMapFirmId(null)}
              className="touch-target px-2.5 rounded-lg border border-border bg-surface text-xs"
            >
              {t.common_close}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {!selectedOffer.isOwn && (
              <>
                <button
                  type="button"
                  disabled={
                    gameState.phase !== 'consumer' ||
                    selectedOffer.firm.status !== 'active' ||
                    selectedOffer.stock <= 0
                  }
                  onClick={() => onSelectFirm(selectedOffer.firm.id, 'buy')}
                  className="touch-target px-3 rounded-xl bg-accent text-accentText text-xs font-semibold disabled:opacity-40"
                >
                  {t.game_buy_btn}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectFirm(selectedOffer.firm.id, 'chat')}
                  className="touch-target px-3 rounded-xl border border-border bg-surface text-xs font-semibold hover:border-accent"
                >
                  {t.drawer_act_chat}
                </button>
                <button
                  type="button"
                  disabled={selectedOffer.firm.status !== 'active'}
                  onClick={() => onSelectFirm(selectedOffer.firm.id, 'musharaka')}
                  className="touch-target px-3 rounded-xl border border-border bg-surface text-xs font-semibold hover:border-accent disabled:opacity-40"
                >
                  {t.game_map_deal_btn}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onSelectFirm(selectedOffer.firm.id, 'buy')}
              className={`touch-target px-3 rounded-xl border border-accent text-accent text-xs font-semibold hover:bg-surface ${
                selectedOffer.isOwn ? 'col-span-2 sm:col-span-4' : ''
              }`}
            >
              {t.game_map_open_card}
            </button>
          </div>
        </div>
      )}

      {/* Recent City Events */}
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
