import { seededUniformDraw } from './math';
import { DrawMetadata, DrawSet, ExcelDrawPayload } from './types';

export function buildDrawSet(
  trials: number,
  days: number,
  seed: number,
  drawGenerationId: number,
  excelDraws: ExcelDrawPayload | null,
  forceSeeded: boolean
): { drawSet: DrawSet; metadata: DrawMetadata } {
  const totalNights = trials * days;
  const demandU = new Float64Array(totalNights);
  const cancelU = new Float64Array(totalNights);
  const resaleU = new Float64Array(totalNights);
  const noShowU = new Float64Array(totalNights);
  const disruptionU = new Float64Array(trials);

  const useExcel = !forceSeeded && excelDraws !== null;
  let extendedBeyondExcel = false;

  if (useExcel && excelDraws) {
    if (trials > excelDraws.trials || days > excelDraws.days) {
      extendedBeyondExcel = true;
    }

    for (let t = 0; t < trials; t++) {
      if (t < excelDraws.trials && excelDraws.disruptionU && t < excelDraws.disruptionU.length) {
        disruptionU[t] = excelDraws.disruptionU[t];
      } else {
        disruptionU[t] = seededUniformDraw(seed, t, 0, 99);
      }

      for (let d = 0; d < days; d++) {
        const dstIdx = t * days + d;
        if (t < excelDraws.trials && d < excelDraws.days) {
          const srcIdx = t * excelDraws.days + d;
          demandU[dstIdx] = excelDraws.demandU[srcIdx];
          cancelU[dstIdx] = excelDraws.cancelU[srcIdx];
          resaleU[dstIdx] = excelDraws.resaleU[srcIdx];
          noShowU[dstIdx] = excelDraws.noShowU[srcIdx];
        } else {
          demandU[dstIdx] = seededUniformDraw(seed, t, d, 1);
          cancelU[dstIdx] = seededUniformDraw(seed, t, d, 2);
          resaleU[dstIdx] = seededUniformDraw(seed, t, d, 3);
          noShowU[dstIdx] = seededUniformDraw(seed, t, d, 4);
        }
      }
    }
  } else {
    for (let t = 0; t < trials; t++) {
      disruptionU[t] = seededUniformDraw(seed, t, 0, 99);
      for (let d = 0; d < days; d++) {
        const idx = t * days + d;
        demandU[idx] = seededUniformDraw(seed, t, d, 1);
        cancelU[idx] = seededUniformDraw(seed, t, d, 2);
        resaleU[idx] = seededUniformDraw(seed, t, d, 3);
        noShowU[idx] = seededUniformDraw(seed, t, d, 4);
      }
    }
  }

  const source = useExcel
    ? extendedBeyondExcel
      ? 'excel-extended'
      : 'excel'
    : 'seeded';

  return {
    drawSet: {
      trials,
      days,
      demandU,
      cancelU,
      resaleU,
      noShowU,
      disruptionU,
    },
    metadata: {
      source,
      seed,
      drawGenerationId,
      requestedTrials: trials,
      requestedDays: days,
      excelFileName: useExcel ? excelDraws?.fileName : undefined,
      excelTrials: useExcel ? excelDraws?.trials : undefined,
      excelDays: useExcel ? excelDraws?.days : undefined,
      extendedBeyondExcel,
    },
  };
}
