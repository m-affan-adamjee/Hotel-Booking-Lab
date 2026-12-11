import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { buildDrawSet } from '../draws';
import { exportWorkbookToArrayBuffer, parseWorkbookBuffer } from '../excel';
import { critbinom, invNormalCDF, percentileIncSorted, wilsonInterval } from '../math';
import {
  BASELINE_INPUTS,
  detectActivePreset,
  PRESET_DEFINITIONS,
  validateInputs,
} from '../presets';
import { runSimulation, simulateSingleTrial } from '../simulator';
import { DrawSet, SimulationInputs } from '../types';

function makeConstantDrawSet(
  trials: number,
  days: number,
  values: { demandU: number; cancelU: number; resaleU: number; noShowU: number; disruptionU?: number }
): DrawSet {
  const total = trials * days;
  const demandU = new Float64Array(total).fill(values.demandU);
  const cancelU = new Float64Array(total).fill(values.cancelU);
  const resaleU = new Float64Array(total).fill(values.resaleU);
  const noShowU = new Float64Array(total).fill(values.noShowU);
  const disruptionU = new Float64Array(trials).fill(values.disruptionU ?? 0.5);
  return { trials, days, demandU, cancelU, resaleU, noShowU, disruptionU };
}

describe('Mathematical primitives', () => {
  it('computes invNormalCDF accurately at standard quantiles', () => {
    expect(invNormalCDF(0.5)).toBeCloseTo(0, 8);
    expect(invNormalCDF(0.975)).toBeCloseTo(1.95996398, 6);
    expect(invNormalCDF(0.025)).toBeCloseTo(-1.95996398, 6);
    expect(invNormalCDF(0.841344746)).toBeCloseTo(1.0, 5);
  });

  it('matches Excel CRITBINOM for standard and edge-case inputs', () => {
    // Binomial(n=10, p=0.5): P(X<=4)=0.376953125, P(X<=5)=0.623046875
    expect(critbinom(10, 0.5, 0.37)).toBe(4);
    expect(critbinom(10, 0.5, 0.5)).toBe(5);
    expect(critbinom(10, 0.5, 0.63)).toBe(6);

    // Edge cases: 0% and 100% probabilities, n=0
    expect(critbinom(0, 0.5, 0.5)).toBe(0);
    expect(critbinom(150, 0, 0.99)).toBe(0);
    expect(critbinom(150, 1, 0.01)).toBe(150);
    expect(critbinom(150, 1, 0.999)).toBe(150);

    // Large n log-space stability
    expect(critbinom(1200, 0.7, 0.5)).toBe(840);
  });

  it('computes Wilson interval and tolerance crossing', () => {
    const wi = wilsonInterval(90, 1000, 0.95, 0.1);
    expect(wi.lower).toBeCloseTo(0.07377, 4);
    expect(wi.upper).toBeCloseTo(0.10935, 4);
    expect(wi.crossesTolerance).toBe(true);

    const wiSafe = wilsonInterval(28, 1000, 0.95, 0.1);
    expect(wiSafe.upper).toBeLessThan(0.1);
    expect(wiSafe.crossesTolerance).toBe(false);
  });

  it('computes Excel PERCENTILE.INC on sorted arrays', () => {
    const arr = new Float64Array([10, 20, 30, 40, 50]);
    expect(percentileIncSorted(arr, 0)).toBe(10);
    expect(percentileIncSorted(arr, 0.05)).toBeCloseTo(12, 8);
    expect(percentileIncSorted(arr, 0.5)).toBe(30);
    expect(percentileIncSorted(arr, 1)).toBe(50);
  });
});

