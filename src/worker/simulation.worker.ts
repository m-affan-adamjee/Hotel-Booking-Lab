import { buildDrawSet } from '../engine/draws';
import { runSimulation, simulateSingleTrial } from '../engine/simulator';
import {
  DrawMetadata,
  DrawSet,
  ExcelDrawPayload,
  SimulationInputs,
  SimulationSummary,
  TrialRollup,
} from '../engine/types';

export type WorkerRequest =
  | {
      type: 'SET_EXCEL_DRAWS';
      requestId: number;
      excelDraws: ExcelDrawPayload | null;
    }
  | {
      type: 'RUN_SIMULATION';
      requestId: number;
      inputs: SimulationInputs;
      drawGenerationId: number;
      forceSeeded: boolean;
      inspectCap: number;
      inspectTrialIndex: number;
    }
  | {
      type: 'INSPECT_TRIAL';
      requestId: number;
      inputs: SimulationInputs;
      cap: number;
      trialIndex: number;
    };

export type WorkerResponse =
  | {
      type: 'SIMULATION_RESULT';
      requestId: number;
      summary: SimulationSummary;
      trialRollup: TrialRollup;
      drawSet: DrawSet;
    }
  | {
      type: 'TRIAL_INSPECTION_RESULT';
      requestId: number;
      trialRollup: TrialRollup;
    }
  | {
      type: 'ERROR';
      requestId: number;
      message: string;
    };

let cachedExcelDraws: ExcelDrawPayload | null = null;
let cachedDrawSet: DrawSet | null = null;
let cachedDrawMeta: DrawMetadata | null = null;
let cachedKey = '';

function ensureDrawSet(
  inputs: SimulationInputs,
  drawGenerationId: number,
  forceSeeded: boolean
): { drawSet: DrawSet; metadata: DrawMetadata } {
  const key = `${inputs.trials}:${inputs.analysisDays}:${inputs.seed}:${drawGenerationId}:${forceSeeded ? 1 : 0}:${cachedExcelDraws?.fileName ?? 'none'}`;
  if (cachedDrawSet && cachedDrawMeta && cachedKey === key) {
    return { drawSet: cachedDrawSet, metadata: cachedDrawMeta };
  }
  const built = buildDrawSet(
    inputs.trials,
    inputs.analysisDays,
    inputs.seed,
    drawGenerationId,
    cachedExcelDraws,
    forceSeeded
  );
  cachedDrawSet = built.drawSet;
  cachedDrawMeta = built.metadata;
  cachedKey = key;
  return built;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'SET_EXCEL_DRAWS') {
      cachedExcelDraws = msg.excelDraws;
      cachedDrawSet = null;
      cachedKey = '';
      return;
    }

    if (msg.type === 'RUN_SIMULATION') {
      const { drawSet, metadata } = ensureDrawSet(
        msg.inputs,
        msg.drawGenerationId,
        msg.forceSeeded
      );
      const summary = runSimulation(msg.inputs, drawSet, metadata);
      const inspectCap =
        summary.recommendedCap ??
        (summary.policies.some((p) => p.cap === msg.inspectCap)
          ? msg.inspectCap
          : summary.statusQuoCap);
      const trialRollup = simulateSingleTrial(
        msg.inputs,
        drawSet,
        inspectCap,
        msg.inspectTrialIndex
      );

      const response: WorkerResponse = {
        type: 'SIMULATION_RESULT',
        requestId: msg.requestId,
        summary,
        trialRollup,
        drawSet,
      };
      self.postMessage(response);
      return;
    }

    if (msg.type === 'INSPECT_TRIAL') {
      if (!cachedDrawSet) {
        throw new Error('Draw set is not initialized yet.');
      }
      const trialRollup = simulateSingleTrial(
        msg.inputs,
        cachedDrawSet,
        msg.cap,
        msg.trialIndex
      );
      const response: WorkerResponse = {
        type: 'TRIAL_INSPECTION_RESULT',
        requestId: msg.requestId,
        trialRollup,
      };
      self.postMessage(response);
    }
  } catch (err) {
    const response: WorkerResponse = {
      type: 'ERROR',
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : 'Simulation worker error.',
    };
    self.postMessage(response);
  }
};
