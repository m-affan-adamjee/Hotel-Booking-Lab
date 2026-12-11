import { describe, expect, it } from 'vitest';
import { buildDrawSet } from '../draws';
import { BASELINE_INPUTS, PRESET_DEFINITIONS } from '../presets';
import { runSimulation, simulateSingleTrial } from '../simulator';
import { SimulationInputs } from '../types';

function runWith(patch: Partial<SimulationInputs>, seedOverride?: number) {
  const inputs: SimulationInputs = {
    ...BASELINE_INPUTS,
    candidateCaps: [...BASELINE_INPUTS.candidateCaps],
    weekendDays: [...BASELINE_INPUTS.weekendDays],
    ...patch,
  };
  const { drawSet, metadata } = buildDrawSet(
    inputs.trials,
    inputs.analysisDays,
    seedOverride ?? inputs.seed,
    1,
    null,
    false
  );
  return {
    inputs,
    drawSet,
    summary: runSimulation(inputs, drawSet, metadata),
  };
}

describe('QA variable-by-variable sensitivity suite', () => {
  const baseline = runWith({});
  const base160 = baseline.summary.policies.find((p) => p.cap === 160)!;

  it('1. physicalRooms changes occupied rooms, walks, status quo cap, and net revenue', () => {
    const res = runWith({ physicalRooms: 140 });
    expect(res.summary.statusQuoCap).toBe(140);
    expect(res.summary.policies.some((p) => p.isStatusQuo && p.cap === 140)).toBe(true);
    const p160 = res.summary.policies.find((p) => p.cap === 160)!;
    expect(p160.meanWalks).toBeGreaterThan(base160.meanWalks);
    expect(p160.meanRevenue).toBeLessThan(base160.meanRevenue);
  });

  it('2. candidateCaps adds, edits, and removes evaluated policy rows while keeping status quo', () => {
    const res = runWith({ candidateCaps: [152, 168] });
    const caps = res.summary.policies.map((p) => p.cap);
    expect(caps).toEqual([150, 152, 168]);
    expect(res.summary.policies[0].isStatusQuo).toBe(true);
  });

  it('3. analysisDays scales period revenue, walks, and night totals', () => {
    const res = runWith({ analysisDays: 15 });
    const p160 = res.summary.policies.find((p) => p.cap === 160)!;
    expect(p160.totalNights).toBe(15000);
    expect(p160.meanRevenue).toBeCloseTo(base160.meanRevenue / 2, -4);
  });

  it('4. trials changes sample size, totalNights, and Wilson CI width', () => {
    const res = runWith({ trials: 200 });
    const p160 = res.summary.policies.find((p) => p.cap === 160)!;
    expect(p160.totalNights).toBe(6000);
    const baseWidth = base160.wilsonInterval.upper - base160.wilsonInterval.lower;
    const smallWidth = p160.wilsonInterval.upper - p160.wilsonInterval.lower;
    expect(smallWidth).toBeGreaterThan(baseWidth);
  });

  it('5. startingWeekday and weekendDays shift which nights receive weekend demand', () => {
    const shiftedStart = runWith({ startingWeekday: 'Fri' });
    const shiftedStart160 = shiftedStart.summary.policies.find((p) => p.cap === 160)!;
    expect(shiftedStart160.meanRevenue).not.toBe(base160.meanRevenue);

    const allWeekend = runWith({
      weekendDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    });
    const allWeekend160 = allWeekend.summary.policies.find((p) => p.cap === 160)!;
    expect(allWeekend160.meanWalks).toBeGreaterThan(base160.meanWalks);
  });

  it('6. seed produces a distinct draw set and distinct simulated outcomes', () => {
    const res = runWith({ seed: 999999 });
    const p160 = res.summary.policies.find((p) => p.cap === 160)!;
    expect(p160.meanRevenue).not.toBe(base160.meanRevenue);
  });

  it('7. weekdayDemandMean, weekendDemandMean, and demandStdDev alter arrivals, walks, and revenue', () => {
    const wdUp = runWith({ weekdayDemandMean: 185 });
    expect(wdUp.summary.policies.find((p) => p.cap === 160)!.meanRevenue).toBeGreaterThan(
      base160.meanRevenue
    );

    const weDown = runWith({ weekendDemandMean: 145 });
    expect(weDown.summary.policies.find((p) => p.cap === 160)!.meanRevenue).toBeLessThan(
      base160.meanRevenue
    );

    const sdUp = runWith({ demandStdDev: 35 });
    expect(sdUp.summary.policies.find((p) => p.cap === 160)!.meanRevenue).not.toBe(
      base160.meanRevenue
    );
  });

  it('8. cancellationRate, resaleProbability, and noShowRate alter simulated outcomes', () => {
    const cancelUp = runWith({ cancellationRate: 0.2 });
    expect(cancelUp.summary.policies.find((p) => p.cap === 160)!.meanWalks).toBeLessThan(
      base160.meanWalks
    );

    const resaleZero = runWith({ resaleProbability: 0 });
    expect(resaleZero.summary.policies.find((p) => p.cap === 160)!.meanRevenue).toBeLessThan(
      base160.meanRevenue
    );

    const noShowDown = runWith({ noShowRate: 0.02 });
    expect(noShowDown.summary.policies.find((p) => p.cap === 160)!.periodBreachRisk).toBeGreaterThan(
      base160.periodBreachRisk
    );
  });

  it('9. roomPrice, housekeepingCost, partnerRoomCost, and transportCompensation reprice outcomes without changing walks', () => {
    for (const patch of [
      { roomPrice: 310 },
      { housekeepingCost: 45 },
      { partnerRoomCost: 500 },
      { transportCompensation: 150 },
    ] as Array<Partial<SimulationInputs>>) {
      const res = runWith(patch);
      const p160 = res.summary.policies.find((p) => p.cap === 160)!;
      expect(p160.meanWalks).toBe(base160.meanWalks);
      expect(p160.periodBreachRisk).toBe(base160.periodBreachRisk);
      expect(p160.meanRevenue).not.toBe(base160.meanRevenue);
    }
  });

  it('10. lowerWalkMultiplier & higherWalkMultiplier affect the walk-cost sensitivity presets', () => {
    const lowPreset = PRESET_DEFINITIONS.find((p) => p.id === 'lower-walk-cost')!;
    const highPreset = PRESET_DEFINITIONS.find((p) => p.id === 'higher-walk-cost')!;

    const lowDefault = runWith(lowPreset.build(BASELINE_INPUTS, { lower: 0.75, higher: 1.25 }));
    const lowCustom = runWith(lowPreset.build(BASELINE_INPUTS, { lower: 0.5, higher: 1.25 }));
    expect(lowCustom.summary.policies.find((p) => p.cap === 160)!.meanRevenue).toBeGreaterThan(
      lowDefault.summary.policies.find((p) => p.cap === 160)!.meanRevenue
    );

    const highDefault = runWith(highPreset.build(BASELINE_INPUTS, { lower: 0.75, higher: 1.25 }));
    const highCustom = runWith(highPreset.build(BASELINE_INPUTS, { lower: 0.75, higher: 1.6 }));
    expect(highCustom.summary.policies.find((p) => p.cap === 160)!.meanRevenue).toBeLessThan(
      highDefault.summary.policies.find((p) => p.cap === 160)!.meanRevenue
    );
  });

  it('11. priceElasticityEnabled, priceElasticity, and referencePrice adjust demand only when enabled', () => {
    const offHighPrice = runWith({ roomPrice: 300, priceElasticityEnabled: false });
    const onHighPrice = runWith({
      roomPrice: 300,
      priceElasticityEnabled: true,
      priceElasticity: -0.6,
      referencePrice: 262,
    });
    expect(onHighPrice.summary.effectiveWeekdayMean).toBeLessThan(
      offHighPrice.summary.effectiveWeekdayMean
    );
    expect(onHighPrice.summary.policies.find((p) => p.cap === 160)!.meanWalks).toBeLessThan(
      offHighPrice.summary.policies.find((p) => p.cap === 160)!.meanWalks
    );

    const steeper = runWith({
      roomPrice: 300,
      priceElasticityEnabled: true,
      priceElasticity: -1.2,
      referencePrice: 262,
    });
    expect(steeper.summary.effectiveWeekdayMean).toBeLessThan(
      onHighPrice.summary.effectiveWeekdayMean
    );

    const diffRef = runWith({
      roomPrice: 300,
      priceElasticityEnabled: true,
      priceElasticity: -0.6,
      referencePrice: 280,
    });
    expect(diffRef.summary.effectiveWeekdayMean).toBeGreaterThan(
      onHighPrice.summary.effectiveWeekdayMean
    );
  });

  it('12. walkThreshold, riskTolerance, riskMeasure, downsidePercentile, and confidenceLevel affect their exact target statistics', () => {
    const thresh = runWith({ walkThreshold: 1 });
    const t160 = thresh.summary.policies.find((p) => p.cap === 160)!;
    expect(t160.periodBreachRisk).toBeGreaterThan(base160.periodBreachRisk);
    expect(t160.meanRevenue).toBe(base160.meanRevenue);

    const strictTol = runWith({ riskTolerance: 0.01 });
    expect(strictTol.summary.recommendedCap).not.toBe(baseline.summary.recommendedCap);

    const nightRule = runWith({ riskMeasure: 'night' });
    expect(nightRule.summary.recommendedCap).toBe(165);

    const downside20 = runWith({ downsidePercentile: 0.2 });
    const d160 = downside20.summary.policies.find((p) => p.cap === 160)!;
    expect(d160.downsideRevenue).toBeGreaterThan(base160.downsideRevenue);
    expect(d160.meanRevenue).toBe(base160.meanRevenue);

    const ci99 = runWith({ confidenceLevel: 0.99 });
    const c160 = ci99.summary.policies.find((p) => p.cap === 160)!;
    expect(c160.wilsonInterval.upper - c160.wilsonInterval.lower).toBeGreaterThan(
      base160.wilsonInterval.upper - base160.wilsonInterval.lower
    );
    expect(c160.periodBreachRisk).toBe(base160.periodBreachRisk);
  });

  it('13. all 6 disruption controls change outcomes when disruption is enabled', () => {
    const dBase = runWith({ disruptionEnabled: true });
    const dBase160 = dBase.summary.policies.find((p) => p.cap === 160)!;
    expect(dBase160.periodBreachRisk).toBeGreaterThan(base160.periodBreachRisk);

    const dProb = runWith({ disruptionEnabled: true, disruptionProbability: 0.5 });
    expect(dProb.summary.policies.find((p) => p.cap === 160)!.periodBreachRisk).toBeGreaterThan(
      dBase160.periodBreachRisk
    );

    const dWindow = runWith({
      disruptionEnabled: true,
      disruptionStartNight: 5,
      disruptionEndNight: 20,
    });
    expect(dWindow.summary.policies.find((p) => p.cap === 160)!.periodBreachRisk).toBeGreaterThan(
      dBase160.periodBreachRisk
    );

    const dNoShow = runWith({ disruptionEnabled: true, disruptionNoShowRate: 0.0 });
    expect(dNoShow.summary.policies.find((p) => p.cap === 160)!.meanWalks).toBeGreaterThan(
      dBase160.meanWalks
    );

    const dMult = runWith({ disruptionEnabled: true, disruptionPartnerCostMultiplier: 3.0 });
    expect(dMult.summary.policies.find((p) => p.cap === 160)!.meanRevenue).toBeLessThan(
      dBase160.meanRevenue
    );

    // Follow One Night reflects edits immediately on a single trial
    const single = simulateSingleTrial(dMult.inputs, dMult.drawSet, 160, 0);
    expect(single.nights).toHaveLength(30);
  });
});