describe('Validation rules and edge cases', () => {
  it('accepts valid 0% and 100% cancellation and no-show rates', () => {
    const edgeInputs: SimulationInputs = {
      ...BASELINE_INPUTS,
      cancellationRate: 0,
      resaleProbability: 1,
      noShowRate: 0,
      walkThreshold: 0,
    };
    expect(Object.keys(validateInputs(edgeInputs))).toHaveLength(0);

    const fullEdge: SimulationInputs = {
      ...BASELINE_INPUTS,
      cancellationRate: 1,
      resaleProbability: 0,
      noShowRate: 1,
    };
    expect(Object.keys(validateInputs(fullEdge))).toHaveLength(0);
  });

  it('rejects out-of-range probabilities, fractional counts, and invalid disruption windows', () => {
    const invalid: SimulationInputs = {
      ...BASELINE_INPUTS,
      physicalRooms: 150.5,
      cancellationRate: 1.2,
      roomPrice: -10,
      walkThreshold: -1,
      disruptionEnabled: true,
      disruptionStartNight: 25,
      disruptionEndNight: 20,
    };
    const errs = validateInputs(invalid);
    expect(errs.physicalRooms).toBeDefined();
    expect(errs.cancellationRate).toBeDefined();
    expect(errs.roomPrice).toBeDefined();
    expect(errs.walkThreshold).toBeDefined();
    expect(errs.disruptionEndNight).toBeDefined();
  });
});

