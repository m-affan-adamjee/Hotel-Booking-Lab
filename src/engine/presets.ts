import {
  EditImpactExplanation,
  PresetId,
  SimulationInputs,
  SimulationSummary,
  ValidationErrors,
  Weekday,
} from './types';

export const WEEKDAYS: Weekday[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const BASELINE_INPUTS: SimulationInputs = {
  physicalRooms: 150,
  candidateCaps: [150, 155, 160, 165],
  analysisDays: 30,
  trials: 1000,
  startingWeekday: 'Mon',
  weekendDays: ['Fri', 'Sat'],
  seed: 202604,

  weekdayDemandMean: 160,
  weekendDemandMean: 180,
  demandStdDev: 18,
  cancellationRate: 0.08,
  resaleProbability: 0.7,
  noShowRate: 0.07,

  roomPrice: 262,
  housekeepingCost: 25,
  partnerRoomCost: 331.21,
  transportCompensation: 70,
  lowerWalkMultiplier: 0.75,
  higherWalkMultiplier: 1.25,

  priceElasticityEnabled: false,
  priceElasticity: -0.5,
  referencePrice: 262,

  walkThreshold: 3,
  riskTolerance: 0.1,
  riskMeasure: 'period',
  downsidePercentile: 0.05,
  confidenceLevel: 0.95,

  disruptionEnabled: false,
  disruptionProbability: 0.1,
  disruptionStartNight: 12,
  disruptionEndNight: 14,
  disruptionNoShowRate: 0.01,
  disruptionPartnerCostMultiplier: 1.5,
};

export interface PresetDefinition {
  id: Exclude<PresetId, 'custom'>;
  label: string;
  shortNote: string;
  build: (base: SimulationInputs, currentMultipliers?: { lower: number; higher: number }) => SimulationInputs;
}

export const PRESET_DEFINITIONS: PresetDefinition[] = [
  {
    id: 'baseline',
    label: 'Baseline',
    shortNote: 'Workbook defaults: $262 ADR, 7% no-show, 10% period risk limit',
    build: () => ({
      ...BASELINE_INPUTS,
      candidateCaps: [...BASELINE_INPUTS.candidateCaps],
      weekendDays: [...BASELINE_INPUTS.weekendDays],
    }),
  },
  {
    id: 'low-no-show',
    label: 'Low no-show',
    shortNote: '3% same-day no-shows (fewer unused rooms, higher walk pressure)',
    build: (base) => ({
      ...base,
      candidateCaps: [...base.candidateCaps],
      weekendDays: [...base.weekendDays],
      noShowRate: 0.03,
      disruptionEnabled: false,
    }),
  },
  {
    id: 'high-no-show',
    label: 'High no-show',
    shortNote: '11% same-day no-shows (more spoilage, room for higher caps)',
    build: (base) => ({
      ...base,
      candidateCaps: [...base.candidateCaps],
      weekendDays: [...base.weekendDays],
      noShowRate: 0.11,
      disruptionEnabled: false,
    }),
  },
  {
    id: 'lower-walk-cost',
    label: 'Lower walk cost',
    shortNote: 'Walk costs scaled by lower sensitivity multiplier (default 75%)',
    build: (base, multipliers) => {
      const m = multipliers?.lower ?? base.lowerWalkMultiplier;
      return {
        ...base,
        candidateCaps: [...base.candidateCaps],
        weekendDays: [...base.weekendDays],
        partnerRoomCost: Number((BASELINE_INPUTS.partnerRoomCost * m).toFixed(2)),
        transportCompensation: Number((BASELINE_INPUTS.transportCompensation * m).toFixed(2)),
        lowerWalkMultiplier: m,
        higherWalkMultiplier: multipliers?.higher ?? base.higherWalkMultiplier,
        disruptionEnabled: false,
      };
    },
  },
  {
    id: 'higher-walk-cost',
    label: 'Higher walk cost',
    shortNote: 'Walk costs scaled by higher sensitivity multiplier (default 125%)',
    build: (base, multipliers) => {
      const m = multipliers?.higher ?? base.higherWalkMultiplier;
      return {
        ...base,
        candidateCaps: [...base.candidateCaps],
        weekendDays: [...base.weekendDays],
        partnerRoomCost: Number((BASELINE_INPUTS.partnerRoomCost * m).toFixed(2)),
        transportCompensation: Number((BASELINE_INPUTS.transportCompensation * m).toFixed(2)),
        lowerWalkMultiplier: multipliers?.lower ?? base.lowerWalkMultiplier,
        higherWalkMultiplier: m,
        disruptionEnabled: false,
      };
    },
  },
  {
    id: 'correlated-disruption',
    label: 'Correlated disruption',
    shortNote: '10% chance of nights 12–14 event: 1% no-shows & 150% partner rate',
    build: (base) => ({
      ...base,
      candidateCaps: [...base.candidateCaps],
      weekendDays: [...base.weekendDays],
      disruptionEnabled: true,
      disruptionProbability: 0.1,
      disruptionStartNight: 12,
      disruptionEndNight: 14,
      disruptionNoShowRate: 0.01,
      disruptionPartnerCostMultiplier: 1.5,
    }),
  },
];

export function inputsEqual(a: SimulationInputs, b: SimulationInputs): boolean {
  if (
    a.physicalRooms !== b.physicalRooms ||
    a.analysisDays !== b.analysisDays ||
    a.trials !== b.trials ||
    a.startingWeekday !== b.startingWeekday ||
    a.seed !== b.seed ||
    a.weekdayDemandMean !== b.weekdayDemandMean ||
    a.weekendDemandMean !== b.weekendDemandMean ||
    a.demandStdDev !== b.demandStdDev ||
    a.cancellationRate !== b.cancellationRate ||
    a.resaleProbability !== b.resaleProbability ||
    a.noShowRate !== b.noShowRate ||
    a.roomPrice !== b.roomPrice ||
    a.housekeepingCost !== b.housekeepingCost ||
    a.partnerRoomCost !== b.partnerRoomCost ||
    a.transportCompensation !== b.transportCompensation ||
    a.lowerWalkMultiplier !== b.lowerWalkMultiplier ||
    a.higherWalkMultiplier !== b.higherWalkMultiplier ||
    a.priceElasticityEnabled !== b.priceElasticityEnabled ||
    a.priceElasticity !== b.priceElasticity ||
    a.referencePrice !== b.referencePrice ||
    a.walkThreshold !== b.walkThreshold ||
    a.riskTolerance !== b.riskTolerance ||
    a.riskMeasure !== b.riskMeasure ||
    a.downsidePercentile !== b.downsidePercentile ||
    a.confidenceLevel !== b.confidenceLevel ||
    a.disruptionEnabled !== b.disruptionEnabled ||
    a.disruptionProbability !== b.disruptionProbability ||
    a.disruptionStartNight !== b.disruptionStartNight ||
    a.disruptionEndNight !== b.disruptionEndNight ||
    a.disruptionNoShowRate !== b.disruptionNoShowRate ||
    a.disruptionPartnerCostMultiplier !== b.disruptionPartnerCostMultiplier
  ) {
    return false;
  }

  if (a.candidateCaps.length !== b.candidateCaps.length) return false;
  for (let i = 0; i < a.candidateCaps.length; i++) {
    if (a.candidateCaps[i] !== b.candidateCaps[i]) return false;
  }

  const wA = [...a.weekendDays].sort();
  const wB = [...b.weekendDays].sort();
  if (wA.length !== wB.length) return false;
  for (let i = 0; i < wA.length; i++) {
    if (wA[i] !== wB[i]) return false;
  }
  return true;
}

export function detectActivePreset(
  inputs: SimulationInputs,
  referenceBase: SimulationInputs = BASELINE_INPUTS
): PresetId {
  for (const preset of PRESET_DEFINITIONS) {
    const candidate = preset.build(referenceBase, {
      lower: inputs.lowerWalkMultiplier,
      higher: inputs.higherWalkMultiplier,
    });
    if (inputsEqual(inputs, candidate)) {
      return preset.id;
    }
  }
  return 'custom';
}

export function validateInputs(inputs: SimulationInputs): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!Number.isInteger(inputs.physicalRooms) || inputs.physicalRooms < 1 || inputs.physicalRooms > 2000) {
    errors.physicalRooms = 'Enter a whole number between 1 and 2,000 rooms.';
  }

  if (
    inputs.candidateCaps.length === 0 ||
    inputs.candidateCaps.some((c) => !Number.isInteger(c) || c < 1 || c > 3000)
  ) {
    errors.candidateCaps = 'Each booking cap must be a whole number between 1 and 3,000.';
  }

  if (!Number.isInteger(inputs.analysisDays) || inputs.analysisDays < 1 || inputs.analysisDays > 365) {
    errors.analysisDays = 'Analysis period must be a whole number from 1 to 365 days.';
  }

  if (!Number.isInteger(inputs.trials) || inputs.trials < 10 || inputs.trials > 10000) {
    errors.trials = 'Trial count must be a whole number from 10 to 10,000.';
  }

  if (!Number.isInteger(inputs.seed)) {
    errors.seed = 'Random seed must be a whole number.';
  }

  if (!Number.isFinite(inputs.weekdayDemandMean) || inputs.weekdayDemandMean < 0) {
    errors.weekdayDemandMean = 'Weekday demand mean must be 0 or greater.';
  }

  if (!Number.isFinite(inputs.weekendDemandMean) || inputs.weekendDemandMean < 0) {
    errors.weekendDemandMean = 'Weekend demand mean must be 0 or greater.';
  }

  if (!Number.isFinite(inputs.demandStdDev) || inputs.demandStdDev < 0) {
    errors.demandStdDev = 'Demand standard deviation must be 0 or greater.';
  }

  if (!Number.isFinite(inputs.cancellationRate) || inputs.cancellationRate < 0 || inputs.cancellationRate > 1) {
    errors.cancellationRate = 'Cancellation rate must be between 0% and 100%.';
  }

  if (!Number.isFinite(inputs.resaleProbability) || inputs.resaleProbability < 0 || inputs.resaleProbability > 1) {
    errors.resaleProbability = 'Resale probability must be between 0% and 100%.';
  }

  if (!Number.isFinite(inputs.noShowRate) || inputs.noShowRate < 0 || inputs.noShowRate > 1) {
    errors.noShowRate = 'No-show rate must be between 0% and 100%.';
  }

  if (!Number.isFinite(inputs.roomPrice) || inputs.roomPrice < 0) {
    errors.roomPrice = 'Room price must be $0 or greater.';
  } else if (inputs.priceElasticityEnabled && inputs.priceElasticity < 0 && inputs.roomPrice <= 0) {
    errors.roomPrice = 'Room price must be above $0 when negative price elasticity is enabled.';
  }

  if (!Number.isFinite(inputs.housekeepingCost) || inputs.housekeepingCost < 0) {
    errors.housekeepingCost = 'Housekeeping cost must be $0 or greater.';
  }

  if (!Number.isFinite(inputs.partnerRoomCost) || inputs.partnerRoomCost < 0) {
    errors.partnerRoomCost = 'Partner room cost must be $0 or greater.';
  }

  if (!Number.isFinite(inputs.transportCompensation) || inputs.transportCompensation < 0) {
    errors.transportCompensation = 'Transport & compensation must be $0 or greater.';
  }

  if (!Number.isFinite(inputs.lowerWalkMultiplier) || inputs.lowerWalkMultiplier < 0) {
    errors.lowerWalkMultiplier = 'Lower walk multiplier must be 0% or greater.';
  }

  if (!Number.isFinite(inputs.higherWalkMultiplier) || inputs.higherWalkMultiplier < 0) {
    errors.higherWalkMultiplier = 'Higher walk multiplier must be 0% or greater.';
  }

  if (inputs.priceElasticityEnabled) {
    if (!Number.isFinite(inputs.priceElasticity)) {
      errors.priceElasticity = 'Enter a valid elasticity number (e.g. -0.5).';
    }
    if (!Number.isFinite(inputs.referencePrice) || inputs.referencePrice <= 0) {
      errors.referencePrice = 'Reference price must be greater than $0.';
    }
  }

  if (!Number.isInteger(inputs.walkThreshold) || inputs.walkThreshold < 0) {
    errors.walkThreshold = 'Walk threshold must be a whole number (0 or greater).';
  }

  if (!Number.isFinite(inputs.riskTolerance) || inputs.riskTolerance < 0 || inputs.riskTolerance > 1) {
    errors.riskTolerance = 'Risk tolerance must be between 0% and 100%.';
  }

  if (!Number.isFinite(inputs.downsidePercentile) || inputs.downsidePercentile < 0 || inputs.downsidePercentile > 1) {
    errors.downsidePercentile = 'Downside percentile must be between 0% and 100%.';
  }

  if (!Number.isFinite(inputs.confidenceLevel) || inputs.confidenceLevel < 0.5 || inputs.confidenceLevel >= 1) {
    errors.confidenceLevel = 'Confidence level must be at least 50% and below 100%.';
  }

  if (inputs.disruptionEnabled) {
    if (!Number.isFinite(inputs.disruptionProbability) || inputs.disruptionProbability < 0 || inputs.disruptionProbability > 1) {
      errors.disruptionProbability = 'Disruption probability must be between 0% and 100%.';
    }
    if (
      !Number.isInteger(inputs.disruptionStartNight) ||
      inputs.disruptionStartNight < 1 ||
      inputs.disruptionStartNight > inputs.analysisDays
    ) {
      errors.disruptionStartNight = `Start night must be a whole number between 1 and ${inputs.analysisDays}.`;
    }
    if (
      !Number.isInteger(inputs.disruptionEndNight) ||
      inputs.disruptionEndNight < inputs.disruptionStartNight ||
      inputs.disruptionEndNight > inputs.analysisDays
    ) {
      errors.disruptionEndNight = `End night must be between start night (${inputs.disruptionStartNight}) and ${inputs.analysisDays}.`;
    }
    if (!Number.isFinite(inputs.disruptionNoShowRate) || inputs.disruptionNoShowRate < 0 || inputs.disruptionNoShowRate > 1) {
      errors.disruptionNoShowRate = 'Disruption no-show rate must be between 0% and 100%.';
    }
    if (!Number.isFinite(inputs.disruptionPartnerCostMultiplier) || inputs.disruptionPartnerCostMultiplier < 0) {
      errors.disruptionPartnerCostMultiplier = 'Partner-room multiplier must be 0% or greater.';
    }
  }

  return errors;
}

