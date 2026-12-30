import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Download,
  FileSpreadsheet,
  HardDrive,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ColumnMapping,
  computeSheetSummary,
  createBlankWorkbook,
  detectColumnMapping,
  ensureCreditOptionOnColumns,
  findTypeAndAmountColumns,
  formatAmount,
  getVisibleColumns,
  isCreditType,
  normalizeWorkbookPaymentOptions,
  parseNumericValue,
  ParsedWorkbook,
  parseWorkbookBuffer,
  serializeWorkbook,
  SheetRow,
  triggerDownload,
  XLSX_MIME,
  XLS_MIME,
  CSV_MIME,
} from './utils/spreadsheet';
import {
  clearLocalWorkbook,
  loadLocalWorkbook,
  saveLocalWorkbook,
  StoredWorkbookRecord,
} from './utils/localStorageDb';
import { LocalSetupScreen } from './components/LocalSetupScreen';
import {
  ConfirmActionModal,
  ConfirmDeleteModal,
} from './components/ConfirmSaveModal';
import { EntryForm } from './components/EntryForm';
import { ColumnMappingCard, ExpenseCharts } from './components/ExpenseCharts';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ShareOverviewCard } from './components/ShareOverviewCard';

type WorkspaceTab = 'entries' | 'overview';

function formatSavedTime(iso: string | null): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function detectMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xls')) return XLS_MIME;
  if (lower.endsWith('.csv')) return CSV_MIME;
  return XLSX_MIME;
}