describe('Simulation logic & acceptance invariants', () => {
  it('guarantees a night with exactly 3 walks is NOT a breach at threshold 3, becomes a breach at threshold 2, and leaves revenue/walks unchanged', () => {
    // Construct deterministic draw set yielding arrivals = 153 -> walks = 3
    // Demand=170 (u=0.5 with mean 170, stdDev 0), cap=160 -> accepted=160, unmet=10
    // Cancel=0, resale=0, noShow=7 -> arrivals=153 -> occupied=150, walks=3
    const inputs3: SimulationInputs = {
      ...BASELINE_INPUTS,
      trials: 10,
      analysisDays: 1,
      candidateCaps: [150, 160],
      weekdayDemandMean: 170,
      weekendDemandMean: 170,
      demandStdDev: 0,
      cancellationRate: 0,
      resaleProbability: 0,
      noShowRate: 7 / 160, // with u=0.5, critbinom(160, 7/160, 0.5) ~ 7
      walkThreshold: 3,
    };

    const ds = makeConstantDrawSet(10, 1, {
      demandU: 0.5,
      cancelU: 0.5,
      resaleU: 0.5,
      noShowU: 0.5,
    });

    const trialDetail = simulateSingleTrial(inputs3, ds, 160, 0);
    expect(trialDetail.nights[0].walks).toBe(3);
    expect(trialDetail.nights[0].isBreach).toBe(false);

    const summary3 = runSimulation(inputs3, ds, {
      source: 'seeded',
      seed: 1,
      drawGenerationId: 1,
      requestedTrials: 10,
      requestedDays: 1,
      extendedBeyondExcel: false,
    });
    const cap160_3 = summary3.policies.find((p) => p.cap === 160)!;
    expect(cap160_3.periodBreachRisk).toBe(0);

    const inputs2: SimulationInputs = { ...inputs3, walkThreshold: 2 };
    const summary2 = runSimulation(inputs2, ds, summary3.drawMetadata);
    const cap160_2 = summary2.policies.find((p) => p.cap === 160)!;
    expect(cap160_2.periodBreachRisk).toBe(1);
    expect(cap160_2.meanWalks).toBe(cap160_3.meanWalks);
    expect(cap160_2.meanRevenue).toBe(cap160_3.meanRevenue);
  });

  it('treats a policy at exact risk tolerance as infeasible and shows null when no policy qualifies', () => {
    const ds = makeConstantDrawSet(10, 1, {
      demandU: 0.5,
      cancelU: 0,
      resaleU: 0,
      noShowU: 0,
    });
    // Force 1 out of 10 trials to breach (10.00% exactly)
    // With demand=170, stdDev=0, cancel=0, noShow=0 -> cap 155 has 5 walks (>3) on every trial, cap 150 has 0 walks
    // Set trial 0 to have demand 160 (u=0.5), noShow=0, walkThreshold=3 -> cap 155 has 5 walks on all trials -> 100% breach
    // Instead test exact equality via 10 trials where 1 trial has walks=4 and 9 trials have walks=0:
    const customDs = makeConstantDrawSet(10, 1, {
      demandU: 0.5,
      cancelU: 0.5,
      resaleU: 0.5,
      noShowU: 0.99, // high u -> many no-shows -> 0 walks
    });
    customDs.noShowU[0] = 1e-12; // trial 0 has 0 no-shows -> 155 arrivals -> 5 walks (>3) -> 1/10 = 0.10

    const inputs: SimulationInputs = {
      ...BASELINE_INPUTS,
      trials: 10,
      analysisDays: 1,
      candidateCaps: [155],
      weekdayDemandMean: 180,
      weekendDemandMean: 180,
      demandStdDev: 0,
      cancellationRate: 0,
      resaleProbability: 0,
      noShowRate: 0.05,
      walkThreshold: 3,
      riskTolerance: 0.1, // exactly equal to 1/10 = 0.10
    };

    const summary = runSimulation(inputs, customDs, {
      source: 'seeded',
      seed: 1,
      drawGenerationId: 1,
      requestedTrials: 10,
      requestedDays: 1,
      extendedBeyondExcel: false,
    });

    const cap155 = summary.policies.find((p) => p.cap === 155)!;
    expect(cap155.periodBreachRisk).toBeCloseTo(0.1, 10);
    expect(cap155.isFeasible).toBe(false);

    // Status quo 150 has 0 walks so 150 wins; if tolerance is 0%, even 150 is infeasible (0 < 0 is false)
    const zeroTol = runSimulation({ ...inputs, riskTolerance: 0 }, customDs, summary.drawMetadata);
    expect(zeroTol.recommendedCap).toBeNull();
  });

  it('breaks revenue ties in favor of the lower cap', () => {
    const inputs: SimulationInputs = {
      ...BASELINE_INPUTS,
      trials: 10,
      analysisDays: 1,
      candidateCaps: [150, 155, 160],
      weekdayDemandMean: 140, // always below 150 so all caps accept the exact same bookings
      weekendDemandMean: 140,
      demandStdDev: 0,
    };
    const ds = makeConstantDrawSet(10, 1, {
      demandU: 0.5,
      cancelU: 0.5,
      resaleU: 0.5,
      noShowU: 0.5,
    });
    const summary = runSimulation(inputs, ds, {
      source: 'seeded',
      seed: 1,
      drawGenerationId: 1,
      requestedTrials: 10,
      requestedDays: 1,
      extendedBeyondExcel: false,
    });
    expect(summary.recommendedCap).toBe(150);
  });

  it('is strictly deterministic for identical inputs and seed, and reuses draws across edits', () => {
    const { drawSet: ds1, metadata: m1 } = buildDrawSet(1000, 30, 202604, 1, null, false);
    const { drawSet: ds2, metadata: m2 } = buildDrawSet(1000, 30, 202604, 1, null, false);

    const res1 = runSimulation(BASELINE_INPUTS, ds1, m1);
    const res2 = runSimulation(BASELINE_INPUTS, ds2, m2);

    expect(res1.recommendedCap).toBe(res2.recommendedCap);
    expect(res1.policies.map((p) => p.meanRevenue)).toEqual(res2.policies.map((p) => p.meanRevenue));
    expect(res1.policies.map((p) => p.periodBreachRisk)).toEqual(
      res2.policies.map((p) => p.periodBreachRisk)
    );

    // Price change with elasticity off holds walks & risk fixed
    const priceUp = runSimulation({ ...BASELINE_INPUTS, roomPrice: 290 }, ds1, m1);
    for (let i = 0; i < res1.policies.length; i++) {
      expect(priceUp.policies[i].meanWalks).toBe(res1.policies[i].meanWalks);
      expect(priceUp.policies[i].periodBreachRisk).toBe(res1.policies[i].periodBreachRisk);
      expect(priceUp.policies[i].meanRevenue).toBeGreaterThan(res1.policies[i].meanRevenue);
    }

    // Price change with elasticity ON adjusts demand
    const elastic = runSimulation(
      {
        ...BASELINE_INPUTS,
        roomPrice: 290,
        priceElasticityEnabled: true,
        priceElasticity: -0.5,
        referencePrice: 262,
      },
      ds1,
      m1
    );
    expect(elastic.demandMultiplier).toBeLessThan(1);
    expect(elastic.effectiveWeekdayMean).toBeLessThan(BASELINE_INPUTS.weekdayDemandMean);
  });

  it('applies correlated disruption no-show rate and partner multiplier together on affected nights while leaving transport fixed', () => {
    const inputs: SimulationInputs = {
      ...BASELINE_INPUTS,
      trials: 1,
      analysisDays: 5,
      candidateCaps: [160],
      weekdayDemandMean: 180,
      weekendDemandMean: 180,
      demandStdDev: 0,
      cancellationRate: 0,
      resaleProbability: 0,
      noShowRate: 0.1,
      disruptionEnabled: true,
      disruptionProbability: 1, // guaranteed trigger
      disruptionStartNight: 2,
      disruptionEndNight: 4,
      disruptionNoShowRate: 0,
      disruptionPartnerCostMultiplier: 1.5,
    };

    const ds = makeConstantDrawSet(1, 5, {
      demandU: 0.5,
      cancelU: 0.5,
      resaleU: 0.5,
      noShowU: 0.5,
      disruptionU: 0.01,
    });

    const trial = simulateSingleTrial(inputs, ds, 160, 0);
    // Night 1 & 5: normal (noShow=0.1 -> ~16 no-shows, partnerCost=331.21)
    expect(trial.nights[0].disruptionActiveTonight).toBe(false);
    expect(trial.nights[0].effectiveNoShowRate).toBe(0.1);
    expect(trial.nights[0].effectivePartnerCost).toBeCloseTo(331.21, 2);

    // Nights 2, 3, 4: disrupted (noShow=0 -> 0 no-shows -> 10 walks; partnerCost=331.21*1.5, transport=70 unchanged)
    for (const idx of [1, 2, 3]) {
      expect(trial.nights[idx].disruptionActiveTonight).toBe(true);
      expect(trial.nights[idx].effectiveNoShowRate).toBe(0);
      expect(trial.nights[idx].walks).toBe(10);
      expect(trial.nights[idx].effectiveWalkCost).toBeCloseTo(331.21 * 1.5 + 70, 4);
    }

    expect(trial.nights[4].disruptionActiveTonight).toBe(false);
  });

  it('verifies preset behavior and independent 1000-trial classroom scenarios', () => {
    const { drawSet, metadata } = buildDrawSet(1000, 30, BASELINE_INPUTS.seed, 1, null, false);
    const base = runSimulation(BASELINE_INPUTS, drawSet, metadata);
    expect(base.recommendedCap).toBe(160);

    // Tightening risk tolerance from 10% to 5% lowers recommended cap to 155
    const tight = runSimulation({ ...BASELINE_INPUTS, riskTolerance: 0.05 }, drawSet, metadata);
    expect(tight.recommendedCap).toBe(155);

    // Individual-night risk at 10% allows 165
    const nightRisk = runSimulation({ ...BASELINE_INPUTS, riskMeasure: 'night' }, drawSet, metadata);
    expect(nightRisk.recommendedCap).toBe(165);

    // Low no-show preset (3%) moves recommendation to 155 and spikes 160 risk
    const lowNoShowInputs = PRESET_DEFINITIONS.find((p) => p.id === 'low-no-show')!.build(
      BASELINE_INPUTS
    );
    expect(detectActivePreset(lowNoShowInputs)).toBe('low-no-show');
    const lowNoShow = runSimulation(lowNoShowInputs, drawSet, metadata);
    expect(lowNoShow.recommendedCap).toBe(155);
    expect(lowNoShow.policies.find((p) => p.cap === 160)!.periodBreachRisk).toBeGreaterThan(0.8);

    // Lower / higher walk-cost presets leave arrivals, walks, and breach risk unchanged
    const lowerWalk = runSimulation(
      PRESET_DEFINITIONS.find((p) => p.id === 'lower-walk-cost')!.build(BASELINE_INPUTS),
      drawSet,
      metadata
    );
    const higherWalk = runSimulation(
      PRESET_DEFINITIONS.find((p) => p.id === 'higher-walk-cost')!.build(BASELINE_INPUTS),
      drawSet,
      metadata
    );
    expect(lowerWalk.policies.map((p) => p.meanWalks)).toEqual(base.policies.map((p) => p.meanWalks));
    expect(lowerWalk.policies.map((p) => p.periodBreachRisk)).toEqual(
      base.policies.map((p) => p.periodBreachRisk)
    );
    expect(lowerWalk.policies.find((p) => p.cap === 160)!.meanRevenue).toBeGreaterThan(
      higherWalk.policies.find((p) => p.cap === 160)!.meanRevenue
    );

    // Correlated disruption scenario moves recommendation to 155
    const disruptionInputs = PRESET_DEFINITIONS.find(
      (p) => p.id === 'correlated-disruption'
    )!.build(BASELINE_INPUTS);
    const disrupted = runSimulation(disruptionInputs, drawSet, metadata);
    expect(disrupted.recommendedCap).toBe(155);
  });
});

