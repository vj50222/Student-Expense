import { useMemo, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import {
  formatAmount,
  ParsedSheet,
  ParsedWorkbook,
  serializeWorkbook,
  SheetSummary,
  triggerDownload,
  XLS_MIME,
} from '../utils/spreadsheet';

interface ShareOverviewCardProps {
  workbook: ParsedWorkbook;
  activeSheet: ParsedSheet;
  summary: SheetSummary;
  fileName: string;
}

function buildXlsExport(workbook: ParsedWorkbook, fileName: string) {
  const baseName = (fileName || 'expenses').replace(/\.(xls|xlsx|csv)$/i, '');
  const xlsFileName = `${baseName}.xls`;
  const { buffer } = serializeWorkbook(workbook, xlsFileName, XLS_MIME);
  return { buffer, xlsFileName };
}

function buildShareSummaryText(
  sheetName: string,
  summary: SheetSummary,
  xlsFileName: string
): string {
  const lines = [
    `Student Expense App — ${sheetName}`,
    summary.dateRange ? `Period: ${summary.dateRange}` : null,
    summary.count > 0
      ? `Total: ${formatAmount(summary.total, summary.currencySymbol)} (${summary.count} entries)`
      : `Entries: 0`,
    summary.byCategory.length > 0
      ? `Top categories: ${summary.byCategory
          .slice(0, 3)
          .map(
            (c) =>
              `${c.name} (${formatAmount(c.value, summary.currencySymbol)})`
          )
          .join(', ')}`
      : null,
    `File: ${xlsFileName}`,
  ].filter(Boolean);

  return lines.join('\n');
}

export function ShareOverviewCard({
  workbook,
  activeSheet,
  summary,
  fileName,
}: ShareOverviewCardProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);

  const baseName = useMemo(
    () => (fileName || 'expenses').replace(/\.(xls|xlsx|csv)$/i, ''),
    [fileName]
  );
  const xlsFileName = `${baseName}.xls`;

  const shareText = useMemo(
    () => buildShareSummaryText(activeSheet.name, summary, xlsFileName),
    [activeSheet.name, summary, xlsFileName]
  );

  const handleShare = async () => {
    setIsSharing(true);
    setFeedback(null);
    try {
      const { buffer } = buildXlsExport(workbook, fileName);
      const xlsFile = new File([buffer], xlsFileName, { type: XLS_MIME });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [xlsFile] })
      ) {
        await navigator.share({
          title: xlsFileName,
          text: shareText,
          files: [xlsFile],
        });
        setFeedback(`Shared ${xlsFileName}.`);
        return;
      }

      // Fallback when browser does not support direct file sharing
      triggerDownload(buffer, XLS_MIME, xlsFileName);
      setFeedback(`Downloaded ${xlsFileName}. You can attach and share it now.`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      try {
        const { buffer } = buildXlsExport(workbook, fileName);
        triggerDownload(buffer, XLS_MIME, xlsFileName);
        setFeedback(
          `Downloaded ${xlsFileName}. You can attach and share it now.`
        );
      } catch {
        setFeedback('Could not prepare the .xls file to share.');
      }
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Share data (.xls)
          </h2>
          <p className="text-xs text-slate-500">
            Share the full workbook as <span className="font-mono">{xlsFileName}</span>.
          </p>
        </div>

        <button
          type="button"
          disabled={isSharing}
          onClick={() => void handleShare()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <Share2 className="w-3.5 h-3.5" />
          {isSharing ? 'Preparing…' : 'Share .xls'}
        </button>
      </div>

      {feedback && (
        <p className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-1.5 text-xs font-medium text-teal-700">
          <Check className="w-3.5 h-3.5 shrink-0" />
          {feedback}
        </p>
      )}
    </section>
  );
}
