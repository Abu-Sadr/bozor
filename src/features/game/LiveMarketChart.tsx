import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import type { Language } from '../../engine/types';
import { formatUzsCompact } from '../../engine/format';
import { useTranslation } from '../../i18n/useTranslation';

export interface LiveMarketTick {
  timestamp: number;
  demand: number;
  averagePrice: number;
  ownPrice: number;
  shortage: boolean;
}

interface LiveMarketChartProps {
  ticks: LiveMarketTick[];
  lang: Language;
}

function percentageChange(current: number, previous: number): string {
  if (previous <= 0) return '0.0%';
  const change = ((current - previous) / previous) * 100;
  return `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
}

export const LiveMarketChart: React.FC<LiveMarketChartProps> = ({ ticks, lang }) => {
  const { t } = useTranslation();
  // Сравниваем с началом раунда: соседние точки почти всегда одинаковы.
  const previous = ticks.length > 1 ? ticks[0] : null;
  const current = ticks[ticks.length - 1];
  const demandChange = previous && current
    ? current.demand - previous.demand
    : 0;
  const priceChange = previous && current
    ? current.ownPrice - previous.ownPrice
    : 0;

  return (
    <section className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-accent">{t.game_chart_title}</h2>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className={`rounded-lg border px-2 py-1 font-semibold ${demandChange >= 0 ? 'border-success/30 bg-success/10 text-success' : 'border-danger/30 bg-danger/10 text-danger'}`}>
            {percentageChange(current?.demand ?? 0, previous?.demand ?? 0)} {t.game_chart_demand}
          </span>
          <span className={`rounded-lg border px-2 py-1 font-semibold ${priceChange <= 0 ? 'border-success/30 bg-success/10 text-success' : 'border-danger/30 bg-danger/10 text-danger'}`}>
            {percentageChange(current?.ownPrice ?? 0, previous?.ownPrice ?? 0)} {t.game_chart_price}
          </span>
          {current?.shortage && (
            <span className="rounded-lg border border-danger/30 bg-danger/10 px-2 py-1 font-semibold text-danger">
              {t.game_chart_shortage}
            </span>
          )}
        </div>
      </div>
      {ticks.length === 0 ? (
        <p className="py-12 text-center text-xs text-textSecondary">{t.game_chart_waiting}</p>
      ) : (
        <div className="h-56 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <LineChart data={ticks} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
              <XAxis
                dataKey="timestamp"
                tickFormatter={(value: number) => new Date(value).toLocaleTimeString(lang === 'uz' ? 'uz-UZ' : 'ru-RU', {
                  minute: '2-digit',
                  second: '2-digit'
                })}
                minTickGap={24}
                tick={{ fill: 'var(--color-text-secondary)', fontSize: 10 }}
                axisLine={{ stroke: 'var(--color-border)' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="demand"
                width={46}
                tick={{ fill: 'var(--color-text-secondary)', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="price"
                orientation="right"
                width={72}
                tickFormatter={(value: number) => formatUzsCompact(value, lang)}
                tick={{ fill: 'var(--color-text-secondary)', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                labelFormatter={(value) => new Date(Number(value)).toLocaleTimeString(lang === 'uz' ? 'uz-UZ' : 'ru-RU')}
                formatter={(value, name) =>
                  name === t.game_chart_demand
                    ? [`${Math.round(Number(value))} ${t.common_units}`, name]
                    : [formatUzsCompact(Number(value), lang), name]
                }
                contentStyle={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  borderRadius: 12,
                  color: 'var(--color-text-primary)',
                  fontSize: 11
                }}
              />
              <Line
                yAxisId="demand"
                type="monotone"
                dataKey="demand"
                name={t.game_chart_demand}
                stroke={demandChange >= 0 ? 'var(--color-success)' : 'var(--color-danger)'}
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
              <Line
                yAxisId="price"
                type="stepAfter"
                dataKey="averagePrice"
                name={t.game_chart_average_price}
                stroke="var(--color-accent)"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                yAxisId="price"
                type="stepAfter"
                dataKey="ownPrice"
                name={t.game_chart_own_price}
                stroke="var(--color-warning)"
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-textSecondary">
        <span><i className={`mr-1 inline-block h-0.5 w-3 align-middle ${demandChange >= 0 ? 'bg-success' : 'bg-danger'}`} />{t.game_chart_demand}</span>
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-accent align-middle" />{t.game_chart_average_price}</span>
        <span><i className="mr-1 inline-block h-0.5 w-3 bg-warning align-middle" />{t.game_chart_own_price}</span>
      </div>
    </section>
  );
};
