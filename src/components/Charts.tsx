import React from 'react';
import { PolicyAggregateResult, RiskMeasure } from '../engine/types';

interface RevenueChartProps {
  policies: PolicyAggregateResult[];
  downsidePercentile: number;
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPercent(value: number, digits = 2): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export const RevenueChart: React.FC<RevenueChartProps> = ({
  policies,
  downsidePercentile,
}) => {
  if (policies.length === 0) return null;

  const pctLabel = `${Math.round(downsidePercentile * 100)}th pct`;
  const values = policies.flatMap((p) => [p.meanRevenue, p.downsideRevenue]);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const padding = Math.max((rawMax - rawMin) * 0.25, 15000);
  const domainMin = Math.max(0, Math.floor((rawMin - padding) / 10000) * 10000);
  const domainMax = Math.ceil((rawMax + padding * 0.45) / 10000) * 10000;
  const span = Math.max(domainMax - domainMin, 1);

  const width = 520;
  const height = 270;
  const padL = 68;
  const padR = 20;
  const padT = 26;
  const padB = 48;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const step = plotW / policies.length;
  const barW = Math.min(48, step * 0.56);

  const yFor = (v: number) => padT + plotH - ((v - domainMin) / span) * plotH;

  const ticks = 4;
  const yTicks = Array.from({ length: ticks + 1 }, (_, i) => domainMin + (span * i) / ticks);

  return (
    <figure className="bg-white border border-[#DFD7C8] rounded-lg p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-[#163628]">
            Expected &amp; Downside Net Revenue by Cap
          </h3>
          <p className="text-xs text-[#735B4E]">
            Bars show mean net revenue; brass markers show the {pctLabel} downside floor.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#5B4336]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#163628]" aria-hidden="true" />
            Recommended
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#2A6048]/65" aria-hidden="true" />
            Feasible
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B91C1C]/45" aria-hidden="true" />
            Exceeds limit
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[360px]"
          role="img"
          aria-label={`Net revenue chart comparing booking caps ${policies
            .map(
              (p) =>
                `${p.cap}: mean ${formatCurrency(p.meanRevenue)}, ${pctLabel} ${formatCurrency(
                  p.downsideRevenue
                )} (${p.isRecommended ? 'Recommended' : p.isFeasible ? 'Feasible' : 'Infeasible'})`
            )
            .join('; ')}`}
        >
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  x2={width - padR}
                  y1={y}
                  y2={y}
                  stroke="#EAE3D5"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#735B4E] text-[10px] font-mono tabular-nums"
                >
                  ${Math.round(tick / 1000)}k
                </text>
              </g>
            );
          })}

          {policies.map((p, idx) => {
            const cx = padL + step * idx + step / 2;
            const x = cx - barW / 2;
            const yMean = yFor(p.meanRevenue);
            const yDownside = yFor(p.downsideRevenue);
            const barH = Math.max(2, padT + plotH - yMean);

            const fill = p.isRecommended
              ? '#163628'
              : p.isFeasible
              ? '#4A7C64'
              : '#CFA3A3';

            return (
              <g key={p.cap}>
                <rect
                  x={x}
                  y={yMean}
                  width={barW}
                  height={barH}
                  rx={3}
                  fill={fill}
                />
                {/* Downside percentile marker */}
                <line
                  x1={cx}
                  x2={cx}
                  y1={yMean}
                  y2={yDownside}
                  stroke="#B38B45"
                  strokeWidth={2}
                />
                <line
                  x1={cx - 8}
                  x2={cx + 8}
                  y1={yDownside}
                  y2={yDownside}
                  stroke="#B38B45"
                  strokeWidth={2.5}
                />
                <text
                  x={cx}
                  y={yMean - 7}
                  textAnchor="middle"
                  className="fill-[#2E1E17] text-[10px] font-mono font-medium tabular-nums"
                >
                  ${(p.meanRevenue / 1000).toFixed(1)}k
                </text>
                <text
                  x={cx}
                  y={padT + plotH + 17}
                  textAnchor="middle"
                  className={`text-[11px] font-mono tabular-nums ${
                    p.isRecommended ? 'fill-[#163628] font-semibold' : 'fill-[#2E1E17]'
                  }`}
                >
                  {p.cap}
                </text>
                <text
                  x={cx}
                  y={padT + plotH + 31}
                  textAnchor="middle"
                  className="fill-[#735B4E] text-[9.5px]"
                >
                  {p.isRecommended
                    ? 'Best'
                    : p.isStatusQuo
                    ? 'Status quo'
                    : p.isFeasible
                    ? 'Qualifies'
                    : 'Fails limit'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
};

interface RiskChartProps {
  policies: PolicyAggregateResult[];
  riskMeasure: RiskMeasure;
  riskTolerance: number;
  confidenceLevel: number;
}

export const RiskChart: React.FC<RiskChartProps> = ({
  policies,
  riskMeasure,
  riskTolerance,
  confidenceLevel,
}) => {
  if (policies.length === 0) return null;

  const activeValues = policies.map((p) => p.activeRiskValue);
  const ciUppers =
    riskMeasure === 'period' ? policies.map((p) => p.wilsonInterval.upper) : activeValues;
  const maxVal = Math.max(riskTolerance * 1.4, ...activeValues, ...ciUppers, 0.15);
  const yMax = Math.min(1, Math.ceil(maxVal * 10) / 10);

  const width = 520;
  const height = 270;
  const padL = 56;
  const padR = 24;
  const padT = 26;
  const padB = 48;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const step = plotW / policies.length;
  const barW = Math.min(48, step * 0.56);
  const yFor = (v: number) => padT + plotH - (Math.min(v, yMax) / yMax) * plotH;
  const tolY = yFor(riskTolerance);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => yMax * f);

  return (
    <figure className="bg-white border border-[#DFD7C8] rounded-lg p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-[#163628]">
            {riskMeasure === 'period' ? 'Period Breach Risk' : 'Individual-Night Breach Risk'} vs.
            Tolerance
          </h3>
          <p className="text-xs text-[#735B4E]">
            {riskMeasure === 'period'
              ? `Bars show share of trials breaching; whiskers show ${Math.round(
                  confidenceLevel * 100
                )}% Wilson interval.`
              : 'Bars show share of all simulated nights exceeding the walk threshold.'}
          </p>
        </div>
        <span className="text-[11px] font-medium text-[#B91C1C] tabular-nums">
          Dashed line: {(riskTolerance * 100).toFixed(1)}% max limit
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[360px]"
          role="img"
          aria-label={`Breach risk chart against ${(riskTolerance * 100).toFixed(
            1
          )}% tolerance: ${policies
            .map(
              (p) =>
                `Cap ${p.cap}: ${(p.activeRiskValue * 100).toFixed(2)}% (${
                  p.isFeasible ? 'Below limit' : 'Exceeds limit'
                })`
            )
            .join('; ')}`}
        >
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  x2={width - padR}
                  y1={y}
                  y2={y}
                  stroke="#EAE3D5"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#735B4E] text-[10px] font-mono tabular-nums"
                >
                  {(tick * 100).toFixed(0)}%
                </text>
              </g>
            );
          })}

          {policies.map((p, idx) => {
            const cx = padL + step * idx + step / 2;
            const x = cx - barW / 2;
            const yVal = yFor(p.activeRiskValue);
            const barH = Math.max(2, padT + plotH - yVal);
            const fill = p.isRecommended
              ? '#163628'
              : p.isFeasible
              ? '#4A7C64'
              : '#B91C1C';

            const ciLoY = yFor(p.wilsonInterval.lower);
            const ciHiY = yFor(p.wilsonInterval.upper);

            return (
              <g key={p.cap}>
                <rect
                  x={x}
                  y={yVal}
                  width={barW}
                  height={barH}
                  rx={3}
                  fill={fill}
                  fillOpacity={p.isFeasible ? 0.9 : 0.72}
                />
                {riskMeasure === 'period' && (
                  <g>
                    <line
                      x1={cx}
                      x2={cx}
                      y1={ciHiY}
                      y2={ciLoY}
                      stroke="#2E1E17"
                      strokeWidth={1.5}
                    />
                    <line
                      x1={cx - 5}
                      x2={cx + 5}
                      y1={ciHiY}
                      y2={ciHiY}
                      stroke="#2E1E17"
                      strokeWidth={1.5}
                    />
                    <line
                      x1={cx - 5}
                      x2={cx + 5}
                      y1={ciLoY}
                      y2={ciLoY}
                      stroke="#2E1E17"
                      strokeWidth={1.5}
                    />
                  </g>
                )}
                <text
                  x={cx}
                  y={(riskMeasure === 'period' ? ciHiY : yVal) - 6}
                  textAnchor="middle"
                  className="fill-[#2E1E17] text-[10px] font-mono font-medium tabular-nums"
                >
                  {(p.activeRiskValue * 100).toFixed(2)}%
                </text>
                <text
                  x={cx}
                  y={padT + plotH + 17}
                  textAnchor="middle"
                  className={`text-[11px] font-mono tabular-nums ${
                    p.isRecommended ? 'fill-[#163628] font-semibold' : 'fill-[#2E1E17]'
                  }`}
                >
                  {p.cap}
                </text>
                <text
                  x={cx}
                  y={padT + plotH + 31}
                  textAnchor="middle"
                  className={`text-[9.5px] ${
                    p.isFeasible ? 'fill-[#163628]' : 'fill-[#B91C1C]'
                  }`}
                >
                  {p.isFeasible ? 'Pass' : 'Fail'}
                </text>
              </g>
            );
          })}

          {/* Risk tolerance threshold line */}
          <line
            x1={padL}
            x2={width - padR}
            y1={tolY}
            y2={tolY}
            stroke="#B91C1C"
            strokeWidth={2}
            strokeDasharray="6 4"
          />
          <text
            x={width - padR - 4}
            y={tolY - 6}
            textAnchor="end"
            className="fill-[#B91C1C] text-[10px] font-semibold tabular-nums"
          >
            Tolerance {(riskTolerance * 100).toFixed(1)}%
          </text>
        </svg>
      </div>
    </figure>
  );
};
