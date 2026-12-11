import { critbinom, invNormalCDF, percentileIncSorted, wilsonInterval } from './math';
import { WEEKDAYS } from './presets';
import {
  DrawMetadata,
  DrawSet,
  NightlyOutcome,
  PolicyAggregateResult,
  SimulationInputs,
  SimulationSummary,
  TrialRollup,
  Weekday,
} from './types';

export function getNightWeekday(startingWeekday: Weekday, nightIndex: number): Weekday {
  const startIdx = WEEKDAYS.indexOf(startingWeekday);
  return WEEKDAYS[(startIdx + nightIndex) % 7];
}

export function computeDemandAdjustment(inputs: SimulationInputs): {
  demandMultiplier: number;
  effectiveWeekdayMean: number;
  effectiveWeekendMean: number;
} {
  if (!inputs.priceElasticityEnabled || inputs.referencePrice <= 0) {
    return {
      demandMultiplier: 1,
      effectiveWeekdayMean: inputs.weekdayDemandMean,
      effectiveWeekendMean: inputs.weekendDemandMean,
    };
  }

  const ratio = inputs.roomPrice / inputs.referencePrice;
  const multiplier = ratio <= 0 ? 0 : Math.pow(ratio, inputs.priceElasticity);
  return {
    demandMultiplier: multiplier,
    effectiveWeekdayMean: inputs.weekdayDemandMean * multiplier,
    effectiveWeekendMean: inputs.weekendDemandMean * multiplier,
  };
}

export function getEffectivePolicies(inputs: SimulationInputs): number[] {
  const capSet = new Set<number>([inputs.physicalRooms, ...inputs.candidateCaps]);
  return Array.from(capSet).sort((a, b) => a - b);
}

/**
 * Runs the Monte Carlo simulation across all candidate booking caps + status quo
 * using identical random draws across policies.
 */
