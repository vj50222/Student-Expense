import { useState } from 'react';
import { ChevronDown, ChevronUp, Upload } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ColumnMapping,
  formatAmount,
  getVisibleColumns,
  ParsedSheet,
  SheetSummary,
} from '../utils/spreadsheet';

const PIE_COLORS = [
  '#0f766e',
  '#d97706',
  '#334155',
  '#0284c7',
  '#e11d48',
  '#6366f1',
  '#059669',
  '#ea580c',
];

interface ColumnMappingCardProps {
  sheet: ParsedSheet;
  mapping: ColumnMapping;
  onChangeMapping: (next: ColumnMapping) => void;
  onImportSpreadsheet?: () => void;
  isImporting?: boolean;
}

export function ColumnMappingCard({
  sheet,
  mapping,
  onChangeMapping,
  onImportSpreadsheet,
  isImporting = false,
}: ColumnMappingCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const selectValue = (val: number | null) => (val === null ? '' : String(val));
  const parseSelect = (raw: string) => (raw === '' ? null : Number(raw));
  const visibleColumns = getVisibleColumns(sheet);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
      >
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">
            Column mapping
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isExpanded
              ? 'Adjust if your spreadsheet uses different column headers for charts and totals.'
              : 'Click to adjust which columns are used for charts and totals.'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 shrink-0 whitespace-nowrap">
          {isExpanded ? (
            <>
              Hide
              <ChevronUp className="w-4 h-4" />
            </>
          ) : (
            <>
              Expand
              <ChevronDown className="w-4 h-4" />
            </>
          )}
        </span>
      </button>

      {isExpanded && (
        <div className="px-5 pb-5 pt-4 border-t border-slate-100">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Amount</span>
              <select
                value={selectValue(mapping.amountCol)}
                onChange={(e) =>
                  onChangeMapping({
                    ...mapping,
                    amountCol: parseSelect(e.target.value),
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">None</option>
                {visibleColumns.map((c) => (
                  <option key={c.index} value={c.index}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Category</span>
              <select
                value={selectValue(mapping.categoryCol)}
                onChange={(e) =>
                  onChangeMapping({
                    ...mapping,
                    categoryCol: parseSelect(e.target.value),
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">None</option>
                {visibleColumns.map((c) => (
                  <option key={c.index} value={c.index}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Date</span>
              <select
                value={selectValue(mapping.dateCol)}
                onChange={(e) =>
                  onChangeMapping({
                    ...mapping,
                    dateCol: parseSelect(e.target.value),
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">None</option>
                {visibleColumns.map((c) => (
                  <option key={c.index} value={c.index}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs text-slate-600">
              <span className="block font-medium">Description</span>
              <select
                value={selectValue(mapping.descriptionCol)}
                onChange={(e) =>
                  onChangeMapping({
                    ...mapping,
                    descriptionCol: parseSelect(e.target.value),
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">None</option>
                {visibleColumns.map((c) => (
                  <option key={c.index} value={c.index}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {onImportSpreadsheet && (
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Load a different Excel or CSV spreadsheet to replace the current workbook.
              </p>
              <button
                type="button"
                onClick={onImportSpreadsheet}
                disabled={isImporting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                {isImporting ? 'Importing…' : 'Import spreadsheet'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface ExpenseChartsProps {
  sheet: ParsedSheet;
  summary: SheetSummary;
}

export function ExpenseCharts({ sheet, summary }: ExpenseChartsProps) {
  const topCategories = summary.byCategory.slice(0, 8);
  const categoryTotal = topCategories.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h3 className="text-base font-semibold text-slate-900">
              Totals by category
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {topCategories.length > 0
                ? `Top ${topCategories.length} categories from ${sheet.name} · excludes credit`
                : 'Select both Amount and Category columns to view this breakdown.'}
            </p>
          </div>
          {topCategories.length > 0 ? (
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="h-60 w-full sm:w-56 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={topCategories}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={88}
                      paddingAngle={topCategories.length > 1 ? 2 : 0}
                      stroke="#ffffff"
                      strokeWidth={2}
                    >
                      {topCategories.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={PIE_COLORS[idx % PIE_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        formatAmount(Number(val ?? 0), summary.currencySymbol),
                        String(name ?? 'Category'),
                      ]}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#cbd5e1',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul className="w-full space-y-2 min-w-0">
                {topCategories.map((cat, idx) => {
                  const pct =
                    categoryTotal > 0
                      ? Math.round((cat.value / categoryTotal) * 100)
                      : 0;
                  return (
                    <li
                      key={cat.name}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              PIE_COLORS[idx % PIE_COLORS.length],
                          }}
                        />
                        <span className="text-slate-700 font-medium truncate">
                          {cat.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                        <span className="text-slate-900 font-semibold">
                          {formatAmount(cat.value, summary.currencySymbol)}
                        </span>
                        <span className="text-slate-400 w-9 text-right">
                          {pct}%
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              No category totals available yet.
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h3 className="text-base font-semibold text-slate-900">
              Expense by month
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {summary.byPeriod.length > 0
                ? `${summary.byPeriod.length} period${summary.byPeriod.length === 1 ? '' : 's'} detected in ${sheet.name} · excludes credit`
                : 'Select both Amount and Date columns to view monthly expenses.'}
            </p>
          </div>
          {summary.byPeriod.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.byPeriod}
                  margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [
                      formatAmount(Number(val ?? 0), summary.currencySymbol),
                      'Expense',
                    ]}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#cbd5e1',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="value"
                    fill="#334155"
                    radius={[4, 4, 0, 0]}
                    barSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              No monthly trend available yet.
            </div>
          )}
        </div>
      </div>
  );
}
