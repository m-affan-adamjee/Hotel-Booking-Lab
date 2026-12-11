export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type RiskMeasure = 'period' | 'night';

export type DrawSource = 'excel' | 'excel-extended' | 'seeded';

export interface SimulationInputs {
  // Hotel and booking policy
  physicalRooms: number;
  candidateCaps: number[];
  analysisDays: number;
  trials: number;
  startingWeekday: Weekday;
  weekendDays: Weekday[];
  seed: number;

  // Demand and booking behavior
  weekdayDemandMean: number;
  weekendDemandMean: number;
  demandStdDev: number;
  cancellationRate: number; // 0..1
  resaleProbability: number; // 0..1
  noShowRate: number; // 0..1

  // Price and costs
  roomPrice: number;
  housekeepingCost: number;
  partnerRoomCost: number;
  transportCompensation: number;
  lowerWalkMultiplier: number; // default 0.75
  higherWalkMultiplier: number; // default 1.25

  // Optional price-demand elasticity extension
  priceElasticityEnabled: boolean;
  priceElasticity: number; // e.g., -0.5
  referencePrice: number; // fixed reference price for elasticity

  // Risk controls
  walkThreshold: number; // breach if walks > walkThreshold
  riskTolerance: number; // 0..1, strict < limit
  riskMeasure: RiskMeasure;
  downsidePercentile: number; // 0..1, e.g. 0.05
  confidenceLevel: number; // 0.5..0.999, e.g. 0.95

  // Disruption scenario
  disruptionEnabled: boolean;
  disruptionProbability: number; // 0..1
  disruptionStartNight: number; // 1-indexed
  disruptionEndNight: number; // 1-indexed
  disruptionNoShowRate: number; // 0..1
  disruptionPartnerCostMultiplier: number; // e.g., 1.5
}

export interface DrawSet {
  trials: number;
  days: number;
  // Row-major [trial * days + day]
  demandU: Float64Array;
  cancelU: Float64Array;
  resaleU: Float64Array;
  noShowU: Float64Array;
  // Length = trials
  disruptionU: Float64Array;
}

export interface ExcelDrawPayload {
  trials: number;
  days: number;
  demandU: Float64Array;
  cancelU: Float64Array;
  resaleU: Float64Array;
  noShowU: Float64Array;
  disruptionU?: Float64Array;
  fileName: string;
  sheetNames: string[];
  parsedInputs?: Partial<SimulationInputs>;
  workbookResultsSummary?: Array<{
    cap: number;
    meanRevenue?: number;
    periodBreachRisk?: number;
  }>;
  checksNotes?: string[];
}

export interface DrawMetadata {
  source: DrawSource;
  seed: number;
  drawGenerationId: number;
  requestedTrials: number;
  requestedDays: number;
  excelFileName?: string;
  excelTrials?: number;
  excelDays?: number;
  extendedBeyondExcel: boolean;
}

export interface WilsonInterval {
  lower: number;
  upper: number;
  center: number;
  confidenceLevel: number;
  crossesTolerance: boolean;
}

export interface PolicyAggregateResult {
  cap: number;
  isStatusQuo: boolean;
  isCandidate: boolean;
  meanRevenue: number;
  medianRevenue: number;
  downsideRevenue: number;
  meanWalks: number;
  meanOccupiedRooms: number;
  periodBreachRisk: number;
  nightBreachRisk: number;
  periodBreachCount: number;
  nightBreachCount: number;
  totalNights: number;
  wilsonInterval: WilsonInterval;
  gainVsStatusQuo: number;
  activeRiskValue: number;
  isFeasible: boolean;
  isRecommended: boolean;
}

export interface NightlyOutcome {
  trialIndex: number; // 0-indexed
  nightIndex: number; // 0-indexed
  nightNumber: number; // 1-indexed
  weekday: Weekday;
  isWeekend: boolean;
  disruptionTriggeredForTrial: boolean;
  disruptionActiveTonight: boolean;

  demandU: number;
  cancelU: number;
  resaleU: number;
  noShowU: number;

  effectiveDemandMean: number;
  rawDemand: number;
  demand: number;
  acceptedBookings: number;
  unmetDemand: number;
  cancellations: number;
  eligibleResalePool: number;
  resales: number;
  confirmedBookings: number;
  effectiveNoShowRate: number;
  noShows: number;
  arrivals: number;
  occupiedRooms: number;
  walks: number;
  effectivePartnerCost: number;
  effectiveWalkCost: number;
  netRevenue: number;
  isBreach: boolean;
}

export interface TrialRollup {
  trialIndex: number;
  trialNumber: number;
  disruptionTriggered: boolean;
  totalRevenue: number;
  totalWalks: number;
  totalOccupied: number;
  breachNights: number;
  hasBreach: boolean;
  nights: NightlyOutcome[];
}

export interface SimulationSummary {
  inputs: SimulationInputs;
  drawMetadata: DrawMetadata;
  policies: PolicyAggregateResult[];
  recommendedCap: number | null;
  statusQuoCap: number;
  effectiveWeekdayMean: number;
  effectiveWeekendMean: number;
  demandMultiplier: number;
  baselineWalkCost: number;
  computedAt: number;
}

export type ValidationErrors = Partial<Record<keyof SimulationInputs | 'general', string>>;

export type PresetId =
  | 'baseline'
  | 'low-no-show'
  | 'high-no-show'
  | 'lower-walk-cost'
  | 'higher-walk-cost'
  | 'correlated-disruption'
  | 'custom';

export interface SavedScenario {
  id: string;
  name: string;
  createdAt: number;
  inputs: SimulationInputs;
}

export interface EditImpactExplanation {
  summary: string;
  affectedAreas: string[];
  unchangedAreas: string[];
  recommendationChanged: boolean;
  previousCap: number | null;
  newCap: number | null;
}

export interface ComparisonSnapshot {
  label: string;
  inputs: SimulationInputs;
  summary: SimulationSummary;
}
