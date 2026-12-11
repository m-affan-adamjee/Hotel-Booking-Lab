import React from 'react';
import { ArrowRight, Play, RotateCcw } from 'lucide-react';
import { BASELINE_INPUTS } from '../engine/presets';
import { ComparisonSnapshot, SimulationInputs, SimulationSummary } from '../engine/types';
import { formatCurrency, formatPercent } from './Charts';

export interface DemoScenario {
  id: string;
  title: string;
  changeLabel: string;
  explanation: string;
  heldFixedNote: string;
  buildInputs: (base: SimulationInputs) => SimulationInputs;
}

export const QUICK_DEMOS: DemoScenario[] = [
  {
    id: 'tighten-risk',
    title: '1. Tighten the risk limit',
    changeLabel: 'Risk tolerance: 10% → 5%',
    explanation:
      'Lower the maximum acceptable period breach probability from 10% to 5% while keeping every operational assumption and random draw unchanged.',
    heldFixedNote:
      'Simulated walk counts and net revenues for every cap remain identical; only the qualification cutoff moves, shifting the winner from a riskier cap to a safer one.',
    buildInputs: (base) => ({
      ...base,
      candidateCaps: [...base.candidateCaps],
      weekendDays: [...base.weekendDays],
      riskTolerance: 0.05,
    }),
  },
  {
    id: 'raise-price',
    title: '2. Raise the room price',
    changeLabel: 'Room price: $262 → $290',
    explanation:
      'Increase the nightly room rate from $262 to $290 with price-demand sensitivity turned off (matching the workbook pricing model).',
    heldFixedNote:
      'Booking requests, arrivals, walks, and breach probabilities stay completely fixed while net revenue rises across every policy cap.',
    buildInputs: (base) => ({
      ...base,
      candidateCaps: [...base.candidateCaps],
      weekendDays: [...base.weekendDays],
      roomPrice: 290,
      priceElasticityEnabled: false,
    }),
  },
  {
    id: 'lower-noshow',
    title: '3. Fewer guests skip their booking',
    changeLabel: 'Same-day no-show rate: 7% → 3%',
    explanation:
      'Cut same-day no-shows from 7% to 3%, meaning far more confirmed guests actually arrive at the front desk.',
    heldFixedNote:
      'With fewer no-shows cushioning overbooking, walk counts surge at higher caps—highlight how the 160 cap’s breach risk jumps while a lower cap becomes optimal.',
    buildInputs: (base) => ({
      ...base,
      candidateCaps: [...base.candidateCaps],
      weekendDays: [...base.weekendDays],
      noShowRate: 0.03,
    }),
  },
  {
    id: 'strict-breach',
    title: '4. Change what counts as a breach',
    changeLabel: 'Walk threshold: 3 → 2 walks/night',
    explanation:
      'Redefine a breach night from more than 3 walks to more than 2 walks (so nights with exactly 3 walks now trigger a breach).',
    heldFixedNote:
      'Every simulated arrival, walk count, and dollar of net revenue stays unchanged; reclassifying nights with 3 walks increases breach risk estimates.',
    buildInputs: (base) => ({
      ...base,
      candidateCaps: [...base.candidateCaps],
      weekendDays: [...base.weekendDays],
      walkThreshold: 2,
    }),
  },
];

interface QuickDemosProps {
  activeDemoId: string | null;
  currentSummary: SimulationSummary;
  baselineSnapshot: ComparisonSnapshot | null;
  onRunDemo: (demo: DemoScenario) => void;
  onResetBaseline: () => void;
}

export const QuickDemos: React.FC<QuickDemosProps> = ({
  activeDemoId,
  currentSummary,
  baselineSnapshot,
  onRunDemo,
  onResetBaseline,
}) => {
  const baseSummary = baselineSnapshot?.summary ?? null;
  const baseCap160 = baseSummary?.policies.find((p) => p.cap === 160);
  const currCap160 = currentSummary.policies.find((p) => p.cap === 160);
  const baseRec =
    baseSummary && baseSummary.recommendedCap !== null
      ? baseSummary.policies.find((p) => p.cap === baseSummary.recommendedCap)
      : null;
  const currRec =
    currentSummary.recommendedCap !== null
      ? currentSummary.policies.find((p) => p.cap === currentSummary.recommendedCap)
      : null;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#DFD7C8] rounded-lg p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-[#163628]">
            MBA Classroom Quick Demos
          </h2>
          <p className="text-xs text-[#5B4336]">
            Each demonstration starts from the original workbook baseline ({BASELINE_INPUTS.roomPrice}{' '}
            ADR, {BASELINE_INPUTS.noShowRate * 100}% no-show, {BASELINE_INPUTS.walkThreshold} walk
            limit, {BASELINE_INPUTS.riskTolerance * 100}% tolerance) using the same random draws.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetBaseline}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#D7CCB8] bg-[#FAF7F2] text-[#2E1E17] hover:border-[#163628] whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset to baseline
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {QUICK_DEMOS.map((demo) => {
          const isActive = activeDemoId === demo.id;
          return (
            <article
              key={demo.id}
              className={`bg-white rounded-lg border p-5 flex flex-col justify-between space-y-4 ${
                isActive ? 'border-[#163628] ring-1 ring-[#163628]/20' : 'border-[#DFD7C8]'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-[#163628]">
                    {demo.title}
                  </h3>
                  {isActive && (
                    <span className="text-[11px] font-semibold text-[#163628]">Active demo</span>
                  )}
                </div>
                <p className="font-mono text-xs font-medium text-[#997437]">{demo.changeLabel}</p>
                <p className="text-xs text-[#2E1E17] leading-relaxed">{demo.explanation}</p>
                <p className="text-xs text-[#5B4336] leading-relaxed pt-1 border-t border-[#EAE3D5]">
                  {demo.heldFixedNote}
                </p>
              </div>

              {isActive && baseSummary && (
                <div className="bg-[#FAF7F2] border border-[#E8E0D1] rounded-md p-3 space-y-2 text-xs tabular-nums">
                  <p className="font-semibold text-[#163628]">Live Before vs. After</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[#735B4E] block">Recommended cap</span>
                      <span className="font-mono font-semibold text-[#2E1E17]">
                        {baseSummary.recommendedCap ?? 'None'} →{' '}
                        {currentSummary.recommendedCap ?? 'None'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#735B4E] block">Winner expected rev</span>
                      <span className="font-mono font-semibold text-[#2E1E17]">
                        {baseRec ? formatCurrency(baseRec.meanRevenue) : '—'} →{' '}
                        {currRec ? formatCurrency(currRec.meanRevenue) : '—'}
                      </span>
                    </div>
                    {baseCap160 && currCap160 && (
                      <>
                        <div>
                          <span className="text-[#735B4E] block">Cap 160 period risk</span>
                          <span className="font-mono font-semibold text-[#2E1E17]">
                            {formatPercent(baseCap160.periodBreachRisk, 2)} →{' '}
                            {formatPercent(currCap160.periodBreachRisk, 2)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#735B4E] block">Cap 160 mean rev</span>
                          <span className="font-mono font-semibold text-[#2E1E17]">
                            {formatCurrency(baseCap160.meanRevenue)} →{' '}
                            {formatCurrency(currCap160.meanRevenue)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onRunDemo(demo)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#163628] text-white hover:bg-[#1F4A37] transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  {isActive ? 'Re-apply from baseline' : 'Apply demo from baseline'}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {isActive && (
                  <button
                    type="button"
                    onClick={onResetBaseline}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#D7CCB8] bg-white text-[#2E1E17] hover:border-[#163628] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
