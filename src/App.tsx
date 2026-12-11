import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, KeyRound, Luggage, Upload } from 'lucide-react';
import { ControlsPanel } from './components/ControlsPanel';
import { FollowOneNight } from './components/FollowOneNight';
import { DemoScenario, QuickDemos } from './components/QuickDemos';
import { ResultsDashboard } from './components/ResultsDashboard';
import { WorkbookView } from './components/WorkbookView';
import { buildDrawSet } from './engine/draws';
import { exportWorkbookToArrayBuffer, parseWorkbookBuffer } from './engine/excel';
import {
  BASELINE_INPUTS,
  detectActivePreset,
  explainEditImpact,
  PRESET_DEFINITIONS,
  validateInputs,
} from './engine/presets';
import {
  computeDemandAdjustment,
  getEffectivePolicies,
  runSimulation,
  simulateSingleTrial,
} from './engine/simulator';
import {
  ComparisonSnapshot,
  DrawSet,
  EditImpactExplanation,
  ExcelDrawPayload,
  PresetId,
  SavedScenario,
  SimulationInputs,
  SimulationSummary,
  TrialRollup,
} from './engine/types';
import type { WorkerRequest, WorkerResponse } from './worker/simulation.worker';

type ActiveView = 'results' | 'night' | 'demos' | 'workbook';

const STORAGE_KEY = 'hotel-booking-lab:scenarios:v1';
const LOBBY_IMAGE_PATH = '/src/assets/images/hotel_boutique_lobby_1797008372358.jpg';

