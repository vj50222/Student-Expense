import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import { FileSpreadsheet, HardDrive, Plus, Upload } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface LocalSetupScreenProps {
  isBusy: boolean;
  errorMessage: string | null;
  onImportFile: (file: File) => void;
  onStartBlank: () => void;
}

export function LocalSetupScreen({
  isBusy,
  errorMessage,
  onImportFile,
  onStartBlank,
}: LocalSetupScreenProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onImportFile(file);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-8 shadow-sm">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-800">
              <HardDrive className="w-3.5 h-3.5" />
              Stored locally on this device
            </div>
            <PWAInstallButton variant="subtle" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Student Expense App
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Keep your expenses privately on your device.
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".xls,.xlsx,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          onChange={handleFileChange}
          className="hidden"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isBusy) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-6 sm:p-8 text-center space-y-4 transition-colors ${
            isDragging
              ? 'border-teal-600 bg-teal-50/50'
              : 'border-slate-300 bg-slate-50/60'
          }`}
        >
          <div className="mx-auto w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5 text-teal-700" />
          </div>

          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              Import your expense spreadsheet
            </p>
            <p className="text-xs text-slate-500">
              Supports .xls, .xlsx, or .csv files. Excel dropdown lists and your existing rows are imported and saved right on this device.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => inputRef.current?.click()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              {isBusy ? 'Importing…' : 'Choose spreadsheet file'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={onStartBlank}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Start blank sheet
            </button>
          </div>
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
          >
            {errorMessage}
          </p>
        )}

        <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
          Your entries stay in this browser’s local storage on this device. Use <strong>Download backup</strong> anytime to export an updated .xls or .xlsx file.
        </p>
      </div>
    </div>
  );
}
