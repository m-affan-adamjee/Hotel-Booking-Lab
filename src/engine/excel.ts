import * as XLSX from 'xlsx';
import {
  DrawSet,
  ExcelDrawPayload,
  SimulationInputs,
  SimulationSummary,
  TrialRollup,
  Weekday,
} from './types';
import { WEEKDAYS } from './presets';

const REQUIRED_SHEETS = ['Inputs', 'Daily', 'Trials', 'Results', 'Checks'] as const;

export interface ExcelParseResult {
  ok: boolean;
  error?: string;
  warnings: string[];
  payload?: ExcelDrawPayload;
}

function findSheetCaseInsensitive(wb: XLSX.WorkBook, target: string): string | undefined {
  const lower = target.toLowerCase();
  return wb.SheetNames.find((name) => name.trim().toLowerCase() === lower);
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
}

function parseNumeric(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[$,%\s,]/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (Number.isFinite(n)) {
      return val.includes('%') ? n / 100 : n;
    }
  }
  return null;
}

function validateUniformColumn(values: number[], label: string): string | null {
  if (values.length === 0) return `No numeric rows found for ${label}.`;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v) || v < 0 || v > 1) {
      return `${label} draw at row ${i + 1} (${v}) is outside the valid [0, 1] uniform range.`;
    }
  }
  return null;
}