export function runSimulation(
  inputs: SimulationInputs,
  drawSet: DrawSet,
  drawMetadata: DrawMetadata
): SimulationSummary {
  const { trials, days } = drawSet;
  const policiesToRun = getEffectivePolicies(inputs);
  const candidateSet = new Set(inputs.candidateCaps);

  const { demandMultiplier, effectiveWeekdayMean, effectiveWeekendMean } =
    computeDemandAdjustment(inputs);

  const weekendSet = new Set<Weekday>(inputs.weekendDays);
  const isWeekendDay = new Uint8Array(days);
  for (let d = 0; d < days; d++) {
    const wd = getNightWeekday(inputs.startingWeekday, d);
    isWeekendDay[d] = weekendSet.has(wd) ? 1 : 0;
  }

  // Precompute demand z-scores once across all nights so we don't repeat invNormalCDF per policy
  const demandByNight = new Int32Array(trials * days);
  for (let i = 0; i < trials * days; i++) {
    const d = i % days;
    const mean = isWeekendDay[d] ? effectiveWeekendMean : effectiveWeekdayMean;
    const z = invNormalCDF(drawSet.demandU[i]);
    const raw = mean + inputs.demandStdDev * z;
    demandByNight[i] = Math.max(0, Math.round(raw));
  }

  // Precompute period disruption trigger per trial
  const disruptionTriggeredByTrial = new Uint8Array(trials);
  if (inputs.disruptionEnabled) {
    for (let t = 0; t < trials; t++) {
      disruptionTriggeredByTrial[t] =
        drawSet.disruptionU[t] < inputs.disruptionProbability ? 1 : 0;
    }
  }

  const marginPerOccupiedRoom = inputs.roomPrice - inputs.housekeepingCost;
  const baseWalkCost = inputs.partnerRoomCost + inputs.transportCompensation;
  const disruptedWalkCost =
    inputs.partnerRoomCost * inputs.disruptionPartnerCostMultiplier +
    inputs.transportCompensation;

  const results: PolicyAggregateResult[] = [];
  let statusQuoMeanRevenue = 0;

  for (const cap of policiesToRun) {
    const trialRevenues = new Float64Array(trials);
    let totalRevenueSum = 0;
    let totalWalksSum = 0;
    let totalOccupiedSum = 0;
    let periodBreachCount = 0;
    let nightBreachCount = 0;

    for (let t = 0; t < trials; t++) {
      let periodRevenue = 0;
      let periodHadBreach = false;
      const trialDisrupted = disruptionTriggeredByTrial[t] === 1;

      for (let d = 0; d < days; d++) {
        const idx = t * days + d;
        const nightNumber = d + 1;
        const disruptionTonight =
          trialDisrupted &&
          nightNumber >= inputs.disruptionStartNight &&
          nightNumber <= inputs.disruptionEndNight;

        // a. Demand
        const demand = demandByNight[idx];

        // b. Accepted bookings & unmet demand
        const accepted = demand < cap ? demand : cap;
        const unmetDemand = demand - accepted;

        // c. Cancellations via inverse binomial (CRITBINOM)
        const cancellations = critbinom(accepted, inputs.cancellationRate, drawSet.cancelU[idx]);

        // d. Resales from min(cancellations, unmetDemand)
        const resalePool = cancellations < unmetDemand ? cancellations : unmetDemand;
        const resales = critbinom(resalePool, inputs.resaleProbability, drawSet.resaleU[idx]);

        // e. Confirmed bookings & same-day no-shows
        const confirmed = accepted - cancellations + resales;
        const nightNoShowRate = disruptionTonight
          ? inputs.disruptionNoShowRate
          : inputs.noShowRate;
        const noShows = critbinom(confirmed, nightNoShowRate, drawSet.noShowU[idx]);

        // f. Arrivals, occupied rooms, walks
        const arrivals = confirmed - noShows;
        const occupied = arrivals < inputs.physicalRooms ? arrivals : inputs.physicalRooms;
        const walks = arrivals > inputs.physicalRooms ? arrivals - inputs.physicalRooms : 0;

        // g. Net room revenue
        const walkCost = disruptionTonight ? disruptedWalkCost : baseWalkCost;
        const nightRevenue = occupied * marginPerOccupiedRoom - walks * walkCost;

        periodRevenue += nightRevenue;
        totalWalksSum += walks;
        totalOccupiedSum += occupied;

        // h. Breach flag (strictly greater than walkThreshold)
        if (walks > inputs.walkThreshold) {
          nightBreachCount++;
          periodHadBreach = true;
        }
      }

      trialRevenues[t] = periodRevenue;
      totalRevenueSum += periodRevenue;
      if (periodHadBreach) {
        periodBreachCount++;
      }
    }

    const sortedRevenues = Float64Array.from(trialRevenues).sort();
    const meanRevenue = totalRevenueSum / trials;
    const medianRevenue = percentileIncSorted(sortedRevenues, 0.5);
    const downsideRevenue = percentileIncSorted(sortedRevenues, inputs.downsidePercentile);
    const totalNights = trials * days;
    const periodBreachRisk = periodBreachCount / trials;
    const nightBreachRisk = nightBreachCount / totalNights;
    const activeRiskValue =
      inputs.riskMeasure === 'period' ? periodBreachRisk : nightBreachRisk;

    const wilson = wilsonInterval(
      periodBreachCount,
      trials,
      inputs.confidenceLevel,
      inputs.riskTolerance
    );

    // Strictly below risk tolerance (unrounded exact comparison)
    const isFeasible = activeRiskValue < inputs.riskTolerance;

    if (cap === inputs.physicalRooms) {
      statusQuoMeanRevenue = meanRevenue;
    }

    results.push({
      cap,
      isStatusQuo: cap === inputs.physicalRooms,
      isCandidate: candidateSet.has(cap),
      meanRevenue,
      medianRevenue,
      downsideRevenue,
      meanWalks: totalWalksSum / trials,
      meanOccupiedRooms: totalOccupiedSum / totalNights,
      periodBreachRisk,
      nightBreachRisk,
      periodBreachCount,
      nightBreachCount,
      totalNights,
      wilsonInterval: wilson,
      gainVsStatusQuo: 0, // filled below once status quo is known
      activeRiskValue,
      isFeasible,
      isRecommended: false,
    });
  }

  // Compute gain vs. status quo and select recommended policy
  let recommendedCap: number | null = null;
  let bestRevenue = -Infinity;

  for (const row of results) {
    row.gainVsStatusQuo = row.meanRevenue - statusQuoMeanRevenue;
    if (row.isFeasible) {
      if (
        row.meanRevenue > bestRevenue ||
        (row.meanRevenue === bestRevenue && (recommendedCap === null || row.cap < recommendedCap))
      ) {
        bestRevenue = row.meanRevenue;
        recommendedCap = row.cap;
      }
    }
  }

  for (const row of results) {
    row.isRecommended = recommendedCap !== null && row.cap === recommendedCap;
  }

  return {
    inputs,
    drawMetadata,
    policies: results,
    recommendedCap,
    statusQuoCap: inputs.physicalRooms,
    effectiveWeekdayMean,
    effectiveWeekendMean,
    demandMultiplier,
    baselineWalkCost: baseWalkCost,
    computedAt: Date.now(),
  };
}

