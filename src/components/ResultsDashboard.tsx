import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  GitCompareArrows,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ComparisonSnapshot,
  EditImpactExplanation,
  SavedScenario,
  SimulationInputs,
  SimulationSummary,
} from '../engine/types';
import { formatCurrency, formatPercent, RevenueChart, RiskChart } from './Charts';

interface ResultsDashboardProps {
  summary: SimulationSummary;
  baselineSnapshot: ComparisonSnapshot | null;
  editExplanation: EditImpactExplanation | null;
  isRecalculating: boolean;
  hasValidationErrors: boolean;
  savedScenarios: SavedScenario[];
  onSaveScenario: (name: string) => void;
  onLoadScenario: (scenario: SavedScenario) => void;
  onDeleteScenario: (id: string) => void;
  onResetDefaults: () => void;
}

const FIELD_LABELS: Array<{
  key: keyof SimulationInputs;
  label: string;
  format: (v: unknown) => string;
}> = [
  { key: 'roomPrice', label: 'Room price', format: (v) => `$${v}` },
  { key: 'physicalRooms', label: 'Physical rooms', format: (v) => `${v}` },
  {
    key: 'candidateCaps',
    label: 'Candidate caps',
    format: (v) => (Array.isArray(v) ? v.join(', ') : String(v)),
  },
  { key: 'analysisDays', label: 'Analysis period', format: (v) => `${v} nights` },
  { key: 'trials', label: 'Trial count', format: (v) => `${v}` },
  { key: 'startingWeekday', label: 'Starting weekday', format: (v) => String(v) },
  {
    key: 'weekendDays',
    label: 'Weekend nights',
    format: (v) => (Array.isArray(v) ? v.join(', ') : String(v)),
  },
  { key: 'weekdayDemandMean', label: 'Weekday demand', format: (v) => `${v}` },
  { key: 'weekendDemandMean', label: 'Weekend demand', format: (v) => `${v}` },
  { key: 'demandStdDev', label: 'Demand std dev', format: (v) => `${v}` },
  {
    key: 'cancellationRate',
    label: 'Cancellation rate',
    format: (v) => `${(Number(v) * 100).toFixed(1)}%`,
  },
  {
    key: 'resaleProbability',
    label: 'Resale probability',
    format: (v) => `${(Number(v) * 100).toFixed(1)}%`,
  },
  {
    key: 'noShowRate',
    label: 'No-show rate',
    format: (v) => `${(Number(v) * 100).toFixed(1)}%`,
  },
  { key: 'housekeepingCost', label: 'Housekeeping cost', format: (v) => `$${v}` },
  { key: 'partnerRoomCost', label: 'Partner hotel cost', format: (v) => `$${v}` },
  { key: 'transportCompensation', label: 'Transport & comp.', format: (v) => `$${v}` },
  { key: 'walkThreshold', label: 'Walk threshold', format: (v) => `>${v} walks` },
  {
    key: 'riskTolerance',
    label: 'Risk tolerance',
    format: (v) => `${(Number(v) * 100).toFixed(1)}%`,
  },
  {
    key: 'riskMeasure',
    label: 'Risk measure',
    format: (v) => (v === 'period' ? 'Period breach' : 'Individual night'),
  },
  {
    key: 'downsidePercentile',
    label: 'Downside percentile',
    format: (v) => `${Math.round(Number(v) * 100)}th`,
  },
  {
    key: 'confidenceLevel',
    label: 'Confidence level',
    format: (v) => `${(Number(v) * 100).toFixed(1)}%`,
  },
  {
    key: 'priceElasticityEnabled',
    label: 'Price-demand elasticity',
    format: (v) => (v ? 'Enabled' : 'Off'),
  },
  {
    key: 'disruptionEnabled',
    label: 'Correlated disruption',
    format: (v) => (v ? 'Enabled' : 'Off'),
  },
  {
    key: 'lowerWalkMultiplier',
    label: 'Lower walk multiplier',
    format: (v) => `${(Number(v) * 100).toFixed(0)}%`,
  },
  {
    key: 'higherWalkMultiplier',
    label: 'Higher walk multiplier',
    format: (v) => `${(Number(v) * 100).toFixed(0)}%`,
  },
  { key: 'priceElasticity', label: 'Elasticity (ε)', format: (v) => `${v}` },
  { key: 'referencePrice', label: 'Reference price', format: (v) => `$${v}` },
  {
    key: 'disruptionProbability',
    label: 'Disruption probability',
    format: (v) => `${(Number(v) * 100).toFixed(1)}%`,
  },
  { key: 'disruptionStartNight', label: 'Disruption start night', format: (v) => `${v}` },
  { key: 'disruptionEndNight', label: 'Disruption end night', format: (v) => `${v}` },
  {
    key: 'disruptionNoShowRate',
    label: 'Disruption no-show rate',
    format: (v) => `${(Number(v) * 100).toFixed(1)}%`,
  },
  {
    key: 'disruptionPartnerCostMultiplier',
    label: 'Disruption partner multiplier',
    format: (v) => `${(Number(v) * 100).toFixed(0)}%`,
  },
  {
    key: 'seed',
    label: 'Random seed',
    format: (v) => `${v}`,
  },
];

