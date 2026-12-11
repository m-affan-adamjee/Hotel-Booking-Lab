import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  DrawMetadata,
  ExcelDrawPayload,
  SimulationInputs,
} from '../engine/types';

interface WorkbookViewProps {
  inputs: SimulationInputs;
  drawMetadata: DrawMetadata;
  excelPayload: ExcelDrawPayload | null;
  forceSeeded: boolean;
  onUploadFile: (file: File) => Promise<{ ok: boolean; error?: string; warnings: string[] }>;
  onToggleUseExcel: (useExcel: boolean) => void;
  onExportWorkbook: () => void;
}

const SHEET_BLUEPRINT = [
  {
    sheet: 'Inputs',
    role: 'Hotel assumptions, candidate booking caps, rates, costs, and risk limits.',
    appMapping: 'Maps directly to the Policy & Model Controls panel.',
  },
  {
    sheet: 'Daily',
    role: 'One simulated night of demand, cancellations, resales, arrivals, and walks using stored uniform draws.',
    appMapping: 'Supplies the uniform random draws (Demand U, Cancel U, Resale U, No-show U) and powers Follow One Night.',
  },
  {
    sheet: 'Trials',
    role: '30 nights combined into one simulated period, plus per-period disruption trigger draws.',
    appMapping: 'Rolls nightly outcomes up to period revenue, walks, and period breach flags across all trials.',
  },
  {
    sheet: 'Results',
    role: 'Policy comparison table across candidate caps and the recommended booking limit.',
    appMapping: 'Rendered in the Results Dashboard table, KPI strip, and revenue/risk charts.',
  },
  {
    sheet: 'Checks',
    role: 'Worked nightly example, boundary checks (0%/100%, walk threshold), and Wilson risk interval.',
    appMapping: 'Exposed in Follow One Night formula view, Wilson CI precision checks, and validation suite.',
  },
];