function loadSavedScenarios(): SavedScenario[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('results');
  const [inputs, setInputs] = useState<SimulationInputs>(() => ({
    ...BASELINE_INPUTS,
    candidateCaps: [...BASELINE_INPUTS.candidateCaps],
    weekendDays: [...BASELINE_INPUTS.weekendDays],
  }));

  const [drawGenerationId, setDrawGenerationId] = useState(1);
  const [excelPayload, setExcelPayload] = useState<ExcelDrawPayload | null>(null);
  const [forceSeeded, setForceSeeded] = useState(false);

  // Compute immediate initial baseline synchronously so first paint is complete
  const initialData = useMemo(() => {
    const { drawSet, metadata } = buildDrawSet(
      BASELINE_INPUTS.trials,
      BASELINE_INPUTS.analysisDays,
      BASELINE_INPUTS.seed,
      1,
      null,
      false
    );
    const summary = runSimulation(BASELINE_INPUTS, drawSet, metadata);
    const inspectCap = summary.recommendedCap ?? BASELINE_INPUTS.physicalRooms;
    const trialRollup = simulateSingleTrial(BASELINE_INPUTS, drawSet, inspectCap, 0);
    return { drawSet, summary, trialRollup };
  }, []);

  const [validSummary, setValidSummary] = useState<SimulationSummary>(initialData.summary);
  const [currentDrawSet, setCurrentDrawSet] = useState<DrawSet>(initialData.drawSet);
  const [trialRollup, setTrialRollup] = useState<TrialRollup>(initialData.trialRollup);
  const [baselineSnapshot, setBaselineSnapshot] = useState<ComparisonSnapshot>({
    label: 'Workbook baseline',
    inputs: {
      ...BASELINE_INPUTS,
      candidateCaps: [...BASELINE_INPUTS.candidateCaps],
      weekendDays: [...BASELINE_INPUTS.weekendDays],
    },
    summary: initialData.summary,
  });

  const [lastValidInputs, setLastValidInputs] = useState<SimulationInputs>(BASELINE_INPUTS);
  const [editExplanation, setEditExplanation] = useState<EditImpactExplanation | null>(null);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [activeDemoId, setActiveDemoId] = useState<string | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<SavedScenario[]>(loadSavedScenarios);
  const [imageError, setImageError] = useState(false);

  const [inspectTrialIndex, setInspectTrialIndex] = useState(0);
  const [inspectNightIndex, setInspectNightIndex] = useState(0);
  const [inspectCap, setInspectCap] = useState<number>(
    initialData.summary.recommendedCap ?? BASELINE_INPUTS.physicalRooms
  );

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const prevValidInputsRef = useRef<SimulationInputs>(BASELINE_INPUTS);
  const prevValidSummaryRef = useRef<SimulationSummary>(initialData.summary);

  const validationErrors = useMemo(() => validateInputs(inputs), [inputs]);
  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const activePreset: PresetId = useMemo(
    () => detectActivePreset(inputs, baselineSnapshot.inputs),
    [inputs, baselineSnapshot.inputs]
  );

  const demandAdjustment = useMemo(() => computeDemandAdjustment(inputs), [inputs]);

  // Initialize Web Worker
  useEffect(() => {
    const worker = new Worker(new URL('./worker/simulation.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'SIMULATION_RESULT') {
        if (msg.requestId !== requestIdRef.current) return;
        const prevInputs = prevValidInputsRef.current;
        const prevSummary = prevValidSummaryRef.current;

        setValidSummary(msg.summary);
        setTrialRollup(msg.trialRollup);
        setCurrentDrawSet(msg.drawSet);
        setIsRecalculating(false);

        const explanation = explainEditImpact(
          prevInputs,
          msg.summary.inputs,
          prevSummary,
          msg.summary
        );
        setEditExplanation(explanation);

        prevValidInputsRef.current = msg.summary.inputs;
        prevValidSummaryRef.current = msg.summary;
        setLastValidInputs(msg.summary.inputs);
      } else if (msg.type === 'TRIAL_INSPECTION_RESULT') {
        setTrialRollup(msg.trialRollup);
      } else if (msg.type === 'ERROR') {
        setIsRecalculating(false);
      }
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // Trigger simulation in Web Worker whenever valid inputs or draw parameters change
  const dispatchSimulation = useCallback(
    (
      nextInputs: SimulationInputs,
      nextDrawGenId: number,
      nextForceSeeded: boolean,
      nextInspectCap: number,
      nextInspectTrial: number
    ) => {
      const worker = workerRef.current;
      if (!worker) return;
      const reqId = ++requestIdRef.current;
      setIsRecalculating(true);
      const payload: WorkerRequest = {
        type: 'RUN_SIMULATION',
        requestId: reqId,
        inputs: nextInputs,
        drawGenerationId: nextDrawGenId,
        forceSeeded: nextForceSeeded,
        inspectCap: nextInspectCap,
        inspectTrialIndex: nextInspectTrial,
      };
      worker.postMessage(payload);
    },
    []
  );

  const handleUpdateInputs = useCallback(
    (patch: Partial<SimulationInputs>) => {
      setActiveDemoId(null);
      const next: SimulationInputs = {
        ...inputs,
        ...patch,
        candidateCaps: patch.candidateCaps ? [...patch.candidateCaps] : [...inputs.candidateCaps],
        weekendDays: patch.weekendDays ? [...patch.weekendDays] : [...inputs.weekendDays],
      };

      setInputs(next);

      const errs = validateInputs(next);
      if (Object.keys(errs).length === 0) {
        const seedChanged =
          patch.seed !== undefined && Number.isInteger(patch.seed) && patch.seed !== inputs.seed;
        const nextDrawGenId = seedChanged ? drawGenerationId + 1 : drawGenerationId;
        const nextForceSeeded = seedChanged ? true : forceSeeded;

        if (seedChanged) {
          setDrawGenerationId(nextDrawGenId);
          setForceSeeded(true);
        }

        const validCaps = getEffectivePolicies(next);
        const safeCap = validCaps.includes(inspectCap)
          ? inspectCap
          : validCaps[0] ?? next.physicalRooms;
        const safeTrial = Math.min(inspectTrialIndex, next.trials - 1);
        setInspectCap(safeCap);
        setInspectTrialIndex(safeTrial);
        setInspectNightIndex((n) => Math.min(n, next.analysisDays - 1));
        dispatchSimulation(next, nextDrawGenId, nextForceSeeded, safeCap, safeTrial);
      }
    },
    [dispatchSimulation, drawGenerationId, forceSeeded, inputs, inspectCap, inspectTrialIndex]
  );

  const handleSelectPreset = useCallback(
    (presetId: Exclude<PresetId, 'custom'>) => {
      setActiveDemoId(null);
      const def = PRESET_DEFINITIONS.find((p) => p.id === presetId);
      if (!def) return;
      const base = baselineSnapshot.inputs;
      const next = def.build(base, {
        lower: inputs.lowerWalkMultiplier,
        higher: inputs.higherWalkMultiplier,
      });
      // Keep current seed & draw source unless baseline reset
      next.seed = inputs.seed;
      setInputs(next);
      dispatchSimulation(next, drawGenerationId, forceSeeded, inspectCap, inspectTrialIndex);
    },
    [
      baselineSnapshot.inputs,
      dispatchSimulation,
      drawGenerationId,
      forceSeeded,
      inputs.higherWalkMultiplier,
      inputs.lowerWalkMultiplier,
      inputs.seed,
      inspectCap,
      inspectTrialIndex,
    ]
  );

  const handleGenerateNewDraws = useCallback(() => {
    setActiveDemoId(null);
    const nextSeed = Math.floor(Math.random() * 900000) + 100000;
    const nextGenId = drawGenerationId + 1;
    setDrawGenerationId(nextGenId);
    setForceSeeded(true);
    const nextInputs: SimulationInputs = {
      ...(hasValidationErrors ? lastValidInputs : inputs),
      seed: nextSeed,
    };
    setInputs(nextInputs);
    dispatchSimulation(nextInputs, nextGenId, true, inspectCap, inspectTrialIndex);
  }, [
    dispatchSimulation,
    drawGenerationId,
    hasValidationErrors,
    inputs,
    inspectCap,
    inspectTrialIndex,
    lastValidInputs,
  ]);

  const handleResetDefaults = useCallback(() => {
    setActiveDemoId(null);
    const workbookInputs = excelPayload?.parsedInputs
      ? {
          ...BASELINE_INPUTS,
          ...excelPayload.parsedInputs,
          candidateCaps: excelPayload.parsedInputs.candidateCaps
            ? [...excelPayload.parsedInputs.candidateCaps]
            : [...BASELINE_INPUTS.candidateCaps],
          weekendDays: [...BASELINE_INPUTS.weekendDays],
        }
      : {
          ...BASELINE_INPUTS,
          candidateCaps: [...BASELINE_INPUTS.candidateCaps],
          weekendDays: [...BASELINE_INPUTS.weekendDays],
        };

    const nextGenId = drawGenerationId + 1;
    const nextForceSeeded = false;
    setDrawGenerationId(nextGenId);
    setForceSeeded(nextForceSeeded);
    setInputs(workbookInputs);
    setEditExplanation(null);
    setInspectTrialIndex(0);
    setInspectNightIndex(0);

    const { drawSet, metadata } = buildDrawSet(
      workbookInputs.trials,
      workbookInputs.analysisDays,
      workbookInputs.seed,
      nextGenId,
      excelPayload,
      nextForceSeeded
    );
    const freshBaselineSummary = runSimulation(workbookInputs, drawSet, metadata);
    setBaselineSnapshot({
      label: excelPayload ? `Excel baseline (${excelPayload.fileName})` : 'Workbook baseline',
      inputs: workbookInputs,
      summary: freshBaselineSummary,
    });

    const nextCap = freshBaselineSummary.recommendedCap ?? workbookInputs.physicalRooms;
    setInspectCap(nextCap);
    dispatchSimulation(workbookInputs, nextGenId, nextForceSeeded, nextCap, 0);
  }, [dispatchSimulation, drawGenerationId, excelPayload]);

  const handleUploadExcel = useCallback(
    async (file: File) => {
      const buffer = await file.arrayBuffer();
      const parsed = parseWorkbookBuffer(buffer, file.name);
      if (!parsed.ok || !parsed.payload) {
        return { ok: false, error: parsed.error, warnings: parsed.warnings };
      }

      const payload = parsed.payload;
      setExcelPayload(payload);
      setForceSeeded(false);
      const nextGenId = drawGenerationId + 1;
      setDrawGenerationId(nextGenId);

      // Push Excel draws into worker
      workerRef.current?.postMessage({
        type: 'SET_EXCEL_DRAWS',
        requestId: ++requestIdRef.current,
        excelDraws: payload,
      } satisfies WorkerRequest);

      const mergedInputs: SimulationInputs = {
        ...BASELINE_INPUTS,
        ...payload.parsedInputs,
        trials: payload.parsedInputs?.trials ?? payload.trials,
        analysisDays: payload.parsedInputs?.analysisDays ?? payload.days,
        candidateCaps: payload.parsedInputs?.candidateCaps
          ? [...payload.parsedInputs.candidateCaps]
          : [...BASELINE_INPUTS.candidateCaps],
        weekendDays: [...BASELINE_INPUTS.weekendDays],
      };

      const { drawSet, metadata } = buildDrawSet(
        mergedInputs.trials,
        mergedInputs.analysisDays,
        mergedInputs.seed,
        nextGenId,
        payload,
        false
      );
      const excelBaselineSummary = runSimulation(mergedInputs, drawSet, metadata);
      setBaselineSnapshot({
        label: `Excel baseline (${payload.fileName})`,
        inputs: mergedInputs,
        summary: excelBaselineSummary,
      });

      setInputs(mergedInputs);
      setActiveDemoId(null);
      setEditExplanation(null);
      const nextCap = excelBaselineSummary.recommendedCap ?? mergedInputs.physicalRooms;
      setInspectCap(nextCap);
      dispatchSimulation(mergedInputs, nextGenId, false, nextCap, 0);

      return { ok: true, warnings: parsed.warnings };
    },
    [dispatchSimulation, drawGenerationId]
  );

  const handleToggleUseExcel = useCallback(
    (useExcel: boolean) => {
      const nextForceSeeded = !useExcel;
      const nextGenId = drawGenerationId + 1;
      setForceSeeded(nextForceSeeded);
      setDrawGenerationId(nextGenId);
      const currentValid = hasValidationErrors ? lastValidInputs : inputs;
      dispatchSimulation(currentValid, nextGenId, nextForceSeeded, inspectCap, inspectTrialIndex);
    },
    [
      dispatchSimulation,
      drawGenerationId,
      hasValidationErrors,
      inputs,
      inspectCap,
      inspectTrialIndex,
      lastValidInputs,
    ]
  );

  const handleExportWorkbook = useCallback(() => {
    const buffer = exportWorkbookToArrayBuffer(
      validSummary.inputs,
      currentDrawSet,
      validSummary,
      trialRollup
    );
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Hotel_Booking_Lab_Export.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [currentDrawSet, trialRollup, validSummary]);

  const handleInspectChange = useCallback(
    (nextCap: number, nextTrialIdx: number) => {
      setInspectCap(nextCap);
      setInspectTrialIndex(nextTrialIdx);
      const currentValid = hasValidationErrors ? lastValidInputs : inputs;
      const worker = workerRef.current;
      if (worker) {
        worker.postMessage({
          type: 'INSPECT_TRIAL',
          requestId: ++requestIdRef.current,
          inputs: currentValid,
          cap: nextCap,
          trialIndex: nextTrialIdx,
        } satisfies WorkerRequest);
      } else {
        setTrialRollup(simulateSingleTrial(currentValid, currentDrawSet, nextCap, nextTrialIdx));
      }
    },
    [currentDrawSet, hasValidationErrors, inputs, lastValidInputs]
  );

  const handleRunDemo = useCallback(
    (demo: DemoScenario) => {
      const demoInputs = demo.buildInputs(baselineSnapshot.inputs);
      setActiveDemoId(demo.id);
      setInputs(demoInputs);
      dispatchSimulation(demoInputs, drawGenerationId, forceSeeded, inspectCap, inspectTrialIndex);
    },
    [
      baselineSnapshot.inputs,
      dispatchSimulation,
      drawGenerationId,
      forceSeeded,
      inspectCap,
      inspectTrialIndex,
    ]
  );

  const handleSaveScenario = useCallback(
    (name: string) => {
      const currentValid = hasValidationErrors ? lastValidInputs : inputs;
      const newScenario: SavedScenario = {
        id: `${Date.now()}`,
        name,
        createdAt: Date.now(),
        inputs: {
          ...currentValid,
          candidateCaps: [...currentValid.candidateCaps],
          weekendDays: [...currentValid.weekendDays],
        },
      };
      const updated = [newScenario, ...savedScenarios].slice(0, 12);
      setSavedScenarios(updated);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage quota issues
      }
    },
    [hasValidationErrors, inputs, lastValidInputs, savedScenarios]
  );

  const handleLoadScenario = useCallback(
    (scenario: SavedScenario) => {
      setActiveDemoId(null);
      const loaded: SimulationInputs = {
        ...scenario.inputs,
        candidateCaps: [...scenario.inputs.candidateCaps],
        weekendDays: [...scenario.inputs.weekendDays],
      };
      setInputs(loaded);
      dispatchSimulation(loaded, drawGenerationId, forceSeeded, inspectCap, inspectTrialIndex);
    },
    [dispatchSimulation, drawGenerationId, forceSeeded, inspectCap, inspectTrialIndex]
  );

  const handleDeleteScenario = useCallback(
    (id: string) => {
      const updated = savedScenarios.filter((s) => s.id !== id);
      setSavedScenarios(updated);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage quota issues
      }
    },
    [savedScenarios]
  );

  const availableCaps = useMemo(
    () => validSummary.policies.map((p) => p.cap),
    [validSummary.policies]
  );

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#2E1E17] flex flex-col">
      {/* Top Bar Contract: 3 zones (wordmark, 4 single-line nav links, 1 primary action) */}
      <header className="bg-white border-b border-[#DFD7C8]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('results');
            }}
            className="font-display text-xl font-semibold tracking-tight text-[#163628] whitespace-nowrap shrink-0"
          >
            Hotel Booking Lab
          </a>

          <nav
            aria-label="Primary workspace views"
            className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
          >
            {(
              [
                { id: 'results', label: 'Results' },
                { id: 'night', label: 'Follow One Night' },
                { id: 'demos', label: 'Quick Demos' },
                { id: 'workbook', label: 'Workbook' },
              ] as const
            ).map((tab) => {
              const active = activeView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#163628] ${
                    active
                      ? 'border-[#163628] text-[#163628]'
                      : 'border-transparent text-[#5B4336] hover:text-[#163628]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="hidden sm:flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('workbook')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#163628] text-[#FAF7F2] hover:bg-[#1F4A37] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Import Workbook
            </button>
          </div>
        </div>
      </header>

      {/* Boutique Hotel Opening Strip */}
      <section className="bg-[#163628] text-[#FAF7F2] border-b border-[#0F261C]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-3">
            <p className="text-xs text-[#C8A564] tracking-wide">
              MBA Revenue Management Simulation · Monte Carlo Overbooking Model
            </p>
            <h1
              className="font-display text-2xl sm:text-3xl font-semibold text-[#FAF7F2] leading-tight"
              style={{ textWrap: 'balance' }}
            >
              Given my room prices, booking behavior, and risk limit, how many reservations should I
              accept each night?
            </h1>
            <div className="pt-1 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#E8E0D1]">
              <span className="inline-flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#C8A564]" aria-hidden="true" />
                {validSummary.inputs.physicalRooms} physical rooms vs. candidate booking caps
              </span>
              <span className="inline-flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#C8A564]" aria-hidden="true" />
                {validSummary.inputs.analysisDays}-night horizon across{' '}
                {validSummary.inputs.trials.toLocaleString()} simulated periods
              </span>
              <span className="inline-flex items-center gap-2">
                <Luggage className="w-4 h-4 text-[#C8A564]" aria-hidden="true" />
                Walks: guest parties moved to another hotel
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="h-44 lg:h-full min-h-[168px] rounded-lg overflow-hidden border border-[#C8A564]/30 bg-[#0F261C] relative">
              {!imageError ? (
                <img
                  src={LOBBY_IMAGE_PATH}
                  alt="Unbranded boutique hotel lobby in deep forest green, walnut, brass, and warm ivory travertine"
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#163628] to-[#0F261C] p-4 text-center">
                  <div className="space-y-1">
                    <KeyRound className="w-6 h-6 text-[#C8A564] mx-auto" aria-hidden="true" />
                    <p className="font-display text-sm text-[#FAF7F2]">
                      Boutique Hospitality Model
                    </p>
                  </div>
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0F261C]/35 via-transparent to-transparent pointer-events-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Workspace: Controls beside Results on desktop, above Results on mobile */}
      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[370px_minmax(0,1fr)] gap-6 items-start">
          <ControlsPanel
            inputs={inputs}
            errors={validationErrors}
            activePreset={activePreset}
            drawMetadata={validSummary.drawMetadata}
            demandMultiplier={demandAdjustment.demandMultiplier}
            effectiveWeekdayMean={demandAdjustment.effectiveWeekdayMean}
            effectiveWeekendMean={demandAdjustment.effectiveWeekendMean}
            onUpdateInputs={handleUpdateInputs}
            onSelectPreset={handleSelectPreset}
            onGenerateNewDraws={handleGenerateNewDraws}
            onResetDefaults={handleResetDefaults}
          />

          <div className="min-w-0">
            {activeView === 'results' && (
              <ResultsDashboard
                summary={validSummary}
                baselineSnapshot={baselineSnapshot}
                editExplanation={editExplanation}
                isRecalculating={isRecalculating}
                hasValidationErrors={hasValidationErrors}
                savedScenarios={savedScenarios}
                onSaveScenario={handleSaveScenario}
                onLoadScenario={handleLoadScenario}
                onDeleteScenario={handleDeleteScenario}
                onResetDefaults={handleResetDefaults}
              />
            )}

            {activeView === 'night' && (
              <FollowOneNight
                inputs={validSummary.inputs}
                availableCaps={availableCaps}
                selectedCap={inspectCap}
                selectedTrialIndex={inspectTrialIndex}
                selectedNightIndex={inspectNightIndex}
                trialRollup={trialRollup}
                onSelectCap={(cap) => handleInspectChange(cap, inspectTrialIndex)}
                onSelectTrial={(tIdx) => handleInspectChange(inspectCap, tIdx)}
                onSelectNight={setInspectNightIndex}
              />
            )}

            {activeView === 'demos' && (
              <QuickDemos
                activeDemoId={activeDemoId}
                currentSummary={validSummary}
                baselineSnapshot={baselineSnapshot}
                onRunDemo={handleRunDemo}
                onResetBaseline={handleResetDefaults}
              />
            )}

            {activeView === 'workbook' && (
              <WorkbookView
                inputs={validSummary.inputs}
                drawMetadata={validSummary.drawMetadata}
                excelPayload={excelPayload}
                forceSeeded={forceSeeded}
                onUploadFile={handleUploadExcel}
                onToggleUseExcel={handleToggleUseExcel}
                onExportWorkbook={handleExportWorkbook}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