/**
 * Generates the detailed night-by-night breakdown for a single trial and policy cap
 * (used by the "Follow one night" view and worked Checks view).
 */
export function simulateSingleTrial(
  inputs: SimulationInputs,
  drawSet: DrawSet,
  cap: number,
  trialIndex: number
): TrialRollup {
  const { days } = drawSet;
  const safeTrialIdx = Math.max(0, Math.min(trialIndex, drawSet.trials - 1));
  const { effectiveWeekdayMean, effectiveWeekendMean } = computeDemandAdjustment(inputs);
  const weekendSet = new Set<Weekday>(inputs.weekendDays);

  const disruptionTriggered =
    inputs.disruptionEnabled &&
    drawSet.disruptionU[safeTrialIdx] < inputs.disruptionProbability;

  const marginPerOccupiedRoom = inputs.roomPrice - inputs.housekeepingCost;
  const nights: NightlyOutcome[] = [];
  let totalRevenue = 0;
  let totalWalks = 0;
  let totalOccupied = 0;
  let breachNights = 0;

  for (let d = 0; d < days; d++) {
    const idx = safeTrialIdx * days + d;
    const nightNumber = d + 1;
    const weekday = getNightWeekday(inputs.startingWeekday, d);
    const isWeekend = weekendSet.has(weekday);
    const disruptionTonight =
      disruptionTriggered &&
      nightNumber >= inputs.disruptionStartNight &&
      nightNumber <= inputs.disruptionEndNight;

    const demandU = drawSet.demandU[idx];
    const cancelU = drawSet.cancelU[idx];
    const resaleU = drawSet.resaleU[idx];
    const noShowU = drawSet.noShowU[idx];

    const effectiveDemandMean = isWeekend ? effectiveWeekendMean : effectiveWeekdayMean;
    const rawDemand = effectiveDemandMean + inputs.demandStdDev * invNormalCDF(demandU);
    const demand = Math.max(0, Math.round(rawDemand));

    const acceptedBookings = Math.min(demand, cap);
    const unmetDemand = demand - acceptedBookings;
    const cancellations = critbinom(acceptedBookings, inputs.cancellationRate, cancelU);
    const eligibleResalePool = Math.min(cancellations, unmetDemand);
    const resales = critbinom(eligibleResalePool, inputs.resaleProbability, resaleU);
    const confirmedBookings = acceptedBookings - cancellations + resales;

    const effectiveNoShowRate = disruptionTonight
      ? inputs.disruptionNoShowRate
      : inputs.noShowRate;
    const noShows = critbinom(confirmedBookings, effectiveNoShowRate, noShowU);
    const arrivals = confirmedBookings - noShows;
    const occupiedRooms = Math.min(arrivals, inputs.physicalRooms);
    const walks = Math.max(0, arrivals - inputs.physicalRooms);

    const effectivePartnerCost = disruptionTonight
      ? inputs.partnerRoomCost * inputs.disruptionPartnerCostMultiplier
      : inputs.partnerRoomCost;
    const effectiveWalkCost = effectivePartnerCost + inputs.transportCompensation;
    const netRevenue = occupiedRooms * marginPerOccupiedRoom - walks * effectiveWalkCost;
    const isBreach = walks > inputs.walkThreshold;

    totalRevenue += netRevenue;
    totalWalks += walks;
    totalOccupied += occupiedRooms;
    if (isBreach) breachNights++;

    nights.push({
      trialIndex: safeTrialIdx,
      nightIndex: d,
      nightNumber,
      weekday,
      isWeekend,
      disruptionTriggeredForTrial: disruptionTriggered,
      disruptionActiveTonight: disruptionTonight,
      demandU,
      cancelU,
      resaleU,
      noShowU,
      effectiveDemandMean,
      rawDemand,
      demand,
      acceptedBookings,
      unmetDemand,
      cancellations,
      eligibleResalePool,
      resales,
      confirmedBookings,
      effectiveNoShowRate,
      noShows,
      arrivals,
      occupiedRooms,
      walks,
      effectivePartnerCost,
      effectiveWalkCost,
      netRevenue,
      isBreach,
    });
  }

  return {
    trialIndex: safeTrialIdx,
    trialNumber: safeTrialIdx + 1,
    disruptionTriggered,
    totalRevenue,
    totalWalks,
    totalOccupied,
    breachNights,
    hasBreach: breachNights > 0,
    nights,
  };
}