export const WorkbookView: React.FC<WorkbookViewProps> = ({
  inputs,
  drawMetadata,
  excelPayload,
  forceSeeded,
  onUploadFile,
  onToggleUseExcel,
  onExportWorkbook,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'idle' | 'success' | 'error';
    message?: string;
    warnings: string[];
  }>({ type: 'idle', warnings: [] });

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const result = await onUploadFile(file);
    if (result.ok) {
      setUploadStatus({
        type: 'success',
        message: `Loaded "${file.name}" and validated all 5 workbook sheets and uniform draw ranges.`,
        warnings: result.warnings,
      });
    } else {
      setUploadStatus({
        type: 'error',
        message: result.error,
        warnings: result.warnings,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload & Draw Provenance Card */}
      <section className="bg-white border border-[#DFD7C8] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-[#163628]">
              Excel Workbook Integration (`Hotel_Monte_Carlo_Editable.xlsx`)
            </h2>
            <p className="text-xs text-[#5B4336] max-w-2xl leading-relaxed">
              Upload your workbook to run the simulation on the exact stored Excel random draws and
              assumptions. When no workbook is loaded, the app runs an independent seeded simulation
              and clearly labels results accordingly.
            </p>
          </div>

          <button
            type="button"
            onClick={onExportWorkbook}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D7CCB8] bg-[#FAF7F2] text-[#2E1E17] hover:border-[#163628] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export 5-Sheet Workbook (.xlsx)
          </button>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleFiles(e.dataTransfer.files);
          }}
          className="border border-dashed border-[#B38B45] rounded-lg bg-[#FAF7F2] p-6 text-center space-y-3"
        >
          <FileSpreadsheet className="w-8 h-8 text-[#163628] mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-[#2E1E17]">
              Upload <span className="font-mono">Hotel_Monte_Carlo_Editable.xlsx</span>
            </p>
            <p className="text-xs text-[#735B4E]">
              Validates required sheets (Inputs, Daily, Trials, Results, Checks) and verifies all
              uniform draws lie in [0, 1].
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => void handleFiles(e.target.files)}
              className="sr-only"
              id="xlsx-upload-input"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#163628] text-white hover:bg-[#1F4A37] transition-colors"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Choose Excel file
            </button>
          </div>
        </div>

        {uploadStatus.type === 'success' && (
          <div className="flex items-start gap-2 rounded-md border border-[#2A6048]/30 bg-[#163628]/5 p-3 text-xs text-[#163628]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">{uploadStatus.message}</p>
              {uploadStatus.warnings.map((w, idx) => (
                <p key={idx} className="text-[#7C4A03]">
                  {w}
                </p>
              ))}
            </div>
          </div>
        )}

        {uploadStatus.type === 'error' && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-[#B91C1C]/30 bg-[#B91C1C]/5 p-3 text-xs text-[#B91C1C]"
          >
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-medium">{uploadStatus.message}</p>
          </div>
        )}

        {/* Active Draw Source Status */}
        <div className="pt-3 border-t border-[#EAE3D5] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-semibold text-[#2E1E17]">
              Current Draw Source:{' '}
              <span className="text-[#163628]">
                {drawMetadata.source === 'excel'
                  ? `Original Excel draws (${drawMetadata.excelFileName})`
                  : drawMetadata.source === 'excel-extended'
                  ? `Original Excel draws + seeded extension`
                  : `Independent simulation (Seed ${inputs.seed})`}
              </span>
            </p>
            <p className="text-[#735B4E] tabular-nums">
              {excelPayload
                ? `Uploaded workbook provides ${excelPayload.trials.toLocaleString()} trials × ${
                    excelPayload.days
                  } nights.`
                : 'No workbook uploaded yet. Running deterministic SplitMix32 independent draws.'}
            </p>
          </div>

          {excelPayload && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleUseExcel(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  !forceSeeded
                    ? 'bg-[#163628] text-white border-[#163628]'
                    : 'bg-white text-[#2E1E17] border-[#D7CCB8]'
                }`}
              >
                Use Excel draws
              </button>
              <button
                type="button"
                onClick={() => onToggleUseExcel(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  forceSeeded
                    ? 'bg-[#163628] text-white border-[#163628]'
                    : 'bg-white text-[#2E1E17] border-[#D7CCB8]'
                }`}
              >
                Use independent seed
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 5-Sheet Model Blueprint Table */}
      <section className="bg-white border border-[#DFD7C8] rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#EAE3D5]">
          <h3 className="font-display text-base font-semibold text-[#163628]">
            Five-Sheet Workbook Blueprint
          </h3>
          <p className="text-xs text-[#735B4E]">
            Every sheet in the MBA Monte Carlo workbook maps to a deterministic step in the engine.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#DFD7C8] text-[#5B4336]">
                <th className="py-2.5 px-4 text-left font-semibold">Sheet</th>
                <th className="py-2.5 px-4 text-left font-semibold">Workbook Role</th>
                <th className="py-2.5 px-4 text-left font-semibold">App Engine Mapping</th>
                <th className="py-2.5 px-4 text-left font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE3D5]">
              {SHEET_BLUEPRINT.map((row) => {
                const foundInUpload = excelPayload?.sheetNames.some(
                  (s) => s.trim().toLowerCase() === row.sheet.toLowerCase()
                );
                return (
                  <tr key={row.sheet}>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#163628] whitespace-nowrap">
                      {row.sheet}
                    </td>
                    <td className="py-2.5 px-4 text-[#2E1E17]">{row.role}</td>
                    <td className="py-2.5 px-4 text-[#5B4336]">{row.appMapping}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {excelPayload ? (
                        foundInUpload ? (
                          <span className="text-[#163628] font-medium">Validated</span>
                        ) : (
                          <span className="text-[#B91C1C] font-medium">Missing</span>
                        )
                      ) : (
                        <span className="text-[#735B4E]">Blueprint active</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
