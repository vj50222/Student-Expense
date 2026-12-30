import { FormEvent, useEffect, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import {
  CREDIT_TYPE_LABEL,
  getTodayIso,
  getVisibleColumns,
  isCreditType,
  isTypeColumn,
  ParsedSheet,
  SheetColumn,
} from '../utils/spreadsheet';
import { EntryPromptAssist } from './EntryPromptAssist';

interface EntryFormProps {
  sheet: ParsedSheet;
  initialValues?: string[];
  prefillKey?: number;
  currencySymbol: string;
  mode: 'create-inline' | 'edit-modal';
  canEdit: boolean;
  onSubmit: (values: string[], addAnother: boolean) => void;
  onCancel?: () => void;
}

function buildDefaultValues(sheet: ParsedSheet): string[] {
  return sheet.columns.map((col) => {
    if (col.type === 'date') return getTodayIso();
    return '';
  });
}

function formatInputDate(raw: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return '';
}

export function EntryForm({
  sheet,
  initialValues,
  prefillKey = 0,
  currencySymbol,
  mode,
  canEdit,
  onSubmit,
  onCancel,
}: EntryFormProps) {
  const visibleColumns = getVisibleColumns(sheet);
  const [values, setValues] = useState<string[]>(() =>
    initialValues
      ? sheet.columns.map((_, idx) => initialValues[idx] ?? '')
      : buildDefaultValues(sheet)
  );
  const [error, setError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    setValues(
      initialValues
        ? sheet.columns.map((_, idx) => initialValues[idx] ?? '')
        : buildDefaultValues(sheet)
    );
    setError(null);
  }, [sheet.name, initialValues, prefillKey]);

  const handleFieldChange = (index: number, value: string) => {
    setValues((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
    if (error) setError(null);
    if (justAdded) setJustAdded(false);
  };

  const handleApplyPromptValues = (parsedValues: string[]) => {
    setValues((prev) =>
      sheet.columns.map((_, idx) => {
        const candidate = (parsedValues[idx] ?? '').trim();
        return candidate.length > 0 ? candidate : (prev[idx] ?? '');
      })
    );
    if (error) setError(null);
    if (justAdded) setJustAdded(false);
  };

  const handleFormSubmit = (e: FormEvent, addAnother: boolean) => {
    e.preventDefault();
    if (!canEdit) return;
    const hasContent = values.some((v) => v.trim().length > 0);
    if (!hasContent) {
      setError('Enter at least one field before adding the entry.');
      return;
    }

    onSubmit(
      values.map((v) => v.trim()),
      addAnother
    );

    if (mode === 'create-inline') {
      if (addAnother) {
        setValues((prev) =>
          sheet.columns.map((col, idx) =>
            col.type === 'date' ? prev[idx] || getTodayIso() : ''
          )
        );
      } else {
        setValues(buildDefaultValues(sheet));
      }
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 2600);
    }
  };

  const renderField = (col: SheetColumn) => {
    const val = values[col.index] ?? '';
    const fieldId = `${mode}-field-${sheet.name}-${col.index}`;
    const listId = `${fieldId}-list`;

    if (col.validationOptions && col.validationOptions.length > 0) {
      const hasCurrentValue =
        val.length > 0 && !col.validationOptions.includes(val);
      return (
        <div key={col.index} className="space-y-1.5">
          <label
            htmlFor={fieldId}
            className="block text-sm font-medium text-slate-700"
          >
            {col.name}
          </label>
          <div className="relative">
            <select
              id={fieldId}
              value={val}
              disabled={!canEdit}
              onChange={(e) => handleFieldChange(col.index, e.target.value)}
              className="w-full h-11 pl-3.5 pr-9 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="">Select {col.name.toLowerCase()}…</option>
              {hasCurrentValue && (
                <option value={val}>{val} (existing)</option>
              )}
              {col.validationOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          </div>
        </div>
      );
    }

    if (col.type === 'date') {
      const isoVal = formatInputDate(val);
      return (
        <div key={col.index} className="space-y-1.5">
          <label
            htmlFor={fieldId}
            className="block text-sm font-medium text-slate-700"
          >
            {col.name}
          </label>
          <input
            id={fieldId}
            type={val && !isoVal ? 'text' : 'date'}
            value={val && !isoVal ? val : isoVal}
            disabled={!canEdit}
            onChange={(e) => handleFieldChange(col.index, e.target.value)}
            className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-500"
          />
        </div>
      );
    }

    if (col.type === 'number') {
      return (
        <div key={col.index} className="space-y-1.5">
          <label
            htmlFor={fieldId}
            className="block text-sm font-medium text-slate-700"
          >
            {col.name}
          </label>
          <div className="relative">
            {currencySymbol && (
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-500 font-mono">
                {currencySymbol}
              </span>
            )}
            <input
              id={fieldId}
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={val}
              disabled={!canEdit}
              onChange={(e) => handleFieldChange(col.index, e.target.value)}
              className={`w-full h-11 ${
                currencySymbol ? 'pl-8' : 'pl-3.5'
              } pr-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-500`}
            />
          </div>
        </div>
      );
    }

    return (
      <div
        key={col.index}
        className={`space-y-1.5 ${
          col.type === 'text' && visibleColumns.length >= 4 ? 'sm:col-span-2' : ''
        }`}
      >
        <label
          htmlFor={fieldId}
          className="block text-sm font-medium text-slate-700"
        >
          {col.name}
        </label>
        <input
          id={fieldId}
          type="text"
          list={col.suggestions.length > 0 ? listId : undefined}
          placeholder={`Enter ${col.name.toLowerCase()}`}
          value={val}
          disabled={!canEdit}
          onChange={(e) => handleFieldChange(col.index, e.target.value)}
          className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-500"
        />
        {col.suggestions.length > 0 && (
          <datalist id={listId}>
            {col.suggestions.map((opt) => (
              <option key={opt} value={opt} />
            ))}
          </datalist>
        )}
        {col.type === 'category' && col.suggestions.length > 0 && canEdit && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(() => {
              const base = col.suggestions.slice(0, 8);
              const chipOptions =
                isTypeColumn(col.name) &&
                !base.some((s) => isCreditType(s))
                  ? [...base.slice(0, 7), CREDIT_TYPE_LABEL]
                  : base;
              return chipOptions.map((opt) => {
                const active = val === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleFieldChange(col.index, opt)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt}
                  </button>
                );
              });
            })()}
          </div>
        )}
      </div>
    );
  };

  if (mode === 'edit-modal') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-entry-title"
      >
        <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-lg max-h-[90vh] flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2
                id="edit-entry-title"
                className="text-lg font-semibold text-slate-900"
              >
                {initialValues ? 'Edit entry' : 'Add entry'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sheet: {sheet.name}
              </p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close entry dialog"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => handleFormSubmit(e, false)}
            className="flex flex-col min-h-0 flex-1"
          >
            <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4">
              {canEdit && (
                <div className="sm:col-span-2">
                  <EntryPromptAssist
                    sheet={sheet}
                    canEdit={canEdit}
                    isEditing={Boolean(initialValues)}
                    onApplyValues={handleApplyPromptValues}
                  />
                </div>
              )}
              {visibleColumns.map(renderField)}
              {error && (
                <p
                  role="alert"
                  className="sm:col-span-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2"
                >
                  {error}
                </p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canEdit}
                className="px-5 py-2 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {initialValues ? 'Update row' : 'Add row'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => handleFormSubmit(e, true)}
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            New entry for {sheet.name}
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Fields match your spreadsheet columns automatically. New entries are saved right away on this device.
          </p>
        </div>
        {justAdded && (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700">
            <Check className="w-4 h-4" />
            Saved on device
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {visibleColumns.map(renderField)}
      </div>

      {error && (
        <p
          role="alert"
          className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <span className="text-xs text-slate-500">
          {visibleColumns.length} columns detected
        </span>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => setValues(buildDefaultValues(sheet))}
            className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            Clear form
          </button>
          <button
            type="submit"
            disabled={!canEdit}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add entry
          </button>
        </div>
      </div>
    </form>
  );
}