describe('Excel workbook parsing, validation, and round-trip parity', () => {
  it('round-trips a 5-sheet XLSX workbook and reproduces identical results', () => {
    const smallInputs: SimulationInputs = {
      ...BASELINE_INPUTS,
      trials: 50,
      analysisDays: 10,
    };
    const { drawSet, metadata } = buildDrawSet(50, 10, 4242, 1, null, false);
    const summary = runSimulation(smallInputs, drawSet, metadata);
    const sampleTrial = simulateSingleTrial(smallInputs, drawSet, 160, 0);

    const buffer = exportWorkbookToArrayBuffer(smallInputs, drawSet, summary, sampleTrial);
    const parsed = parseWorkbookBuffer(buffer, 'Hotel_Monte_Carlo_Editable.xlsx');

    expect(parsed.ok).toBe(true);
    expect(parsed.payload).toBeDefined();
    expect(parsed.payload!.trials).toBe(50);
    expect(parsed.payload!.days).toBe(10);

    const rebuilt = buildDrawSet(50, 10, 99999, 2, parsed.payload!, false);
    expect(rebuilt.metadata.source).toBe('excel');

    const rerun = runSimulation(smallInputs, rebuilt.drawSet, rebuilt.metadata);
    expect(rerun.policies.map((p) => p.meanRevenue)).toEqual(
      summary.policies.map((p) => p.meanRevenue)
    );
    expect(rerun.policies.map((p) => p.periodBreachRisk)).toEqual(
      summary.policies.map((p) => p.periodBreachRisk)
    );
  });

  it('rejects workbooks missing required sheets or containing out-of-range uniform draws', () => {
    const wbMissing = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wbMissing, XLSX.utils.aoa_to_sheet([['A', 1]]), 'Inputs');
    const bufMissing = XLSX.write(wbMissing, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const resMissing = parseWorkbookBuffer(bufMissing, 'bad.xlsx');
    expect(resMissing.ok).toBe(false);
    expect(resMissing.error).toContain('Missing required workbook sheet');

    const wbBadRange = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wbBadRange, XLSX.utils.aoa_to_sheet([['Seed', 1]]), 'Inputs');
    XLSX.utils.book_append_sheet(
      wbBadRange,
      XLSX.utils.aoa_to_sheet([
        ['Trial', 'Night', 'Demand U', 'Cancel U', 'Resale U', 'No-show U'],
        [1, 1, 1.25, 0.5, 0.5, 0.5],
      ]),
      'Daily'
    );
    XLSX.utils.book_append_sheet(wbBadRange, XLSX.utils.aoa_to_sheet([['Trial']]), 'Trials');
    XLSX.utils.book_append_sheet(wbBadRange, XLSX.utils.aoa_to_sheet([['Cap']]), 'Results');
    XLSX.utils.book_append_sheet(wbBadRange, XLSX.utils.aoa_to_sheet([['Check']]), 'Checks');
    const bufBadRange = XLSX.write(wbBadRange, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const resBadRange = parseWorkbookBuffer(bufBadRange, 'bad_draws.xlsx');
    expect(resBadRange.ok).toBe(false);
    expect(resBadRange.error).toContain('outside the valid [0, 1] uniform range');
  });
});