export function parseWorkbookBuffer(buffer: ArrayBuffer, fileName: string): ExcelParseResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, { type: 'array' });
  } catch (err) {
    return {
      ok: false,
      error: `Could not read Excel file "${fileName}": ${err instanceof Error ? err.message : 'Invalid XLSX format.'}`,
      warnings: [],
    };
  }

  const missingSheets: string[] = [];
  const sheetMap: Record<string, string> = {};
  for (const req of REQUIRED_SHEETS) {
    const found = findSheetCaseInsensitive(wb, req);
    if (!found) {
      missingSheets.push(req);
    } else {
      sheetMap[req] = found;
    }
  }

  if (missingSheets.length > 0) {
    return {
      ok: false,
      error: `Missing required workbook sheet(s): ${missingSheets.join(', ')}. Expected sheets: Inputs, Daily, Trials, Results, Checks.`,
      warnings: [],
    };
  }

  const warnings: string[] = [];
  const parsedInputs: Partial<SimulationInputs> = {};

  // 1. Parse Inputs sheet (key-value scan)
  const inputsSheet = wb.Sheets[sheetMap['Inputs']];
  const inputRows = XLSX.utils.sheet_to_json<unknown[]>(inputsSheet, { header: 1, defval: null });
  for (const row of inputRows) {
    if (!Array.isArray(row) || row.length < 2) continue;
    for (let col = 0; col < row.length - 1; col++) {
      const label = normalizeHeader(row[col]);
      if (!label) continue;
      const rawVal = row[col + 1];
      const numVal = parseNumeric(rawVal);

      if (label.includes('physical') && label.includes('room') && numVal !== null) {
        parsedInputs.physicalRooms = Math.round(numVal);
      } else if (label.includes('analysis') && (label.includes('day') || label.includes('period')) && numVal !== null) {
        parsedInputs.analysisDays = Math.round(numVal);
      } else if ((label === 'trials' || label.includes('trial count') || label.includes('simulated periods')) && numVal !== null) {
        parsedInputs.trials = Math.round(numVal);
      } else if (label.includes('weekday') && label.includes('demand') && numVal !== null) {
        parsedInputs.weekdayDemandMean = numVal;
      } else if (label.includes('weekend') && label.includes('demand') && numVal !== null) {
        parsedInputs.weekendDemandMean = numVal;
      } else if (label.includes('std') && numVal !== null) {
        parsedInputs.demandStdDev = numVal;
      } else if (label.includes('cancel') && numVal !== null) {
        parsedInputs.cancellationRate = numVal > 1 ? numVal / 100 : numVal;
      } else if (label.includes('resale') && numVal !== null) {
        parsedInputs.resaleProbability = numVal > 1 ? numVal / 100 : numVal;
      } else if ((label.includes('no show') || label.includes('noshow')) && !label.includes('disrupt') && numVal !== null) {
        parsedInputs.noShowRate = numVal > 1 ? numVal / 100 : numVal;
      } else if ((label.includes('room price') || label.includes('average nightly')) && numVal !== null) {
        parsedInputs.roomPrice = numVal;
      } else if (label.includes('housekeeping') && numVal !== null) {
        parsedInputs.housekeepingCost = numVal;
      } else if (label.includes('partner') && !label.includes('multiplier') && numVal !== null) {
        parsedInputs.partnerRoomCost = numVal;
      } else if ((label.includes('transport') || label.includes('compensation')) && numVal !== null) {
        parsedInputs.transportCompensation = numVal;
      } else if (label.includes('walk threshold') && numVal !== null) {
        parsedInputs.walkThreshold = Math.round(numVal);
      } else if ((label.includes('risk tolerance') || label.includes('breach limit')) && numVal !== null) {
        parsedInputs.riskTolerance = numVal > 1 ? numVal / 100 : numVal;
      } else if (label.includes('seed') && numVal !== null) {
        parsedInputs.seed = Math.round(numVal);
      } else if (label.includes('candidate') && label.includes('cap') && typeof rawVal === 'string') {
        const caps = rawVal
          .split(/[,;\s]+/)
          .map((s) => Math.round(Number(s)))
          .filter((n) => Number.isFinite(n) && n > 0);
        if (caps.length > 0) parsedInputs.candidateCaps = caps;
      } else if (label.includes('starting weekday') && typeof rawVal === 'string') {
        const match = WEEKDAYS.find((w) => rawVal.trim().toLowerCase().startsWith(w.toLowerCase()));
        if (match) parsedInputs.startingWeekday = match as Weekday;
      }
    }
  }

  // 2. Scan Daily (and all sheets) for stored uniform random draws
  let bestDraws: {
    trials: number;
    days: number;
    demandU: Float64Array;
    cancelU: Float64Array;
    resaleU: Float64Array;
    noShowU: Float64Array;
    disruptionU?: Float64Array;
  } | null = null;

  const candidateSheetNames = [sheetMap['Daily'], sheetMap['Trials'], ...wb.SheetNames.filter((s) => s !== sheetMap['Daily'] && s !== sheetMap['Trials'])];

  for (const sName of candidateSheetNames) {
    const sheet = wb.Sheets[sName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null });
    if (rows.length < 2) continue;

    // Find header row within first 10 rows
    let headerIdx = -1;
    let demandCol = -1;
    let cancelCol = -1;
    let resaleCol = -1;
    let noShowCol = -1;
    let trialCol = -1;
    let nightCol = -1;
    let disruptCol = -1;

    for (let r = 0; r < Math.min(10, rows.length); r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;
      let dC = -1, cC = -1, rC = -1, nC = -1, tC = -1, dayC = -1, disC = -1;
      for (let c = 0; c < row.length; c++) {
        const h = normalizeHeader(row[c]);
        if (!h) continue;
        if ((h.includes('demand') && (h.includes('u') || h.includes('draw') || h.includes('rand'))) || h === 'u demand' || h === 'demand draw') {
          dC = c;
        } else if ((h.includes('cancel') && (h.includes('u') || h.includes('draw') || h.includes('rand'))) || h === 'u cancel' || h === 'cancel draw') {
          cC = c;
        } else if ((h.includes('resale') && (h.includes('u') || h.includes('draw') || h.includes('rand'))) || h === 'u resale' || h === 'resale draw') {
          rC = c;
        } else if (((h.includes('no show') || h.includes('noshow')) && (h.includes('u') || h.includes('draw') || h.includes('rand'))) || h === 'u noshow' || h === 'noshow draw') {
          nC = c;
        } else if (h === 'trial' || h === 'trial id' || h === 'trial number') {
          tC = c;
        } else if (h === 'night' || h === 'day' || h === 'night number') {
          dayC = c;
        } else if (h.includes('disrupt') && (h.includes('u') || h.includes('draw') || h.includes('rand'))) {
          disC = c;
        }
      }

      if (dC >= 0 && cC >= 0 && rC >= 0 && nC >= 0) {
        headerIdx = r;
        demandCol = dC;
        cancelCol = cC;
        resaleCol = rC;
        noShowCol = nC;
        trialCol = tC;
        nightCol = dayC;
        disruptCol = disC;
        break;
      }
    }

    if (headerIdx < 0) continue;

    const dVals: number[] = [];
    const cVals: number[] = [];
    const rVals: number[] = [];
    const nVals: number[] = [];
    const tVals: number[] = [];
    const dayVals: number[] = [];
    const disVals: number[] = [];

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;
      const dv = parseNumeric(row[demandCol]);
      const cv = parseNumeric(row[cancelCol]);
      const rv = parseNumeric(row[resaleCol]);
      const nv = parseNumeric(row[noShowCol]);
      if (dv === null || cv === null || rv === null || nv === null) continue;

      dVals.push(dv);
      cVals.push(cv);
      rVals.push(rv);
      nVals.push(nv);

      if (trialCol >= 0) {
        const tv = parseNumeric(row[trialCol]);
        if (tv !== null) tVals.push(Math.round(tv));
      }
      if (nightCol >= 0) {
        const dayv = parseNumeric(row[nightCol]);
        if (dayv !== null) dayVals.push(Math.round(dayv));
      }
      if (disruptCol >= 0) {
        const disv = parseNumeric(row[disruptCol]);
        if (disv !== null) disVals.push(disv);
      }
    }

    if (dVals.length === 0) continue;

    // Validate [0, 1] range for every draw channel
    for (const [vals, label] of [
      [dVals, 'Demand'],
      [cVals, 'Cancellation'],
      [rVals, 'Resale'],
      [nVals, 'No-show'],
    ] as const) {
      const err = validateUniformColumn(vals, label);
      if (err) {
        return { ok: false, error: err, warnings: [] };
      }
    }

    let days = parsedInputs.analysisDays ?? 30;
    if (dayVals.length === dVals.length) {
      const maxDay = Math.max(...dayVals);
      const minDay = Math.min(...dayVals);
      if (minDay >= 1 && maxDay >= 1) days = maxDay;
    }

    let trials = Math.floor(dVals.length / days);
    if (tVals.length === dVals.length) {
      const maxTrial = Math.max(...tVals);
      if (maxTrial >= 1 && maxTrial * days <= dVals.length) {
        trials = maxTrial;
      }
    }

    if (trials < 1) {
      trials = 1;
      days = dVals.length;
    }

    const totalNeeded = trials * days;
    const demandU = Float64Array.from(dVals.slice(0, totalNeeded));
    const cancelU = Float64Array.from(cVals.slice(0, totalNeeded));
    const resaleU = Float64Array.from(rVals.slice(0, totalNeeded));
    const noShowU = Float64Array.from(nVals.slice(0, totalNeeded));

    let disruptionU: Float64Array | undefined;
    if (disVals.length >= trials) {
      const err = validateUniformColumn(disVals.slice(0, trials), 'Disruption');
      if (err) return { ok: false, error: err, warnings: [] };
      disruptionU = Float64Array.from(disVals.slice(0, trials));
    }

    bestDraws = { trials, days, demandU, cancelU, resaleU, noShowU, disruptionU };
    break;
  }

  // Also check Trials sheet for disruption draws if Daily didn't include them
  if (bestDraws && !bestDraws.disruptionU) {
    const trialsSheet = wb.Sheets[sheetMap['Trials']];
    const tRows = XLSX.utils.sheet_to_json<unknown[]>(trialsSheet, { header: 1, defval: null });
    if (tRows.length >= 2) {
      const header = Array.isArray(tRows[0]) ? tRows[0] : [];
      const disCol = header.findIndex((c) => {
        const h = normalizeHeader(c);
        return h.includes('disrupt') && (h.includes('u') || h.includes('draw') || h.includes('rand'));
      });
      if (disCol >= 0) {
        const disVals: number[] = [];
        for (let r = 1; r < tRows.length; r++) {
          const row = tRows[r];
          if (!Array.isArray(row)) continue;
          const v = parseNumeric(row[disCol]);
          if (v !== null) disVals.push(v);
        }
        if (disVals.length >= bestDraws.trials) {
          const err = validateUniformColumn(disVals.slice(0, bestDraws.trials), 'Disruption');
          if (err) return { ok: false, error: err, warnings: [] };
          bestDraws.disruptionU = Float64Array.from(disVals.slice(0, bestDraws.trials));
        }
      }
    }
  }

  if (!bestDraws) {
    return {
      ok: false,
      error:
        'All 5 sheets were found, but no uniform draw columns (Demand U, Cancel U, Resale U, No-show U in [0, 1]) were detected in Daily or Trials.',
      warnings: [],
    };
  }

  if (bestDraws.trials < 100) {
    warnings.push(
      `Workbook contained ${bestDraws.trials} trial(s) × ${bestDraws.days} night(s) of stored draws. Additional trials beyond ${bestDraws.trials} will be filled using the seeded generator.`
    );
  }

  return {
    ok: true,
    warnings,
    payload: {
      ...bestDraws,
      fileName,
      sheetNames: wb.SheetNames,
      parsedInputs,
    },
  };
}