export default function App() {
  const [isLoadingLocal, setIsLoadingLocal] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [fileName, setFileName] = useState<string>('');
  const [fileMimeType, setFileMimeType] = useState<string>(XLSX_MIME);
  const [importedAt, setImportedAt] = useState<string>('');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('entries');
  const [entriesViewMode, setEntriesViewMode] = useState<'list' | 'table'>('list');
  const [mappingsBySheet, setMappingsBySheet] = useState<
    Record<string, ColumnMapping>
  >({});

  const [searchQuery, setSearchQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [editingRow, setEditingRow] = useState<SheetRow | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [deletingRow, setDeletingRow] = useState<SheetRow | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const bannerTimerRef = useRef<number | null>(null);
  const sidebarImportRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback(
    (tone: 'success' | 'error', text: string) => {
      setStatusBanner({ tone, text });
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setStatusBanner(null);
      }, 4200);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  const hydrateWorkbookState = useCallback(
    (record: StoredWorkbookRecord) => {
      const normalizedWorkbook = normalizeWorkbookPaymentOptions(record.workbook);
      setFileName(record.fileName);
      setFileMimeType(record.mimeType);
      setImportedAt(record.importedAt);
      setLastSavedAt(record.savedAt);
      setWorkbook(normalizedWorkbook);

      const firstSheet = normalizedWorkbook.sheetNames[0] ?? '';
      setActiveSheetName(firstSheet);

      const nextMappings: Record<string, ColumnMapping> = {};
      for (const name of normalizedWorkbook.sheetNames) {
        const sheet = normalizedWorkbook.sheets[name];
        if (sheet) {
          nextMappings[name] = detectColumnMapping(sheet);
        }
      }
      setMappingsBySheet(nextMappings);
      setSearchQuery('');
      setSortCol(null);
      setActiveTab('entries');
      setSetupError(null);
    },
    []
  );

  // Load saved workbook from this device on startup
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const stored = await loadLocalWorkbook();
        if (active && stored) {
          hydrateWorkbookState(stored);
        }
      } finally {
        if (active) setIsLoadingLocal(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrateWorkbookState]);

  const persistWorkbook = useCallback(
    async (
      nextWb: ParsedWorkbook,
      meta?: { fileName?: string; mimeType?: string; importedAt?: string }
    ) => {
      const now = new Date().toISOString();
      const record: StoredWorkbookRecord = {
        id: 'active',
        fileName: meta?.fileName ?? fileName,
        mimeType: meta?.mimeType ?? fileMimeType,
        importedAt: meta?.importedAt ?? importedAt ?? now,
        savedAt: now,
        workbook: nextWb,
      };
      setLastSavedAt(now);
      try {
        await saveLocalWorkbook(record);
      } catch (err) {
        console.error('Failed to save locally:', err);
        showToast('error', 'Could not save changes to device storage.');
      }
    },
    [fileName, fileMimeType, importedAt, showToast]
  );

  const importSpreadsheetFile = async (file: File) => {
    setIsImporting(true);
    setSetupError(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseWorkbookBuffer(buffer);
      const mimeType = detectMimeType(file);
      const now = new Date().toISOString();
      const record: StoredWorkbookRecord = {
        id: 'active',
        fileName: file.name,
        mimeType,
        importedAt: now,
        savedAt: now,
        workbook: parsed,
      };
      await saveLocalWorkbook(record);
      hydrateWorkbookState(record);
      showToast(
        'success',
        `Imported ${file.name} and saved it locally on this device.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not read that spreadsheet file.';
      if (workbook) {
        showToast('error', msg);
      } else {
        setSetupError(msg);
      }
    } finally {
      setIsImporting(false);
    }
  };

  const handleStartBlank = async () => {
    setIsImporting(true);
    setSetupError(null);
    try {
      const blank = createBlankWorkbook('Expenses');
      const now = new Date().toISOString();
      const record: StoredWorkbookRecord = {
        id: 'active',
        fileName: 'Student-Expense.xlsx',
        mimeType: XLSX_MIME,
        importedAt: now,
        savedAt: now,
        workbook: blank,
      };
      await saveLocalWorkbook(record);
      hydrateWorkbookState(record);
      showToast(
        'success',
        'Created a blank expense sheet saved on this device.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleSidebarImportChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (workbook) {
      setPendingImportFile(file);
    } else {
      void importSpreadsheetFile(file);
    }
  };

  const handleConfirmReplaceImport = () => {
    const file = pendingImportFile;
    setPendingImportFile(null);
    if (file) {
      void importSpreadsheetFile(file);
    }
  };

  const handleConfirmClearLocal = async () => {
    setShowClearConfirm(false);
    await clearLocalWorkbook();
    setWorkbook(null);
    setFileName('');
    setFileMimeType(XLSX_MIME);
    setImportedAt('');
    setLastSavedAt(null);
    setActiveSheetName('');
    setMappingsBySheet({});
    setSearchQuery('');
    setSortCol(null);
    setStatusBanner(null);
  };

  const activeSheet = useMemo(() => {
    if (!workbook) return null;
    return (
      workbook.sheets[activeSheetName] ??
      workbook.sheets[workbook.sheetNames[0]] ??
      null
    );
  }, [workbook, activeSheetName]);

  const activeMapping = useMemo<ColumnMapping>(() => {
    if (!activeSheet) {
      return {
        dateCol: null,
        amountCol: null,
        categoryCol: null,
        descriptionCol: null,
      };
    }
    return mappingsBySheet[activeSheet.name] ?? detectColumnMapping(activeSheet);
  }, [activeSheet, mappingsBySheet]);

  const visibleColumns = useMemo(
    () => (activeSheet ? getVisibleColumns(activeSheet) : []),
    [activeSheet]
  );

  const filteredRows = useMemo(() => {
    if (!activeSheet) return [];
    const q = searchQuery.trim().toLowerCase();
    let list = q
      ? activeSheet.rows.filter((r) =>
          visibleColumns.some((c) =>
            (r.values[c.index] ?? '').toLowerCase().includes(q)
          )
        )
      : [...activeSheet.rows];

    if (sortCol !== null) {
      const col = activeSheet.columns[sortCol];
      const mult = sortDir === 'asc' ? 1 : -1;
      list = [...list].sort((a, b) => {
        const av = a.values[sortCol] ?? '';
        const bv = b.values[sortCol] ?? '';
        if (col?.type === 'number') {
          const an = parseNumericValue(av) ?? -Infinity;
          const bn = parseNumericValue(bv) ?? -Infinity;
          return (an - bn) * mult;
        }
        return av.localeCompare(bv, undefined, { numeric: true }) * mult;
      });
    }

    return list;
  }, [activeSheet, visibleColumns, searchQuery, sortCol, sortDir]);

  const summary = useMemo(() => {
    if (!activeSheet) {
      return {
        total: 0,
        totalExpense: 0,
        totalCredit: 0,
        count: 0,
        average: 0,
        largest: 0,
        dateRange: null,
        currencySymbol: '',
        byCategory: [],
        byPeriod: [],
      };
    }
    return computeSheetSummary(activeSheet, filteredRows, activeMapping);
  }, [activeSheet, filteredRows, activeMapping]);

  const handleSort = (colIndex: number) => {
    if (sortCol === colIndex) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(colIndex);
      setSortDir('asc');
    }
  };

  const refreshSuggestions = (
    sheetCols: NonNullable<typeof activeSheet>['columns'],
    rows: SheetRow[]
  ) =>
    ensureCreditOptionOnColumns(
      sheetCols.map((col) => {
        if (col.validationOptions && col.validationOptions.length > 0) return col;
        if (col.hidden) return col;
        if (col.type !== 'category' && col.type !== 'text') return col;
        const counts = new Map<string, number>();
        for (const r of rows) {
          const t = (r.values[col.index] ?? '').trim();
          if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
        }
        if (counts.size > 0 && counts.size <= 30) {
          return {
            ...col,
            suggestions: Array.from(counts.entries())
              .sort((a, b) => b[1] - a[1])
              .map(([label]) => label),
          };
        }
        return col;
      })
    );

  const handleAddRow = (values: string[]) => {
    if (!workbook || !activeSheet) return;
    const newRow: SheetRow = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      values,
    };
    const nextRows = [newRow, ...activeSheet.rows];
    const nextWb: ParsedWorkbook = {
      ...workbook,
      sheets: {
        ...workbook.sheets,
        [activeSheet.name]: {
          ...activeSheet,
          rows: nextRows,
          columns: refreshSuggestions(activeSheet.columns, nextRows),
        },
      },
    };
    setWorkbook(nextWb);
    void persistWorkbook(nextWb);
    setShowAddModal(false);
    showToast('success', 'Entry added and saved on this device.');
  };

  const handleUpdateRow = (values: string[]) => {
    if (!workbook || !activeSheet || !editingRow) return;
    const nextRows = activeSheet.rows.map((r) =>
      r.id === editingRow.id ? { ...r, values } : r
    );
    const nextWb: ParsedWorkbook = {
      ...workbook,
      sheets: {
        ...workbook.sheets,
        [activeSheet.name]: {
          ...activeSheet,
          rows: nextRows,
          columns: refreshSuggestions(activeSheet.columns, nextRows),
        },
      },
    };
    setWorkbook(nextWb);
    void persistWorkbook(nextWb);
    setEditingRow(null);
    showToast('success', 'Entry updated and saved on this device.');
  };

  const handleConfirmDeleteRow = () => {
    if (!workbook || !activeSheet || !deletingRow) return;
    const nextRows = activeSheet.rows.filter((r) => r.id !== deletingRow.id);
    const nextWb: ParsedWorkbook = {
      ...workbook,
      sheets: {
        ...workbook.sheets,
        [activeSheet.name]: {
          ...activeSheet,
          rows: nextRows,
        },
      },
    };
    setWorkbook(nextWb);
    void persistWorkbook(nextWb);
    setDeletingRow(null);
    showToast('success', 'Entry deleted from this device.');
  };

  const handleDownloadBackup = () => {
    if (!workbook || !fileName) return;
    const { buffer, contentType, extension } = serializeWorkbook(
      workbook,
      fileName,
      fileMimeType
    );
    const baseName = fileName.replace(/\.(xls|xlsx|csv)$/i, '');
    triggerDownload(buffer, contentType, `${baseName}-backup${extension}`);
  };

  const describeRow = (row: SheetRow): string => {
    if (!activeSheet) return 'this entry';
    const pieces: string[] = [];
    if (
      activeMapping.descriptionCol !== null &&
      row.values[activeMapping.descriptionCol]
    ) {
      pieces.push(row.values[activeMapping.descriptionCol]);
    }
    if (
      activeMapping.amountCol !== null &&
      row.values[activeMapping.amountCol]
    ) {
      pieces.push(row.values[activeMapping.amountCol]);
    }
    if (pieces.length === 0) {
      const fallback = visibleColumns
        .map((c) => row.values[c.index] ?? '')
        .filter(Boolean)
        .slice(0, 2)
        .join(' · ');
      return fallback || 'this entry';
    }
    return pieces.join(' · ');
  };

  if (isLoadingLocal) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <RefreshCw className="w-4 h-4 animate-spin text-teal-700" />
          Loading saved data…
        </div>
      </div>
    );
  }

  if (!workbook || !activeSheet) {
    return (
      <LocalSetupScreen
        isBusy={isImporting}
        errorMessage={setupError}
        onImportFile={(file) => void importSpreadsheetFile(file)}
        onStartBlank={() => void handleStartBlank()}
      />
    );
  }

  const savedLabel = formatSavedTime(lastSavedAt);
  const { typeColIndex: activeTypeColIndex } = findTypeAndAmountColumns(activeSheet);
  const isCreditRow = (row: SheetRow) =>
    activeTypeColIndex !== null &&
    isCreditType(row.values[activeTypeColIndex] ?? '');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <input
        ref={sidebarImportRef}
        type="file"
        accept=".xls,.xlsx,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        onChange={handleSidebarImportChange}
        className="hidden"
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            Student Expense App
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          <nav className="space-y-1" aria-label="Primary navigation">
            <button
              type="button"
              onClick={() => setActiveTab('entries')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'entries'
                  ? 'bg-teal-50 text-teal-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <List className="w-4 h-4 shrink-0" />
              Entries
              <span className="ml-auto text-xs font-mono tabular-nums text-slate-400">
                {activeSheet.rows.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'overview'
                  ? 'bg-teal-50 text-teal-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              Overview
            </button>
          </nav>

          {workbook.sheetNames.length > 0 && (
            <div className="space-y-1.5 pt-4 border-t border-slate-100">
              <div className="px-3 text-xs font-medium text-slate-400">
                Workbook sheets
              </div>
              <div className="space-y-0.5">
                {workbook.sheetNames.map((name) => {
                  const selected = name === activeSheet.name;
                  const count = workbook.sheets[name]?.rows.length ?? 0;
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        setActiveSheetName(name);
                        setSortCol(null);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                        selected
                          ? 'bg-slate-100 text-slate-900 font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className="truncate">{name}</span>
                      <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => sidebarImportRef.current?.click()}
              disabled={isImporting}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4 shrink-0" />
              Import spreadsheet
            </button>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              Download backup
            </button>
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-red-700 hover:bg-red-50 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              Clear local data
            </button>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <HardDrive className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            Stored on this device
          </div>
          {savedLabel && (
            <div className="text-[11px] text-slate-500">
              Auto-saved at {savedLabel}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-4.5 h-4.5 text-teal-700 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 truncate">
              {fileName}
            </span>
            <span className="hidden sm:inline text-xs text-slate-400 shrink-0">
              /
            </span>
            <span className="hidden sm:inline text-xs text-slate-600 truncate">
              {activeSheet.name}
            </span>
            <span className="hidden md:inline text-xs text-slate-400 shrink-0">
              ·
            </span>
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap shrink-0">
              Saved on device{savedLabel ? ` (${savedLabel})` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('entries')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'entries'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 bg-slate-100'
            }`}
          >
            Entries ({activeSheet.rows.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'overview'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 bg-slate-100'
            }`}
          >
            Overview
          </button>
          {workbook.sheetNames.length > 1 && (
            <select
              aria-label="Select worksheet"
              value={activeSheet.name}
              onChange={(e) => {
                setActiveSheetName(e.target.value);
                setSortCol(null);
              }}
              className="ml-auto h-7 px-2 rounded-md border border-slate-300 bg-white text-xs text-slate-800 shrink-0"
            >
              {workbook.sheetNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Workspace Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {statusBanner && (
            <div
              role="status"
              className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between gap-4 ${
                statusBanner.tone === 'success'
                  ? 'bg-teal-50 border-teal-200 text-teal-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <span>{statusBanner.text}</span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-xs font-medium underline whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* ENTRIES LIST / TABLE TAB */}
          {activeTab === 'entries' && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search across all columns…"
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap mr-1">
                    {filteredRows.length}{' '}
                    {filteredRows.length === 1 ? 'entry' : 'entries'}
                  </span>

                  <div
                    className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200"
                    role="group"
                    aria-label="View mode"
                  >
                    <button
                      type="button"
                      onClick={() => setEntriesViewMode('list')}
                      aria-pressed={entriesViewMode === 'list'}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        entriesViewMode === 'list'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      List
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntriesViewMode('table')}
                      aria-pressed={entriesViewMode === 'table'}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        entriesViewMode === 'table'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Table2 className="w-3.5 h-3.5" />
                      Table
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAddModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add new entry
                  </button>
                </div>
              </div>

              {filteredRows.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-3">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-900">
                      {searchQuery
                        ? 'No entries match your search'
                        : 'No entries found in this sheet'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {searchQuery
                        ? 'Try a different keyword or clear the search input.'
                        : 'Add your first expense entry to get started.'}
                    </p>
                  </div>
                  {!searchQuery && (
                    <button
                      type="button"
                      onClick={() => setShowAddModal(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add new entry
                    </button>
                  )}
                </div>
              ) : entriesViewMode === 'list' ? (
                <ul className="divide-y divide-slate-100">
                  {filteredRows.map((row) => {
                    const usedIndexes = new Set<number>();

                    const amountIdx = activeMapping.amountCol;
                    const rawAmount =
                      amountIdx !== null ? (row.values[amountIdx] ?? '').trim() : '';
                    const parsedAmount =
                      amountIdx !== null && rawAmount
                        ? parseNumericValue(rawAmount)
                        : null;
                    const displayAmount =
                      parsedAmount !== null
                        ? formatAmount(parsedAmount, summary.currencySymbol)
                        : rawAmount;
                    if (amountIdx !== null) usedIndexes.add(amountIdx);

                    let titleIdx: number | null = activeMapping.descriptionCol;
                    if (
                      titleIdx === null ||
                      !(row.values[titleIdx] ?? '').trim()
                    ) {
                      titleIdx =
                        visibleColumns.find(
                          (c) =>
                            c.index !== amountIdx &&
                            c.index !== activeMapping.dateCol &&
                            c.index !== activeMapping.categoryCol &&
                            (row.values[c.index] ?? '').trim().length > 0
                        )?.index ??
                        (activeMapping.categoryCol !== null &&
                        (row.values[activeMapping.categoryCol] ?? '').trim()
                          ? activeMapping.categoryCol
                          : null) ??
                        (activeMapping.dateCol !== null &&
                        (row.values[activeMapping.dateCol] ?? '').trim()
                          ? activeMapping.dateCol
                          : null);
                    }
                    const titleText =
                      titleIdx !== null
                        ? (row.values[titleIdx] ?? '').trim()
                        : 'Untitled entry';
                    if (titleIdx !== null) usedIndexes.add(titleIdx);

                    const metaParts: string[] = [];
                    if (
                      activeMapping.dateCol !== null &&
                      !usedIndexes.has(activeMapping.dateCol)
                    ) {
                      const val = (row.values[activeMapping.dateCol] ?? '').trim();
                      if (val) {
                        metaParts.push(val);
                        usedIndexes.add(activeMapping.dateCol);
                      }
                    }
                    if (
                      activeMapping.categoryCol !== null &&
                      !usedIndexes.has(activeMapping.categoryCol)
                    ) {
                      const val = (
                        row.values[activeMapping.categoryCol] ?? ''
                      ).trim();
                      if (val) {
                        metaParts.push(val);
                        usedIndexes.add(activeMapping.categoryCol);
                      }
                    }
                    for (const col of visibleColumns) {
                      if (usedIndexes.has(col.index)) continue;
                      const val = (row.values[col.index] ?? '').trim();
                      if (!val) continue;
                      metaParts.push(`${col.name}: ${val}`);
                    }

                    const isCredit = isCreditRow(row);

                    return (
                      <li
                        key={row.id}
                        className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                          isCredit
                            ? 'bg-emerald-50 hover:bg-emerald-100/70'
                            : 'bg-amber-50 hover:bg-amber-100/70'
                        }`}
                      >
                        <div className="min-w-0 w-full sm:w-auto sm:flex-1 space-y-0.5">
                          <div className="text-sm font-semibold text-slate-900 break-words">
                            {titleText}
                          </div>
                          {metaParts.length > 0 && (
                            <p className="text-xs text-slate-500 break-words">
                              {metaParts.join(' · ')}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                          {displayAmount && (
                            <span
                              className={`text-sm font-semibold font-mono tabular-nums whitespace-nowrap ${
                                isCredit ? 'text-emerald-800' : 'text-slate-900'
                              }`}
                            >
                              {displayAmount}
                            </span>
                          )}
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingRow(row)}
                              aria-label={`Edit entry ${describeRow(row)}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRow(row)}
                              aria-label={`Delete entry ${describeRow(row)}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        {visibleColumns.map((col) => (
                          <th
                            key={col.index}
                            className={`px-4 py-2.5 text-xs font-semibold text-slate-600 whitespace-nowrap ${
                              col.type === 'number' ? 'text-right' : 'text-left'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSort(col.index)}
                              className={`inline-flex items-center gap-1 hover:text-slate-900 transition-colors ${
                                col.type === 'number' ? 'flex-row-reverse' : ''
                              }`}
                            >
                              {col.name}
                              <ArrowUpDown
                                className={`w-3 h-3 ${
                                  sortCol === col.index
                                    ? 'text-teal-700'
                                    : 'text-slate-400'
                                }`}
                              />
                            </button>
                          </th>
                        ))}
                        <th className="px-4 py-2.5 text-xs font-semibold text-slate-600 text-right whitespace-nowrap">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.map((row) => {
                        const isCredit = isCreditRow(row);
                        return (
                          <tr
                            key={row.id}
                            className={`transition-colors ${
                              isCredit
                                ? 'bg-emerald-50 hover:bg-emerald-100/70'
                                : 'bg-amber-50 hover:bg-amber-100/70'
                            }`}
                          >
                            {visibleColumns.map((col) => (
                              <td
                                key={col.index}
                                className={`px-4 py-2.5 whitespace-nowrap max-w-[300px] truncate ${
                                  isCredit && col.type === 'number'
                                    ? 'text-emerald-800 font-semibold'
                                    : 'text-slate-800'
                                } ${
                                  col.type === 'number' || col.type === 'date'
                                    ? 'font-mono tabular-nums'
                                    : ''
                                } ${
                                  col.type === 'number' ? 'text-right' : 'text-left'
                                }`}
                                title={row.values[col.index] ?? ''}
                              >
                                {row.values[col.index] || '—'}
                              </td>
                            ))}
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingRow(row)}
                                aria-label={`Edit entry ${describeRow(row)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingRow(row)}
                                aria-label={`Delete entry ${describeRow(row)}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <div className="text-xs font-medium text-slate-500">
                    Net balance
                  </div>
                  <div
                    className={`text-2xl font-semibold font-mono tabular-nums ${
                      activeMapping.amountCol !== null && summary.total > 0
                        ? 'text-teal-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {activeMapping.amountCol !== null
                      ? formatAmount(summary.total, summary.currencySymbol)
                      : '—'}
                  </div>
                  <div className="text-xs text-slate-500 pt-1">
                    {summary.dateRange
                      ? `${summary.dateRange} · Credit +, expenses −`
                      : 'Credit +, expenses −'}
                  </div>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-1">
                  <div className="text-xs font-medium text-amber-800">
                    Total Expense
                  </div>
                  <div className="text-2xl font-semibold text-amber-950 font-mono tabular-nums">
                    {activeMapping.amountCol !== null
                      ? formatAmount(summary.totalExpense, summary.currencySymbol)
                      : '—'}
                  </div>
                  <div className="text-xs text-amber-700/80 pt-1">
                    All non-credit entries
                  </div>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-1">
                  <div className="text-xs font-medium text-emerald-800">
                    Total Credit
                  </div>
                  <div className="text-2xl font-semibold text-emerald-950 font-mono tabular-nums">
                    {activeMapping.amountCol !== null
                      ? formatAmount(summary.totalCredit, summary.currencySymbol)
                      : '—'}
                  </div>
                  <div className="text-xs text-emerald-700/80 pt-1">
                    All credit entries
                  </div>
                </div>
              </div>

              <ExpenseCharts sheet={activeSheet} summary={summary} />

              <ShareOverviewCard
                workbook={workbook}
                activeSheet={activeSheet}
                summary={summary}
                fileName={fileName}
              />

              <ColumnMappingCard
                sheet={activeSheet}
                mapping={activeMapping}
                onChangeMapping={(next) =>
                  setMappingsBySheet((prev) => ({
                    ...prev,
                    [activeSheet.name]: next,
                  }))
                }
                onImportSpreadsheet={() => sidebarImportRef.current?.click()}
                isImporting={isImporting}
              />
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      {showAddModal && (
        <EntryForm
          sheet={activeSheet}
          currencySymbol={summary.currencySymbol}
          mode="edit-modal"
          canEdit
          onSubmit={(vals) => handleAddRow(vals)}
          onCancel={() => setShowAddModal(false)}
        />
      )}

      {editingRow && (
        <EntryForm
          sheet={activeSheet}
          initialValues={editingRow.values}
          currencySymbol={summary.currencySymbol}
          mode="edit-modal"
          canEdit
          onSubmit={(vals) => handleUpdateRow(vals)}
          onCancel={() => setEditingRow(null)}
        />
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(deletingRow)}
        rowLabel={deletingRow ? describeRow(deletingRow) : ''}
        onConfirm={handleConfirmDeleteRow}
        onCancel={() => setDeletingRow(null)}
      />

      <ConfirmActionModal
        isOpen={Boolean(pendingImportFile)}
        title="Replace local spreadsheet?"
        description={`Importing "${pendingImportFile?.name ?? ''}" will replace the expense data currently stored on this device. Download a backup first if you want to keep a copy.`}
        confirmLabel="Replace & import"
        tone="primary"
        onConfirm={handleConfirmReplaceImport}
        onCancel={() => setPendingImportFile(null)}
      />

      <ConfirmActionModal
        isOpen={showClearConfirm}
        title="Clear all local data?"
        description={`This will remove "${fileName}" and all saved entries from this device's browser storage. Make sure you have downloaded a backup first if you need to keep them.`}
        confirmLabel="Clear local data"
        tone="danger"
        onConfirm={() => void handleConfirmClearLocal()}
        onCancel={() => setShowClearConfirm(false)}
      />
    </div>
  );
}