export function explainEditImpact(
  prev: SimulationInputs,
  next: SimulationInputs,
  prevSummary: SimulationSummary | null,
  nextSummary: SimulationSummary
): EditImpactExplanation {
  const prevCap = prevSummary?.recommendedCap ?? null;
  const newCap = nextSummary.recommendedCap;
  const recommendationChanged = prevCap !== newCap;

  const changedFields: string[] = [];
  if (prev.walkThreshold !== next.walkThreshold) changedFields.push('walkThreshold');
  if (prev.riskTolerance !== next.riskTolerance) changedFields.push('riskTolerance');
  if (prev.riskMeasure !== next.riskMeasure) changedFields.push('riskMeasure');
  if (prev.roomPrice !== next.roomPrice) changedFields.push('roomPrice');
  if (prev.housekeepingCost !== next.housekeepingCost) changedFields.push('housekeepingCost');
  if (prev.partnerRoomCost !== next.partnerRoomCost || prev.transportCompensation !== next.transportCompensation) {
    changedFields.push('walkCosts');
  }
  if (prev.downsidePercentile !== next.downsidePercentile) changedFields.push('downsidePercentile');
  if (prev.confidenceLevel !== next.confidenceLevel) changedFields.push('confidenceLevel');

  const drawsChanged =
    prevSummary?.drawMetadata.drawGenerationId !== nextSummary.drawMetadata.drawGenerationId;

  const demandOrBehaviorChanged =
    prev.physicalRooms !== next.physicalRooms ||
    prev.analysisDays !== next.analysisDays ||
    prev.trials !== next.trials ||
    prev.startingWeekday !== next.startingWeekday ||
    prev.weekendDays.join(',') !== next.weekendDays.join(',') ||
    prev.weekdayDemandMean !== next.weekdayDemandMean ||
    prev.weekendDemandMean !== next.weekendDemandMean ||
    prev.demandStdDev !== next.demandStdDev ||
    prev.cancellationRate !== next.cancellationRate ||
    prev.resaleProbability !== next.resaleProbability ||
    prev.noShowRate !== next.noShowRate ||
    prev.priceElasticityEnabled !== next.priceElasticityEnabled ||
    (next.priceElasticityEnabled &&
      (prev.priceElasticity !== next.priceElasticity ||
        prev.referencePrice !== next.referencePrice ||
        prev.roomPrice !== next.roomPrice)) ||
    prev.disruptionEnabled !== next.disruptionEnabled ||
    (next.disruptionEnabled &&
      (prev.disruptionProbability !== next.disruptionProbability ||
        prev.disruptionStartNight !== next.disruptionStartNight ||
        prev.disruptionEndNight !== next.disruptionEndNight ||
        prev.disruptionNoShowRate !== next.disruptionNoShowRate ||
        prev.disruptionPartnerCostMultiplier !== next.disruptionPartnerCostMultiplier));

  const capsChanged = prev.candidateCaps.join(',') !== next.candidateCaps.join(',');

  const recPhrase =
    newCap === null
      ? 'No candidate cap currently satisfies the active risk limit.'
      : recommendationChanged
      ? `Recommended cap moved from ${prevCap ?? 'none'} to ${newCap}.`
      : `Recommended cap remains ${newCap}.`;

  // Specific fast-path explanations matching Section 4
  if (!drawsChanged && !demandOrBehaviorChanged && !capsChanged) {
    if (changedFields.length === 1 && changedFields[0] === 'walkThreshold') {
      return {
        summary: `Walk threshold changed from ${prev.walkThreshold} to ${next.walkThreshold}. Breach nights and periods were reclassified using the exact same simulated walk counts. ${recPhrase}`,
        affectedAreas: ['Breach night flags', 'Period & night breach probabilities', 'Policy feasibility'],
        unchangedAreas: ['Random draws', 'Arrivals & occupied rooms', 'Walk counts', 'Net revenue'],
        recommendationChanged,
        previousCap: prevCap,
        newCap,
      };
    }

    if (changedFields.length === 1 && changedFields[0] === 'riskTolerance') {
      return {
        summary: `Risk limit changed from ${(prev.riskTolerance * 100).toFixed(1)}% to ${(next.riskTolerance * 100).toFixed(1)}%. Candidate caps were re-evaluated using the existing risk estimates. ${recPhrase}`,
        affectedAreas: ['Policy feasibility', 'Recommended booking cap'],
        unchangedAreas: ['Random draws', 'Simulated walks', 'Breach probabilities', 'Net revenue'],
        recommendationChanged,
        previousCap: prevCap,
        newCap,
      };
    }

    if (changedFields.length === 1 && changedFields[0] === 'riskMeasure') {
      const label =
        next.riskMeasure === 'period'
          ? 'At least one breach night in the simulated period'
          : 'Breach risk for an individual night';
      return {
        summary: `Decision rule switched to "${label}". Both risk metrics remain identical; only the qualifying denominator changed. ${recPhrase}`,
        affectedAreas: ['Active risk metric for qualification', 'Recommended booking cap'],
        unchangedAreas: ['Random draws', 'Walk counts', 'Net revenue', 'Both risk percentages'],
        recommendationChanged,
        previousCap: prevCap,
        newCap,
      };
    }

    if (
      changedFields.every((f) => ['roomPrice', 'housekeepingCost', 'walkCosts'].includes(f)) &&
      changedFields.length > 0 &&
      !next.priceElasticityEnabled
    ) {
      return {
        summary: `Pricing or cost assumptions updated with price-demand elasticity off. The exact same simulated guest stays and walks were repriced. ${recPhrase}`,
        affectedAreas: ['Expected, median & downside net revenue', 'Gain over status quo'],
        unchangedAreas: ['Random draws', 'Demand, arrivals & occupied rooms', 'Walk counts & breach risk'],
        recommendationChanged,
        previousCap: prevCap,
        newCap,
      };
    }

    if (
      changedFields.every((f) => ['downsidePercentile', 'confidenceLevel'].includes(f)) &&
      changedFields.length > 0
    ) {
      return {
        summary: `Statistical reporting settings updated using the existing simulated trials. ${recPhrase}`,
        affectedAreas: [
          changedFields.includes('downsidePercentile') ? 'Downside revenue percentile' : '',
          changedFields.includes('confidenceLevel') ? 'Wilson confidence interval' : '',
        ].filter(Boolean),
        unchangedAreas: ['Random draws', 'Mean revenue', 'Walks & breach probabilities', 'Recommendation'],
        recommendationChanged,
        previousCap: prevCap,
        newCap,
      };
    }
  }

  if (drawsChanged) {
    return {
      summary: `Random draw set updated (${nextSummary.drawMetadata.source === 'excel' ? 'original workbook draws' : 'new seeded draws'}). All simulated nights were regenerated under the new draws. ${recPhrase}`,
      affectedAreas: ['Random draws', 'Simulated demand & outcomes', 'Revenue & breach estimates'],
      unchangedAreas: [],
      recommendationChanged,
      previousCap: prevCap,
      newCap,
    };
  }

  return {
    summary: `Model assumptions updated using the locked random draw stream so before-and-after results remain directly comparable. ${recPhrase}`,
    affectedAreas: [
      demandOrBehaviorChanged ? 'Simulated arrivals, walks, revenue & breach risk' : '',
      capsChanged ? 'Evaluated candidate cap table' : '',
    ].filter(Boolean),
    unchangedAreas: ['Underlying uniform random draws'],
    recommendationChanged,
    previousCap: prevCap,
    newCap,
  };
}