/**
 * Exports a complete 5-sheet XLSX workbook matching the Inputs / Daily / Trials / Results / Checks blueprint
 * so users can inspect or re-import draws and results in Excel.
 */
export function exportWorkbookToArrayBuffer(
  inputs: SimulationInputs,
  drawSet: DrawSet,
  summary: SimulationSummary,
  sampleTrial: TrialRollup
): ArrayBuffer {
  const wb = XLSX.utils.book_new();

  // 1. Inputs sheet
  const inputsAoA: unknown[][] = [
    ['Parameter', 'Value', 'Unit / Note'],
    ['Physical rooms', inputs.physicalRooms, 'rooms'],
    ['Candidate caps', inputs.candidateCaps.join(', '), 'reservations/night'],
    ['Analysis period', inputs.analysisDays, 'nights'],
    ['Trials', inputs.trials, 'simulated periods'],
    ['Starting weekday', inputs.startingWeekday, 'calendar anchor'],
    ['Weekend days', inputs.weekendDays.join(', '), 'higher demand nights'],
    ['Random seed', inputs.seed, 'integer seed'],
    ['Weekday demand mean', inputs.weekdayDemandMean, 'requests/night'],
    ['Weekend demand mean', inputs.weekendDemandMean, 'requests/night'],
    ['Demand std dev', inputs.demandStdDev, 'requests'],
    ['Cancellation rate', inputs.cancellationRate, 'probability'],
    ['Resale probability', inputs.resaleProbability, 'probability'],
    ['No-show rate', inputs.noShowRate, 'probability'],
    ['Room price', inputs.roomPrice, '$/night'],
    ['Housekeeping cost', inputs.housekeepingCost, '$/occupied room'],
    ['Partner room cost', inputs.partnerRoomCost, '$/walk'],
    ['Transport and compensation', inputs.transportCompensation, '$/walk'],
    ['Walk threshold', inputs.walkThreshold, 'walks/night'],
    ['Risk tolerance', inputs.riskTolerance, 'maximum probability'],
    ['Risk measure', inputs.riskMeasure, 'period or night'],
    ['Downside percentile', inputs.downsidePercentile, 'quantile'],
    ['Confidence level', inputs.confidenceLevel, 'Wilson interval'],
    ['Disruption enabled', inputs.disruptionEnabled ? 'Yes' : 'No', 'boolean'],
    ['Disruption probability', inputs.disruptionProbability, 'per period'],
    ['Disruption start night', inputs.disruptionStartNight, '1-indexed'],
    ['Disruption end night', inputs.disruptionEndNight, '1-indexed'],
    ['Disruption no-show rate', inputs.disruptionNoShowRate, 'probability'],
    ['Disruption partner cost multiplier', inputs.disruptionPartnerCostMultiplier, 'multiplier'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(inputsAoA), 'Inputs');

  // 2. Daily sheet (all trial-night uniform draws for exact round-trip parity)
  const dailyRows: unknown[][] = [
    ['Trial', 'Night', 'Demand U', 'Cancel U', 'Resale U', 'No-show U'],
  ];
  for (let t = 0; t < drawSet.trials; t++) {
    for (let d = 0; d < drawSet.days; d++) {
      const idx = t * drawSet.days + d;
      dailyRows.push([
        t + 1,
        d + 1,
        drawSet.demandU[idx],
        drawSet.cancelU[idx],
        drawSet.resaleU[idx],
        drawSet.noShowU[idx],
      ]);
    }
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dailyRows), 'Daily');

  // 3. Trials sheet (disruption uniform draws per trial + trial 1 summary)
  const trialRows: unknown[][] = [
    ['Trial', 'Disruption U', 'Sample Policy Cap', 'Sample Period Revenue', 'Sample Walks', 'Sample Breach Nights'],
  ];
  for (let t = 0; t < drawSet.trials; t++) {
    trialRows.push([
      t + 1,
      drawSet.disruptionU[t],
      t === 0 ? summary.recommendedCap ?? summary.statusQuoCap : '',
      t === 0 ? sampleTrial.totalRevenue : '',
      t === 0 ? sampleTrial.totalWalks : '',
      t === 0 ? sampleTrial.breachNights : '',
    ]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(trialRows), 'Trials');

  // 4. Results sheet
  const resultsRows: unknown[][] = [
    [
      'Booking Cap',
      'Status Quo',
      'Mean Net Revenue ($)',
      'Median Net Revenue ($)',
      `Downside P${Math.round(inputs.downsidePercentile * 100)} ($)`,
      'Gain vs Status Quo ($)',
      'Mean Walks / Period',
      'Period Breach Risk',
      'Wilson Lower',
      'Wilson Upper',
      'Night Breach Risk',
      'Feasible',
      'Recommended',
    ],
  ];
  for (const p of summary.policies) {
    resultsRows.push([
      p.cap,
      p.isStatusQuo ? 'Yes' : 'No',
      Number(p.meanRevenue.toFixed(2)),
      Number(p.medianRevenue.toFixed(2)),
      Number(p.downsideRevenue.toFixed(2)),
      Number(p.gainVsStatusQuo.toFixed(2)),
      Number(p.meanWalks.toFixed(4)),
      Number(p.periodBreachRisk.toFixed(6)),
      Number(p.wilsonInterval.lower.toFixed(6)),
      Number(p.wilsonInterval.upper.toFixed(6)),
      Number(p.nightBreachRisk.toFixed(6)),
      p.isFeasible ? 'Yes' : 'No',
      p.isRecommended ? 'Yes' : 'No',
    ]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resultsRows), 'Results');

  // 5. Checks sheet (worked example from sample trial nights)
  const checksRows: unknown[][] = [
    [
      'Night',
      'Weekday',
      'Demand',
      'Accepted',
      'Cancellations',
      'Resales',
      'Confirmed',
      'No-shows',
      'Arrivals',
      'Occupied',
      'Walks',
      'Net Revenue ($)',
      'Breach',
    ],
  ];
  for (const n of sampleTrial.nights) {
    checksRows.push([
      n.nightNumber,
      n.weekday,
      n.demand,
      n.acceptedBookings,
      n.cancellations,
      n.resales,
      n.confirmedBookings,
      n.noShows,
      n.arrivals,
      n.occupiedRooms,
      n.walks,
      Number(n.netRevenue.toFixed(2)),
      n.isBreach ? 'BREACH' : 'OK',
    ]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(checksRows), 'Checks');

  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}