function valuesDiffer(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.join(',') !== b.join(',');
  }
  return a !== b;
}

export const ResultsDashboard: React.FC<ResultsDashboardProps> = ({
  summary,
  baselineSnapshot,
  editExplanation,
  isRecalculating,
  hasValidationErrors,
  savedScenarios,
  onSaveScenario,
  onLoadScenario,
  onDeleteScenario,
  onResetDefaults,
}) => {
  const [showCompare, setShowCompare] = useState(false);
  const [savingOpen, setSavingOpen] = useState(false);
  const [scenarioName, setScenarioName] = useState('');

  const { inputs, policies, recommendedCap, drawMetadata } = summary;
  const recommendedPolicy =
    recommendedCap !== null ? policies.find((p) => p.cap === recommendedCap) ?? null : null;
  const statusQuoPolicy = policies.find((p) => p.isStatusQuo) ?? policies[0];

  const downsidePctLabel = `${Math.round(inputs.downsidePercentile * 100)}th`;
  const ciPctLabel = `${Math.round(inputs.confidenceLevel * 100)}%`;

  // Check if any policy's Wilson interval crosses the tolerance
  const crossingPolicies = policies.filter((p) => p.wilsonInterval.crossesTolerance);

  const decisionRuleText =
    inputs.riskMeasure === 'period'
      ? `Choose the highest-earning cap where the chance of at least one night with more than ${
          inputs.walkThreshold
        } guest parties moved to another hotel (walks) is strictly below ${(
          inputs.riskTolerance * 100
        ).toFixed(1)}%.`
      : `Choose the highest-earning cap where the chance of an individual night exceeding ${
          inputs.walkThreshold
        } guest parties moved to another hotel (walks) is strictly below ${(
          inputs.riskTolerance * 100
        ).toFixed(1)}%.`;

  const changedFromBaseline = baselineSnapshot
    ? FIELD_LABELS.filter((item) =>
        valuesDiffer(baselineSnapshot.inputs[item.key], inputs[item.key])
      ).map((item) => ({
        label: item.label,
        before: item.format(baselineSnapshot.inputs[item.key]),
        after: item.format(inputs[item.key]),
      }))
    : [];

  const baselineRec =
    baselineSnapshot && baselineSnapshot.summary.recommendedCap !== null
      ? baselineSnapshot.summary.policies.find(
          (p) => p.cap === baselineSnapshot.summary.recommendedCap
        ) ?? null
      : null;

  const drawsDifferFromBaseline =
    baselineSnapshot !== null &&
    baselineSnapshot.summary.drawMetadata.drawGenerationId !== drawMetadata.drawGenerationId;

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scenarioName.trim();
    if (!trimmed) return;
    onSaveScenario(trimmed);
    setScenarioName('');
    setSavingOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Workspace Action & Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#DFD7C8]">
        <div className="text-xs text-[#5B4336] flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            {drawMetadata.source === 'excel'
              ? `Using original Excel draws (${drawMetadata.excelFileName})`
              : drawMetadata.source === 'excel-extended'
              ? `Excel draws + seeded extension (${drawMetadata.excelTrials}×${drawMetadata.excelDays} original)`
              : `Independent simulation · Seed ${drawMetadata.seed}`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {inputs.trials.toLocaleString()} periods × {inputs.analysisDays} nights
          </span>
          {isRecalculating && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#163628]" aria-live="polite">
                Recalculating…
              </span>
            </>
          )}
          {hasValidationErrors && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#B91C1C]">
                Showing last valid result while inputs are corrected
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCompare((v) => !v)}
            aria-expanded={showCompare}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showCompare
                ? 'bg-[#163628] text-white border-[#163628]'
                : 'bg-white text-[#2E1E17] border-[#D7CCB8] hover:border-[#163628]'
            }`}
          >
            <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" />
            Compare with baseline
          </button>

          <button
            type="button"
            onClick={() => setSavingOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D7CCB8] bg-white text-[#2E1E17] hover:border-[#163628] whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            Save as custom scenario
          </button>

          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D7CCB8] bg-white text-[#5B4336] hover:text-[#163628] hover:border-[#163628] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset to workbook defaults
          </button>
        </div>
      </div>

      {/* Inline Save Custom Scenario Form */}
      {savingOpen && (
        <form
          onSubmit={handleSaveSubmit}
          className="bg-white border border-[#DFD7C8] rounded-lg p-3.5 flex flex-wrap items-center gap-3"
        >
          <label htmlFor="save-scenario-name" className="text-xs font-medium text-[#2E1E17]">
            Scenario name
          </label>
          <input
            id="save-scenario-name"
            type="text"
            placeholder="e.g. High ADR + Tight Limit"
            value={scenarioName}
            onChange={(e) => setScenarioName(e.target.value)}
            className="flex-1 min-w-[200px] rounded-md border border-[#D7CCB8] bg-[#FAF7F2] px-3 py-1.5 text-xs text-[#2E1E17] focus:outline-none focus:ring-2 focus:ring-[#163628]/30"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#163628] text-white hover:bg-[#1F4A37] whitespace-nowrap shrink-0"
          >
            Save scenario
          </button>
          <button
            type="button"
            onClick={() => setSavingOpen(false)}
            className="px-2.5 py-1.5 text-xs text-[#735B4E] hover:text-[#2E1E17]"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Saved Custom Scenarios Strip */}
      {savedScenarios.length > 0 && (
        <div className="bg-white border border-[#DFD7C8] rounded-lg p-3.5 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#5B4336] mr-1">Saved scenarios:</span>
          {savedScenarios.map((sc) => (
            <div
              key={sc.id}
              className="inline-flex items-center border border-[#D7CCB8] rounded-md bg-[#FAF7F2] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => onLoadScenario(sc)}
                className="px-2.5 py-1 text-xs font-medium text-[#2E1E17] hover:bg-[#EAE3D5] transition-colors"
              >
                {sc.name}
              </button>
              <button
                type="button"
                onClick={() => onDeleteScenario(sc.id)}
                aria-label={`Delete saved scenario ${sc.name}`}
                className="px-1.5 py-1 text-[#735B4E] hover:text-[#B91C1C] border-l border-[#D7CCB8]"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DFD7C8] rounded-lg p-4 space-y-1">
          <p className="text-xs text-[#735B4E]">Recommended booking cap</p>
          {recommendedPolicy ? (
            <>
              <p className="font-display text-2xl font-semibold text-[#163628] tabular-nums">
                {recommendedPolicy.cap} rooms
              </p>
              <p className="text-xs text-[#5B4336] tabular-nums">
                +{recommendedPolicy.cap - inputs.physicalRooms} above physical capacity (
                {inputs.physicalRooms})
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-lg font-semibold text-[#B91C1C]">
                No cap meets this risk limit
              </p>
              <p className="text-xs text-[#5B4336]">
                Every candidate policy equals or exceeds {(inputs.riskTolerance * 100).toFixed(1)}%
              </p>
            </>
          )}
        </div>

        <div className="bg-white border border-[#DFD7C8] rounded-lg p-4 space-y-1">
          <p className="text-xs text-[#735B4E]">Expected {inputs.analysisDays}-night net revenue</p>
          <p className="font-display text-2xl font-semibold text-[#2E1E17] tabular-nums">
            {recommendedPolicy
              ? formatCurrency(recommendedPolicy.meanRevenue)
              : formatCurrency(statusQuoPolicy.meanRevenue)}
          </p>
          <p className="text-xs text-[#5B4336] tabular-nums">
            {recommendedPolicy
              ? `${downsidePctLabel} percentile: ${formatCurrency(recommendedPolicy.downsideRevenue)}`
              : `Status quo (${statusQuoPolicy.cap}) shown`}
          </p>
        </div>

        <div className="bg-white border border-[#DFD7C8] rounded-lg p-4 space-y-1">
          <p className="text-xs text-[#735B4E]">Gain over status quo ({inputs.physicalRooms})</p>
          <p className="font-display text-2xl font-semibold text-[#163628] tabular-nums">
            {recommendedPolicy
              ? `${recommendedPolicy.gainVsStatusQuo >= 0 ? '+' : ''}${formatCurrency(
                  recommendedPolicy.gainVsStatusQuo
                )}`
              : '—'}
          </p>
          <p className="text-xs text-[#5B4336] tabular-nums">
            Status quo mean: {formatCurrency(statusQuoPolicy.meanRevenue)}
          </p>
        </div>

        <div className="bg-white border border-[#DFD7C8] rounded-lg p-4 space-y-1">
          <p className="text-xs text-[#735B4E]">
            Active breach risk ({inputs.riskMeasure === 'period' ? 'period' : 'per night'})
          </p>
          <p className="font-display text-2xl font-semibold text-[#2E1E17] tabular-nums">
            {recommendedPolicy
              ? formatPercent(recommendedPolicy.activeRiskValue, 2)
              : formatPercent(statusQuoPolicy.activeRiskValue, 2)}
          </p>
          <p className="text-xs text-[#5B4336] tabular-nums">
            {recommendedPolicy && inputs.riskMeasure === 'period'
              ? `${ciPctLabel} Wilson CI: ${formatPercent(
                  recommendedPolicy.wilsonInterval.lower,
                  1
                )}–${formatPercent(recommendedPolicy.wilsonInterval.upper, 1)}`
              : `Limit strictly < ${(inputs.riskTolerance * 100).toFixed(1)}%`}
          </p>
        </div>
      </div>

      {/* Decision Rule + Wilson Precision Note + Edit Explanation */}
      <div className="bg-white border border-[#DFD7C8] rounded-lg p-4 sm:p-5 space-y-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#735B4E]">
            Active Decision Rule
          </p>
          <p className="text-sm text-[#2E1E17] leading-relaxed">{decisionRuleText}</p>
          <p className="text-xs text-[#735B4E]">
            The {downsidePctLabel} percentile is the revenue level that roughly{' '}
            {Math.round(inputs.downsidePercentile * 100)}% of simulated {inputs.analysisDays}-night
            periods fall below.
          </p>
        </div>

        {inputs.priceElasticityEnabled && (
          <div className="pt-2 border-t border-[#EAE3D5] text-xs text-[#163628] tabular-nums">
            <strong>Price-demand extension active:</strong> Demand multiplier is{' '}
            {summary.demandMultiplier.toFixed(4)}× relative to ${inputs.referencePrice} reference
            price (effective means: {summary.effectiveWeekdayMean.toFixed(1)} weekday /{' '}
            {summary.effectiveWeekendMean.toFixed(1)} weekend).
          </div>
        )}

        {crossingPolicies.length > 0 && inputs.riskMeasure === 'period' && (
          <div className="pt-2 border-t border-[#EAE3D5] flex items-start gap-2 text-xs text-[#7C4A03]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B38B45]" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Precision note:</strong> For{' '}
              {crossingPolicies.map((p) => `cap ${p.cap}`).join(', ')}, the {ciPctLabel} Wilson
              confidence interval crosses the {(inputs.riskTolerance * 100).toFixed(1)}% tolerance
              line. The modeled estimate is close to the limit, so true breach probability could
              sit slightly above or below {(inputs.riskTolerance * 100).toFixed(1)}%.
            </p>
          </div>
        )}

        {editExplanation && (
          <div className="pt-2 border-t border-[#EAE3D5] space-y-1.5 text-xs">
            <p className="font-semibold text-[#163628]">Latest edit impact</p>
            <p className="text-[#2E1E17] leading-relaxed">{editExplanation.summary}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#5B4336]">
              {editExplanation.affectedAreas.length > 0 && (
                <span>
                  <strong>Updated:</strong> {editExplanation.affectedAreas.join(', ')}
                </span>
              )}
              {editExplanation.unchangedAreas.length > 0 && (
                <span>
                  <strong>Held fixed:</strong> {editExplanation.unchangedAreas.join(', ')}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Baseline Comparison Drawer */}
      {showCompare && baselineSnapshot && (
        <section
          aria-label="Comparison with baseline"
          className="bg-white border border-[#DFD7C8] rounded-lg p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-[#163628]">
                Compare Current Settings with Baseline
              </h3>
              <p className="text-xs text-[#735B4E]">
                {drawsDifferFromBaseline
                  ? 'Note: Current scenario uses a different random draw set than the baseline snapshot.'
                  : 'Same random draw set used across both scenarios for an apples-to-apples comparison.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="border border-[#EAE3D5] rounded-md p-3.5 bg-[#FAF7F2] space-y-1.5">
              <p className="font-semibold text-[#5B4336]">Baseline</p>
              <p className="tabular-nums">
                Recommended cap:{' '}
                <strong>{baselineSnapshot.summary.recommendedCap ?? 'None feasible'}</strong>
              </p>
              <p className="tabular-nums">
                Expected net revenue:{' '}
                <strong>{baselineRec ? formatCurrency(baselineRec.meanRevenue) : '—'}</strong>
              </p>
              <p className="tabular-nums">
                Active breach risk:{' '}
                <strong>{baselineRec ? formatPercent(baselineRec.activeRiskValue, 2) : '—'}</strong>
              </p>
            </div>

            <div className="border border-[#EAE3D5] rounded-md p-3.5 bg-[#FAF7F2] space-y-1.5">
              <p className="font-semibold text-[#163628]">Current Scenario</p>
              <p className="tabular-nums">
                Recommended cap:{' '}
                <strong>{recommendedCap ?? 'No cap meets this risk limit'}</strong>
              </p>
              <p className="tabular-nums">
                Expected net revenue:{' '}
                <strong>
                  {recommendedPolicy ? formatCurrency(recommendedPolicy.meanRevenue) : '—'}
                </strong>
              </p>
              <p className="tabular-nums">
                Active breach risk:{' '}
                <strong>
                  {recommendedPolicy
                    ? formatPercent(recommendedPolicy.activeRiskValue, 2)
                    : '—'}
                </strong>
              </p>
            </div>
          </div>

          {changedFromBaseline.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EAE3D5] text-left text-[#735B4E]">
                    <th className="py-1.5 pr-4 font-medium">Changed Input</th>
                    <th className="py-1.5 pr-4 font-medium">Baseline</th>
                    <th className="py-1.5 font-medium">Current</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0] tabular-nums">
                  {changedFromBaseline.map((row) => (
                    <tr key={row.label}>
                      <td className="py-1.5 pr-4 font-medium text-[#2E1E17]">{row.label}</td>
                      <td className="py-1.5 pr-4 font-mono text-[#5B4336]">{row.before}</td>
                      <td className="py-1.5 font-mono font-semibold text-[#163628]">{row.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#735B4E]">
              All model inputs match the baseline scenario.
            </p>
          )}
        </section>
      )}

      {/* Policy Comparison Table */}
      <section className="bg-white border border-[#DFD7C8] rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#EAE3D5] flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#163628]">
              Policy Comparison Table
            </h3>
            <p className="text-xs text-[#735B4E]">
              Every candidate booking cap evaluated on identical random draws.
            </p>
          </div>
          <span className="text-xs text-[#735B4E] tabular-nums">
            Margin/room: {formatCurrency(inputs.roomPrice - inputs.housekeepingCost)} · Walk cost:{' '}
            {formatCurrency(inputs.partnerRoomCost + inputs.transportCompensation)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#DFD7C8] text-[#5B4336]">
                <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">
                  Booking Cap
                </th>
                <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">
                  Qualification
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Mean Net Rev
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Median Net Rev
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  {downsidePctLabel} Pct Rev
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Gain vs. {inputs.physicalRooms}
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Mean Walks
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Period Risk ({ciPctLabel} CI)
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Night Risk
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE3D5] tabular-nums">
              {policies.map((p) => {
                const rowBg = p.isRecommended
                  ? 'bg-[#163628]/[0.06]'
                  : !p.isFeasible
                  ? 'bg-[#FAF7F2]/60'
                  : 'hover:bg-[#FAF7F2]';

                return (
                  <tr key={p.cap} className={rowBg}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#2E1E17] whitespace-nowrap">
                      {p.cap}
                      {p.isStatusQuo && (
                        <span className="ml-1.5 font-sans text-[11px] font-normal text-[#735B4E]">
                          · Status quo
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {p.isRecommended ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#163628]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Recommended
                        </span>
                      ) : p.isFeasible ? (
                        <span className="inline-flex items-center gap-1 text-[#2A6048]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Feasible
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#B91C1C]">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Exceeds risk limit
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono font-medium text-[#2E1E17]">
                      {formatCurrency(p.meanRevenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#5B4336]">
                      {formatCurrency(p.medianRevenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#5B4336]">
                      {formatCurrency(p.downsideRevenue)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-medium ${
                        p.gainVsStatusQuo > 0
                          ? 'text-[#163628]'
                          : p.gainVsStatusQuo < 0
                          ? 'text-[#B91C1C]'
                          : 'text-[#735B4E]'
                      }`}
                    >
                      {p.gainVsStatusQuo > 0 ? '+' : ''}
                      {formatCurrency(p.gainVsStatusQuo)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#2E1E17]">
                      {p.meanWalks.toFixed(2)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono whitespace-nowrap ${
                        inputs.riskMeasure === 'period' && !p.isFeasible
                          ? 'text-[#B91C1C] font-semibold'
                          : 'text-[#2E1E17]'
                      }`}
                    >
                      {formatPercent(p.periodBreachRisk, 2)}{' '}
                      <span className="text-[11px] text-[#735B4E] font-normal">
                        ({formatPercent(p.wilsonInterval.lower, 1)}–
                        {formatPercent(p.wilsonInterval.upper, 1)})
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono ${
                        inputs.riskMeasure === 'night' && !p.isFeasible
                          ? 'text-[#B91C1C] font-semibold'
                          : 'text-[#2E1E17]'
                      }`}
                    >
                      {formatPercent(p.nightBreachRisk, 2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Revenue and Risk Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <RevenueChart policies={policies} downsidePercentile={inputs.downsidePercentile} />
        <RiskChart
          policies={policies}
          riskMeasure={inputs.riskMeasure}
          riskTolerance={inputs.riskTolerance}
          confidenceLevel={inputs.confidenceLevel}
        />
      </div>
    </div>
  );
};
