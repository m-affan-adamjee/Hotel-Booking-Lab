import React, { useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { BASELINE_INPUTS, PRESET_DEFINITIONS, WEEKDAYS } from '../engine/presets';
import {
  DrawMetadata,
  PresetId,
  SimulationInputs,
  ValidationErrors,
  Weekday,
} from '../engine/types';

interface ControlsPanelProps {
  inputs: SimulationInputs;
  errors: ValidationErrors;
  activePreset: PresetId;
  drawMetadata: DrawMetadata | null;
  demandMultiplier: number;
  effectiveWeekdayMean: number;
  effectiveWeekendMean: number;
  onUpdateInputs: (patch: Partial<SimulationInputs>) => void;
  onSelectPreset: (presetId: Exclude<PresetId, 'custom'>) => void;
  onGenerateNewDraws: () => void;
  onResetDefaults: () => void;
}

interface FieldWrapperProps {
  id: string;
  label: string;
  unit?: string;
  defaultText?: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}

function FieldWrapper({
  id,
  label,
  unit,
  defaultText,
  error,
  hint,
  children,
}: FieldWrapperProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-[#2E1E17]">
          {label}
        </label>
        <span className="text-[11px] text-[#735B4E] tabular-nums whitespace-nowrap shrink-0">
          {[unit, defaultText ? `Default ${defaultText}` : ''].filter(Boolean).join(' · ')}
        </span>
      </div>
      {children}
      {hint && !error && <p className="text-[11px] text-[#735B4E] leading-snug">{hint}</p>}
      {error && (
        <p className="text-[11px] font-medium text-[#B91C1C] leading-snug" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const inputBaseClass =
  'w-full rounded-md border border-[#D7CCB8] bg-[#FAF7F2] px-2.5 py-1.5 text-sm text-[#2E1E17] font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#163628]/30 focus:border-[#163628] transition-colors';

export const ControlsPanel: React.FC<ControlsPanelProps> = ({
  inputs,
  errors,
  activePreset,
  drawMetadata,
  demandMultiplier,
  effectiveWeekdayMean,
  effectiveWeekendMean,
  onUpdateInputs,
  onSelectPreset,
  onGenerateNewDraws,
  onResetDefaults,
}) => {
  const [newCapInput, setNewCapInput] = useState('');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    hotel: false,
    demand: false,
    costs: false,
    disruption: false,
    stats: false,
  });

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleNumberChange = (
    key: keyof SimulationInputs,
    raw: string,
    options?: { percent?: boolean; integer?: boolean }
  ) => {
    const parsed = Number(raw);
    if (raw.trim() === '' || Number.isNaN(parsed)) {
      onUpdateInputs({ [key]: NaN } as Partial<SimulationInputs>);
      return;
    }
    const val = options?.percent ? parsed / 100 : options?.integer ? Math.trunc(parsed) : parsed;
    onUpdateInputs({ [key]: val } as Partial<SimulationInputs>);
  };

  const handleCapEdit = (idx: number, raw: string) => {
    const val = Number(raw);
    const updated = [...inputs.candidateCaps];
    updated[idx] = raw.trim() === '' || !Number.isFinite(val) ? NaN : val;
    onUpdateInputs({ candidateCaps: updated });
  };

  const handleAddCap = () => {
    const val = parseInt(newCapInput.trim(), 10);
    if (!Number.isInteger(val) || val < 1 || val > 3000) return;
    if (!inputs.candidateCaps.includes(val)) {
      onUpdateInputs({
        candidateCaps: [...inputs.candidateCaps, val].sort((a, b) => a - b),
      });
    }
    setNewCapInput('');
  };

  const handleRemoveCap = (cap: number) => {
    if (inputs.candidateCaps.length <= 1) return;
    onUpdateInputs({
      candidateCaps: inputs.candidateCaps.filter((c) => c !== cap),
    });
  };

  const toggleWeekendDay = (day: Weekday) => {
    const exists = inputs.weekendDays.includes(day);
    const next = exists
      ? inputs.weekendDays.filter((d) => d !== day)
      : [...inputs.weekendDays, day];
    onUpdateInputs({ weekendDays: next });
  };

  const drawLabel =
    drawMetadata?.source === 'excel'
      ? `Original Excel draws (${drawMetadata.excelFileName})`
      : drawMetadata?.source === 'excel-extended'
      ? `Excel draws + seeded extension (${drawMetadata.excelTrials}×${drawMetadata.excelDays} covered)`
      : 'Independent simulation (seeded draws)';

  return (
    <aside
      aria-label="Simulation assumptions and controls"
      className="bg-white border border-[#DFD7C8] rounded-lg divide-y divide-[#EAE3D5]"
    >
      {/* Presets & Active Scenario Header */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#163628]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-[#163628]">
              Policy &amp; Model Controls
            </h2>
          </div>
          <button
            type="button"
            onClick={onResetDefaults}
            className="text-xs font-medium text-[#5B4336] hover:text-[#163628] underline underline-offset-4 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#163628]"
          >
            Reset defaults
          </button>
        </div>

        <div className="text-xs text-[#5B4336] flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            Scenario:{' '}
            <strong className="font-semibold text-[#2E1E17]">
              {activePreset === 'custom'
                ? 'Custom scenario'
                : PRESET_DEFINITIONS.find((p) => p.id === activePreset)?.label}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>{drawLabel}</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Scenario presets">
          {PRESET_DEFINITIONS.map((preset) => {
            const isActive = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                title={preset.shortNote}
                className={`px-2.5 py-2 text-xs font-medium rounded-md border text-left transition-colors whitespace-nowrap truncate focus-visible:outline-2 focus-visible:outline-[#163628] ${
                  isActive
                    ? 'bg-[#163628] text-[#FAF7F2] border-[#163628]'
                    : 'bg-[#FAF7F2] text-[#2E1E17] border-[#DFD7C8] hover:border-[#997437]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Common Controls */}
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#735B4E]">
            Core Revenue &amp; Risk Controls
          </h3>
          <span className="text-[11px] text-[#735B4E]">Live updates</span>
        </div>

        {/* Room Price near top */}
        <FieldWrapper
          id="ctrl-room-price"
          label="Average nightly room price"
          unit="$/night"
          defaultText={`$${BASELINE_INPUTS.roomPrice}`}
          error={errors.roomPrice}
          hint={
            inputs.priceElasticityEnabled
              ? `Price elasticity active: demand multiplier ${demandMultiplier.toFixed(3)}×`
              : 'Demand stays fixed when price changes (Excel model)'
          }
        >
          <input
            id="ctrl-room-price"
            type="number"
            min={0}
            step={1}
            value={Number.isFinite(inputs.roomPrice) ? inputs.roomPrice : ''}
            onChange={(e) => handleNumberChange('roomPrice', e.target.value)}
            className={inputBaseClass}
          />
        </FieldWrapper>

        {/* Walk Threshold */}
        <FieldWrapper
          id="ctrl-walk-threshold"
          label={`A breach occurs when walks in one night exceed [${
            Number.isFinite(inputs.walkThreshold) ? inputs.walkThreshold : '?'
          }]`}
          unit="walks/night"
          defaultText={`${BASELINE_INPUTS.walkThreshold}`}
          error={errors.walkThreshold}
          hint={`Exactly ${Number.isFinite(inputs.walkThreshold) ? inputs.walkThreshold : 3} walks do not trigger a breach.`}
        >
          <input
            id="ctrl-walk-threshold"
            type="number"
            min={0}
            step={1}
            value={Number.isFinite(inputs.walkThreshold) ? inputs.walkThreshold : ''}
            onChange={(e) => handleNumberChange('walkThreshold', e.target.value, { integer: true })}
            className={inputBaseClass}
          />
        </FieldWrapper>

        {/* Risk Tolerance */}
        <FieldWrapper
          id="ctrl-risk-tolerance"
          label="Maximum acceptable breach probability"
          unit="%"
          defaultText="10%"
          error={errors.riskTolerance}
          hint="Policy qualifies only when exact probability is strictly below this limit."
        >
          <input
            id="ctrl-risk-tolerance"
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={
              Number.isFinite(inputs.riskTolerance)
                ? Number((inputs.riskTolerance * 100).toFixed(2))
                : ''
            }
            onChange={(e) => handleNumberChange('riskTolerance', e.target.value, { percent: true })}
            className={inputBaseClass}
          />
        </FieldWrapper>

        {/* Risk Measure */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-[#2E1E17]">Risk measure</span>
            <span className="text-[11px] text-[#735B4E]">Default Period breach</span>
          </div>
          <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label="Risk measure">
            <button
              type="button"
              role="radio"
              aria-checked={inputs.riskMeasure === 'period'}
              onClick={() => onUpdateInputs({ riskMeasure: 'period' })}
              className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#163628] ${
                inputs.riskMeasure === 'period'
                  ? 'bg-[#163628]/10 border-[#163628] text-[#163628]'
                  : 'bg-[#FAF7F2] border-[#DFD7C8] text-[#5B4336] hover:border-[#997437]'
              }`}
            >
              At least one breach night in simulated period
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={inputs.riskMeasure === 'night'}
              onClick={() => onUpdateInputs({ riskMeasure: 'night' })}
              className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#163628] ${
                inputs.riskMeasure === 'night'
                  ? 'bg-[#163628]/10 border-[#163628] text-[#163628]'
                  : 'bg-[#FAF7F2] border-[#DFD7C8] text-[#5B4336] hover:border-[#997437]'
              }`}
            >
              Breach risk for an individual night
            </button>
          </div>
        </div>

        {/* Candidate Booking Caps */}
        <div className="space-y-2 pt-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-[#2E1E17] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#997437]" aria-hidden="true" />
              Candidate nightly booking caps
            </span>
            <span className="text-[11px] text-[#735B4E] tabular-nums">
              Status quo: {inputs.physicalRooms}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {inputs.candidateCaps.map((cap, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1 rounded-md border border-[#D7CCB8] bg-[#FAF7F2] px-2 py-1"
              >
                <input
                  aria-label={`Candidate cap ${idx + 1}`}
                  type="number"
                  min={1}
                  max={3000}
                  value={Number.isFinite(cap) && cap > 0 ? cap : ''}
                  onChange={(e) => handleCapEdit(idx, e.target.value)}
                  className="w-full bg-transparent text-sm font-mono tabular-nums text-[#2E1E17] focus:outline-none"
                />
                {inputs.candidateCaps.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveCap(cap)}
                    aria-label={`Remove cap ${cap}`}
                    className="p-1 text-[#735B4E] hover:text-[#B91C1C] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={3000}
              placeholder="Add cap (e.g. 170)"
              value={newCapInput}
              onChange={(e) => setNewCapInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCap();
                }
              }}
              aria-label="New candidate booking cap"
              className={inputBaseClass}
            />
            <button
              type="button"
              onClick={handleAddCap}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D7CCB8] bg-white text-[#2E1E17] hover:border-[#163628] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
          {errors.candidateCaps && (
            <p className="text-[11px] font-medium text-[#B91C1C]" role="alert">
              {errors.candidateCaps}
            </p>
          )}
          <p className="text-[11px] text-[#735B4E]">
            Status quo ({inputs.physicalRooms} rooms) is always evaluated for comparison.
          </p>
        </div>
      </div>

      {/* Expandable Advanced Settings */}
      <div className="divide-y divide-[#EAE3D5]">
        {/* Section 1: Hotel, Horizon & Draws */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('hotel')}
            aria-expanded={openSections.hotel}
            className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-left text-xs font-semibold text-[#2E1E17] hover:bg-[#FAF7F2] transition-colors"
          >
            <span className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-[#997437]" aria-hidden="true" />
              Hotel Capacity, Calendar &amp; Random Draws
            </span>
            {openSections.hotel ? (
              <ChevronUp className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            )}
          </button>
          {openSections.hotel && (
            <div className="px-4 sm:px-5 pb-4 pt-1 space-y-3">
              <FieldWrapper
                id="ctrl-physical-rooms"
                label="Physical rooms"
                unit="rooms"
                defaultText="150"
                error={errors.physicalRooms}
              >
                <input
                  id="ctrl-physical-rooms"
                  type="number"
                  min={1}
                  step={1}
                  value={Number.isFinite(inputs.physicalRooms) ? inputs.physicalRooms : ''}
                  onChange={(e) =>
                    handleNumberChange('physicalRooms', e.target.value, { integer: true })
                  }
                  className={inputBaseClass}
                />
              </FieldWrapper>

              <div className="grid grid-cols-2 gap-3">
                <FieldWrapper
                  id="ctrl-analysis-days"
                  label="Analysis period"
                  unit="days"
                  defaultText="30"
                  error={errors.analysisDays}
                >
                  <input
                    id="ctrl-analysis-days"
                    type="number"
                    min={1}
                    max={365}
                    step={1}
                    value={Number.isFinite(inputs.analysisDays) ? inputs.analysisDays : ''}
                    onChange={(e) =>
                      handleNumberChange('analysisDays', e.target.value, { integer: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-trials"
                  label="Trial count"
                  unit="periods"
                  defaultText="1,000"
                  error={errors.trials}
                >
                  <input
                    id="ctrl-trials"
                    type="number"
                    min={10}
                    max={10000}
                    step={10}
                    value={Number.isFinite(inputs.trials) ? inputs.trials : ''}
                    onChange={(e) => handleNumberChange('trials', e.target.value, { integer: true })}
                    className={inputBaseClass}
                  />
                </FieldWrapper>
              </div>

              {drawMetadata?.extendedBeyondExcel && (
                <p className="text-[11px] text-[#997437] bg-[#FAF7F2] border border-[#E8E0D1] rounded p-2">
                  Current horizon/trials exceed the uploaded workbook draws ({drawMetadata.excelTrials}×
                  {drawMetadata.excelDays}). Original workbook draws are kept where available; extra
                  cells use seeded draws.
                </p>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="ctrl-starting-weekday"
                  className="block text-xs font-medium text-[#2E1E17]"
                >
                  Starting weekday (Night 1)
                </label>
                <select
                  id="ctrl-starting-weekday"
                  value={inputs.startingWeekday}
                  onChange={(e) =>
                    onUpdateInputs({ startingWeekday: e.target.value as Weekday })
                  }
                  className={inputBaseClass}
                >
                  {WEEKDAYS.map((wd) => (
                    <option key={wd} value={wd}>
                      {wd}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#2E1E17]">
                  Weekend nights (higher demand mean)
                </span>
                <div className="flex flex-wrap gap-1">
                  {WEEKDAYS.map((wd) => {
                    const active = inputs.weekendDays.includes(wd);
                    return (
                      <button
                        key={wd}
                        type="button"
                        onClick={() => toggleWeekendDay(wd)}
                        aria-pressed={active}
                        className={`px-2 py-1 text-xs font-medium rounded border transition-colors ${
                          active
                            ? 'bg-[#163628] text-white border-[#163628]'
                            : 'bg-[#FAF7F2] text-[#5B4336] border-[#D7CCB8]'
                        }`}
                      >
                        {wd}
                      </button>
                    );
                  })}
                </div>
              </div>

              <FieldWrapper
                id="ctrl-seed"
                label="Random seed"
                unit="integer"
                defaultText={`${BASELINE_INPUTS.seed}`}
                error={errors.seed}
              >
                <div className="flex items-center gap-2">
                  <input
                    id="ctrl-seed"
                    type="number"
                    step={1}
                    value={Number.isFinite(inputs.seed) ? inputs.seed : ''}
                    onChange={(e) => handleNumberChange('seed', e.target.value, { integer: true })}
                    className={inputBaseClass}
                  />
                  <button
                    type="button"
                    onClick={onGenerateNewDraws}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#163628] bg-[#163628] text-white hover:bg-[#1F4A37] whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Generate new draws
                  </button>
                </div>
              </FieldWrapper>
            </div>
          )}
        </div>

        {/* Section 2: Demand & Booking Behavior */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('demand')}
            aria-expanded={openSections.demand}
            className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-left text-xs font-semibold text-[#2E1E17] hover:bg-[#FAF7F2] transition-colors"
          >
            <span>Demand &amp; Booking Behavior</span>
            {openSections.demand ? (
              <ChevronUp className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            )}
          </button>
          {openSections.demand && (
            <div className="px-4 sm:px-5 pb-4 pt-1 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <FieldWrapper
                  id="ctrl-wd-mean"
                  label="Weekday demand"
                  unit="req/night"
                  defaultText="160"
                  error={errors.weekdayDemandMean}
                >
                  <input
                    id="ctrl-wd-mean"
                    type="number"
                    min={0}
                    step={1}
                    value={Number.isFinite(inputs.weekdayDemandMean) ? inputs.weekdayDemandMean : ''}
                    onChange={(e) => handleNumberChange('weekdayDemandMean', e.target.value)}
                    className={inputBaseClass}
                  />
                </FieldWrapper>
                <FieldWrapper
                  id="ctrl-we-mean"
                  label="Weekend demand"
                  unit="req/night"
                  defaultText="180"
                  error={errors.weekendDemandMean}
                >
                  <input
                    id="ctrl-we-mean"
                    type="number"
                    min={0}
                    step={1}
                    value={Number.isFinite(inputs.weekendDemandMean) ? inputs.weekendDemandMean : ''}
                    onChange={(e) => handleNumberChange('weekendDemandMean', e.target.value)}
                    className={inputBaseClass}
                  />
                </FieldWrapper>
              </div>

              <FieldWrapper
                id="ctrl-std-dev"
                label="Demand standard deviation"
                unit="requests"
                defaultText="18"
                error={errors.demandStdDev}
              >
                <input
                  id="ctrl-std-dev"
                  type="number"
                  min={0}
                  step={0.5}
                  value={Number.isFinite(inputs.demandStdDev) ? inputs.demandStdDev : ''}
                  onChange={(e) => handleNumberChange('demandStdDev', e.target.value)}
                  className={inputBaseClass}
                />
              </FieldWrapper>

              <div className="grid grid-cols-3 gap-2">
                <FieldWrapper
                  id="ctrl-cancel"
                  label="Cancel rate"
                  unit="%"
                  defaultText="8%"
                  error={errors.cancellationRate}
                >
                  <input
                    id="ctrl-cancel"
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={
                      Number.isFinite(inputs.cancellationRate)
                        ? Number((inputs.cancellationRate * 100).toFixed(2))
                        : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('cancellationRate', e.target.value, { percent: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-resale"
                  label="Resale prob."
                  unit="%"
                  defaultText="70%"
                  error={errors.resaleProbability}
                >
                  <input
                    id="ctrl-resale"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={
                      Number.isFinite(inputs.resaleProbability)
                        ? Number((inputs.resaleProbability * 100).toFixed(2))
                        : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('resaleProbability', e.target.value, { percent: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-noshow"
                  label="No-show rate"
                  unit="%"
                  defaultText="7%"
                  error={errors.noShowRate}
                >
                  <input
                    id="ctrl-noshow"
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={
                      Number.isFinite(inputs.noShowRate)
                        ? Number((inputs.noShowRate * 100).toFixed(2))
                        : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('noShowRate', e.target.value, { percent: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Costs & Price-Demand Sensitivity */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('costs')}
            aria-expanded={openSections.costs}
            className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-left text-xs font-semibold text-[#2E1E17] hover:bg-[#FAF7F2] transition-colors"
          >
            <span>Costs, Walk Sensitivity &amp; Price Elasticity</span>
            {openSections.costs ? (
              <ChevronUp className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            )}
          </button>
          {openSections.costs && (
            <div className="px-4 sm:px-5 pb-4 pt-1 space-y-3">
              <FieldWrapper
                id="ctrl-housekeeping"
                label="Housekeeping cost per occupied room"
                unit="$/room"
                defaultText="$25"
                error={errors.housekeepingCost}
              >
                <input
                  id="ctrl-housekeeping"
                  type="number"
                  min={0}
                  step={1}
                  value={Number.isFinite(inputs.housekeepingCost) ? inputs.housekeepingCost : ''}
                  onChange={(e) => handleNumberChange('housekeepingCost', e.target.value)}
                  className={inputBaseClass}
                />
              </FieldWrapper>

              <div className="grid grid-cols-2 gap-3">
                <FieldWrapper
                  id="ctrl-partner-cost"
                  label="Partner hotel cost"
                  unit="$/walk"
                  defaultText="$331.21"
                  error={errors.partnerRoomCost}
                >
                  <input
                    id="ctrl-partner-cost"
                    type="number"
                    min={0}
                    step={0.5}
                    value={Number.isFinite(inputs.partnerRoomCost) ? inputs.partnerRoomCost : ''}
                    onChange={(e) => handleNumberChange('partnerRoomCost', e.target.value)}
                    className={inputBaseClass}
                  />
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-transport"
                  label="Transport &amp; comp."
                  unit="$/walk"
                  defaultText="$70"
                  error={errors.transportCompensation}
                >
                  <input
                    id="ctrl-transport"
                    type="number"
                    min={0}
                    step={1}
                    value={
                      Number.isFinite(inputs.transportCompensation)
                        ? inputs.transportCompensation
                        : ''
                    }
                    onChange={(e) => handleNumberChange('transportCompensation', e.target.value)}
                    className={inputBaseClass}
                  />
                </FieldWrapper>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <FieldWrapper
                  id="ctrl-lower-mult"
                  label="Lower walk multiplier"
                  unit="%"
                  defaultText="75%"
                  error={errors.lowerWalkMultiplier}
                >
                  <input
                    id="ctrl-lower-mult"
                    type="number"
                    min={0}
                    step={5}
                    value={
                      Number.isFinite(inputs.lowerWalkMultiplier)
                        ? Number((inputs.lowerWalkMultiplier * 100).toFixed(1))
                        : ''
                    }
                    onChange={(e) => {
                      const raw = e.target.value;
                      const pct = Number(raw);
                      const mult = raw.trim() === '' || !Number.isFinite(pct) ? NaN : pct / 100;
                      if (activePreset === 'lower-walk-cost' && Number.isFinite(mult) && mult >= 0) {
                        onUpdateInputs({
                          lowerWalkMultiplier: mult,
                          partnerRoomCost: Number((BASELINE_INPUTS.partnerRoomCost * mult).toFixed(2)),
                          transportCompensation: Number(
                            (BASELINE_INPUTS.transportCompensation * mult).toFixed(2)
                          ),
                        });
                      } else {
                        onUpdateInputs({ lowerWalkMultiplier: mult });
                      }
                    }}
                    className={inputBaseClass}
                  />
                  {Number.isFinite(inputs.lowerWalkMultiplier) && inputs.lowerWalkMultiplier >= 0 && (
                    <button
                      type="button"
                      onClick={() => onSelectPreset('lower-walk-cost')}
                      className="mt-1 text-[11px] font-medium text-[#163628] hover:underline tabular-nums"
                    >
                      Apply {(inputs.lowerWalkMultiplier * 100).toFixed(0)}% ($
                      {(
                        (BASELINE_INPUTS.partnerRoomCost + BASELINE_INPUTS.transportCompensation) *
                        inputs.lowerWalkMultiplier
                      ).toFixed(2)}
                      /walk)
                    </button>
                  )}
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-higher-mult"
                  label="Higher walk multiplier"
                  unit="%"
                  defaultText="125%"
                  error={errors.higherWalkMultiplier}
                >
                  <input
                    id="ctrl-higher-mult"
                    type="number"
                    min={0}
                    step={5}
                    value={
                      Number.isFinite(inputs.higherWalkMultiplier)
                        ? Number((inputs.higherWalkMultiplier * 100).toFixed(1))
                        : ''
                    }
                    onChange={(e) => {
                      const raw = e.target.value;
                      const pct = Number(raw);
                      const mult = raw.trim() === '' || !Number.isFinite(pct) ? NaN : pct / 100;
                      if (activePreset === 'higher-walk-cost' && Number.isFinite(mult) && mult >= 0) {
                        onUpdateInputs({
                          higherWalkMultiplier: mult,
                          partnerRoomCost: Number((BASELINE_INPUTS.partnerRoomCost * mult).toFixed(2)),
                          transportCompensation: Number(
                            (BASELINE_INPUTS.transportCompensation * mult).toFixed(2)
                          ),
                        });
                      } else {
                        onUpdateInputs({ higherWalkMultiplier: mult });
                      }
                    }}
                    className={inputBaseClass}
                  />
                  {Number.isFinite(inputs.higherWalkMultiplier) &&
                    inputs.higherWalkMultiplier >= 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectPreset('higher-walk-cost')}
                        className="mt-1 text-[11px] font-medium text-[#163628] hover:underline tabular-nums"
                      >
                        Apply {(inputs.higherWalkMultiplier * 100).toFixed(0)}% ($
                        {(
                          (BASELINE_INPUTS.partnerRoomCost +
                            BASELINE_INPUTS.transportCompensation) *
                          inputs.higherWalkMultiplier
                        ).toFixed(2)}
                        /walk)
                      </button>
                    )}
                </FieldWrapper>
              </div>

              {/* Optional Price Elasticity Extension */}
              <div className="pt-2 border-t border-[#EAE3D5] space-y-2.5">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inputs.priceElasticityEnabled}
                    onChange={(e) =>
                      onUpdateInputs({ priceElasticityEnabled: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-[#D7CCB8] text-[#163628] focus:ring-[#163628]"
                  />
                  <span className="text-xs text-[#2E1E17]">
                    <span className="font-semibold">
                      Enable price-demand sensitivity (Workbook extension)
                    </span>
                    <span className="block text-[11px] text-[#735B4E]">
                      Off by default to match Excel, where price changes revenue while demand stays
                      fixed.
                    </span>
                  </span>
                </label>

                {inputs.priceElasticityEnabled && (
                  <div className="space-y-2.5 pl-6">
                    <div className="grid grid-cols-2 gap-3">
                      <FieldWrapper
                        id="ctrl-elasticity"
                        label="Price elasticity (ε)"
                        defaultText="-0.5"
                        error={errors.priceElasticity}
                      >
                        <input
                          id="ctrl-elasticity"
                          type="number"
                          step={0.1}
                          value={
                            Number.isFinite(inputs.priceElasticity) ? inputs.priceElasticity : ''
                          }
                          onChange={(e) => handleNumberChange('priceElasticity', e.target.value)}
                          className={inputBaseClass}
                        />
                      </FieldWrapper>

                      <FieldWrapper
                        id="ctrl-ref-price"
                        label="Reference price"
                        unit="$"
                        defaultText="$262"
                        error={errors.referencePrice}
                      >
                        <input
                          id="ctrl-ref-price"
                          type="number"
                          min={1}
                          step={1}
                          value={Number.isFinite(inputs.referencePrice) ? inputs.referencePrice : ''}
                          onChange={(e) => handleNumberChange('referencePrice', e.target.value)}
                          className={inputBaseClass}
                        />
                      </FieldWrapper>
                    </div>
                    <p className="text-[11px] text-[#163628] bg-[#FAF7F2] border border-[#E8E0D1] rounded p-2 tabular-nums">
                      Extension demand adjustment: ({inputs.roomPrice} / {inputs.referencePrice})^
                      {inputs.priceElasticity} ={' '}
                      <strong>{demandMultiplier.toFixed(4)}×</strong> → Weekday mean{' '}
                      <strong>{effectiveWeekdayMean.toFixed(1)}</strong>, Weekend mean{' '}
                      <strong>{effectiveWeekendMean.toFixed(1)}</strong>.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Section 4: Correlated Disruption Scenario */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('disruption')}
            aria-expanded={openSections.disruption}
            className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-left text-xs font-semibold text-[#2E1E17] hover:bg-[#FAF7F2] transition-colors"
          >
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5 text-[#997437]" aria-hidden="true" />
              Disruption Event Scenario {inputs.disruptionEnabled ? '· Active' : ''}
            </span>
            {openSections.disruption ? (
              <ChevronUp className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            )}
          </button>
          {openSections.disruption && (
            <div className="px-4 sm:px-5 pb-4 pt-1 space-y-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.disruptionEnabled}
                  onChange={(e) => onUpdateInputs({ disruptionEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-[#D7CCB8] text-[#163628] focus:ring-[#163628]"
                />
                <span className="text-xs font-medium text-[#2E1E17]">
                  Enable correlated period disruption event
                </span>
              </label>

              <div className="grid grid-cols-3 gap-2">
                <FieldWrapper
                  id="ctrl-disrupt-prob"
                  label="Event prob."
                  unit="%"
                  defaultText="10%"
                  error={errors.disruptionProbability}
                >
                  <input
                    id="ctrl-disrupt-prob"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={
                      Number.isFinite(inputs.disruptionProbability)
                        ? Number((inputs.disruptionProbability * 100).toFixed(2))
                        : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('disruptionProbability', e.target.value, { percent: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-disrupt-start"
                  label="Start night"
                  defaultText="12"
                  error={errors.disruptionStartNight}
                >
                  <input
                    id="ctrl-disrupt-start"
                    type="number"
                    min={1}
                    max={inputs.analysisDays}
                    step={1}
                    value={
                      Number.isFinite(inputs.disruptionStartNight)
                        ? inputs.disruptionStartNight
                        : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('disruptionStartNight', e.target.value, { integer: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-disrupt-end"
                  label="End night"
                  defaultText="14"
                  error={errors.disruptionEndNight}
                >
                  <input
                    id="ctrl-disrupt-end"
                    type="number"
                    min={1}
                    max={inputs.analysisDays}
                    step={1}
                    value={
                      Number.isFinite(inputs.disruptionEndNight) ? inputs.disruptionEndNight : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('disruptionEndNight', e.target.value, { integer: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <FieldWrapper
                  id="ctrl-disrupt-noshow"
                  label="Disruption no-show rate"
                  unit="%"
                  defaultText="1%"
                  error={errors.disruptionNoShowRate}
                >
                  <input
                    id="ctrl-disrupt-noshow"
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={
                      Number.isFinite(inputs.disruptionNoShowRate)
                        ? Number((inputs.disruptionNoShowRate * 100).toFixed(2))
                        : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('disruptionNoShowRate', e.target.value, { percent: true })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>

                <FieldWrapper
                  id="ctrl-disrupt-mult"
                  label="Partner cost multiplier"
                  unit="%"
                  defaultText="150%"
                  error={errors.disruptionPartnerCostMultiplier}
                  hint="Applies to partner room cost only; transport stays unchanged."
                >
                  <input
                    id="ctrl-disrupt-mult"
                    type="number"
                    min={0}
                    step={5}
                    value={
                      Number.isFinite(inputs.disruptionPartnerCostMultiplier)
                        ? Number((inputs.disruptionPartnerCostMultiplier * 100).toFixed(1))
                        : ''
                    }
                    onChange={(e) =>
                      handleNumberChange('disruptionPartnerCostMultiplier', e.target.value, {
                        percent: true,
                      })
                    }
                    className={inputBaseClass}
                  />
                </FieldWrapper>
              </div>
            </div>
          )}
        </div>

        {/* Section 5: Statistical Intervals */}
        <div>
          <button
            type="button"
            onClick={() => toggleSection('stats')}
            aria-expanded={openSections.stats}
            className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-left text-xs font-semibold text-[#2E1E17] hover:bg-[#FAF7F2] transition-colors"
          >
            <span>Downside Percentile &amp; Confidence Interval</span>
            {openSections.stats ? (
              <ChevronUp className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#735B4E]" aria-hidden="true" />
            )}
          </button>
          {openSections.stats && (
            <div className="px-4 sm:px-5 pb-4 pt-1 grid grid-cols-2 gap-3">
              <FieldWrapper
                id="ctrl-downside"
                label="Downside percentile"
                unit="%"
                defaultText="5%"
                error={errors.downsidePercentile}
              >
                <input
                  id="ctrl-downside"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={
                    Number.isFinite(inputs.downsidePercentile)
                      ? Number((inputs.downsidePercentile * 100).toFixed(1))
                      : ''
                  }
                  onChange={(e) =>
                    handleNumberChange('downsidePercentile', e.target.value, { percent: true })
                  }
                  className={inputBaseClass}
                />
              </FieldWrapper>

              <FieldWrapper
                id="ctrl-ci"
                label="Wilson confidence"
                unit="%"
                defaultText="95%"
                error={errors.confidenceLevel}
              >
                <input
                  id="ctrl-ci"
                  type="number"
                  min={50}
                  max={99.9}
                  step={1}
                  value={
                    Number.isFinite(inputs.confidenceLevel)
                      ? Number((inputs.confidenceLevel * 100).toFixed(1))
                      : ''
                  }
                  onChange={(e) =>
                    handleNumberChange('confidenceLevel', e.target.value, { percent: true })
                  }
                  className={inputBaseClass}
                />
              </FieldWrapper>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
