import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Mic, Plus, Square, Trash2, Wand2 } from 'lucide-react';
import { getVisibleColumns, ParsedSheet } from '../utils/spreadsheet';
import { ParsedQuickEntry, parseQuickExpenseText } from '../utils/quickParse';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface QuickEntryPanelProps {
  sheet: ParsedSheet;
  canEdit: boolean;
  onAddEntries: (entries: string[][]) => void;
  onEditInForm: (values: string[]) => void;
}

export function AiEntryPanel({
  sheet,
  canEdit,
  onAddEntries,
  onEditInForm,
}: QuickEntryPanelProps) {
  const [promptText, setPromptText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewEntries, setPreviewEntries] = useState<ParsedQuickEntry[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseTextRef = useRef('');

  const supportsVoice = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop errors on unmount
      }
    };
  }, []);

  useEffect(() => {
    setPreviewEntries([]);
    setError(null);
  }, [sheet.name]);

  const runParse = (input: string) => {
    if (!canEdit) return;
    const clean = input.trim();
    if (!clean) {
      setError('Type or speak an expense first.');
      return;
    }
    const parsed = parseQuickExpenseText(clean, sheet);
    if (parsed.length === 0) {
      setError('Could not read any expense details from that note.');
      return;
    }
    setError(null);
    setPreviewEntries(parsed);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runParse(promptText);
  };

  const startVoiceDictation = () => {
    if (!canEdit || isListening) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        'Voice dictation is not supported in this browser. Try Chrome, Edge, or Safari, or type your expense below.'
      );
      return;
    }

    setError(null);
    baseTextRef.current = promptText.trim();

    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.continuous = false;
    recognition.interimResults = true;

    let latestFinal = '';

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += text;
        } else {
          interim += text;
        }
      }
      if (finalChunk) {
        latestFinal = `${latestFinal} ${finalChunk}`.trim();
      }
      const combined = [baseTextRef.current, latestFinal, interim]
        .filter(Boolean)
        .join(' ')
        .trim();
      setPromptText(combined);
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError(
          'Microphone permission was denied. Allow microphone access in your browser to dictate expenses.'
        );
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setError(`Voice dictation stopped (${event.error}). You can type your expense below.`);
      }
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      const finalText = [baseTextRef.current, latestFinal]
        .filter(Boolean)
        .join(' ')
        .trim();
      if (finalText) {
        setPromptText(finalText);
        runParse(finalText);
      }
    };

    try {
      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setError('Could not start voice dictation. Please try again.');
      setIsListening(false);
    }
  };

  const stopVoiceDictation = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      setIsListening(false);
    }
  };

  const updatePreviewCell = (
    entryIdx: number,
    colIdx: number,
    value: string
  ) => {
    setPreviewEntries((prev) =>
      prev.map((entry, idx) => {
        if (idx !== entryIdx) return entry;
        const nextValues = [...entry.values];
        nextValues[colIdx] = value;
        return { ...entry, values: nextValues };
      })
    );
  };

  const removePreviewEntry = (entryIdx: number) => {
    setPreviewEntries((prev) => prev.filter((_, idx) => idx !== entryIdx));
  };

  const handleConfirmAddAll = () => {
    if (previewEntries.length === 0) return;
    onAddEntries(
      previewEntries.map((entry) => entry.values.map((v) => v.trim()))
    );
    setPromptText('');
    setPreviewEntries([]);
    setError(null);
  };

  const handleLoadIntoForm = (entry: ParsedQuickEntry) => {
    onEditInForm(entry.values.map((v) => v.trim()));
    setPromptText('');
    setPreviewEntries([]);
    setError(null);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-slate-900">
            Quick entry with voice or text
          </h2>
          <p className="text-sm text-slate-500">
            Runs directly in your browser using built-in voice dictation and smart parsing — no server, API key, or paid plan needed.
          </p>
        </div>
        {isListening && (
          <span className="inline-flex items-center text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1">
            Listening…
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <textarea
          rows={2}
          value={promptText}
          onChange={(e) => {
            setPromptText(e.target.value);
            if (error) setError(null);
          }}
          disabled={!canEdit}
          placeholder='Example: "Milk and vegetables 320 UPI today" or "Electricity bill 1850 and auto 90"'
          className="w-full px-3.5 py-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-500 resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {!isListening ? (
              <button
                type="button"
                onClick={startVoiceDictation}
                disabled={!canEdit || !supportsVoice}
                title={
                  supportsVoice
                    ? 'Dictate an expense using your browser microphone'
                    : 'Voice dictation is not available in this browser'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-4 h-4 text-teal-700" />
                {supportsVoice ? 'Speak entry' : 'Voice unavailable'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceDictation}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop listening
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={!canEdit || isListening || !promptText.trim()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-4 h-4" />
            Parse entry
          </button>
        </div>
      </form>

      {error && (
        <p
          role="alert"
          className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5"
        >
          {error}
        </p>
      )}

      {previewEntries.length > 0 && (
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800">
              <Check className="w-4 h-4" />
              Ready to add {previewEntries.length} entr
              {previewEntries.length === 1 ? 'y' : 'ies'} to {sheet.name}
            </div>
            <button
              type="button"
              onClick={() => setPreviewEntries([])}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0"
            >
              Discard preview
            </button>
          </div>

          <div className="space-y-3">
            {previewEntries.map((entry, entryIdx) => (
              <div
                key={`preview-${entryIdx}`}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {getVisibleColumns(sheet).map((col) => (
                    <label
                      key={`preview-${entryIdx}-col-${col.index}`}
                      className="space-y-1 text-xs text-slate-600"
                    >
                      <span className="block font-medium text-slate-700">
                        {col.name}
                      </span>
                      <input
                        type="text"
                        value={entry.values[col.index] ?? ''}
                        onChange={(e) =>
                          updatePreviewCell(entryIdx, col.index, e.target.value)
                        }
                        className={`w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 ${
                          col.type === 'number' || col.type === 'date'
                            ? 'font-mono tabular-nums'
                            : ''
                        }`}
                      />
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-500">{entry.note}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadIntoForm(entry)}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 underline whitespace-nowrap shrink-0"
                    >
                      Edit in form
                    </button>
                    {previewEntries.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removePreviewEntry(entryIdx)}
                        aria-label={`Remove parsed entry ${entryIdx + 1}`}
                        className="p-1 rounded text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleConfirmAddAll}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {previewEntries.length === 1
                ? 'Add entry'
                : `Add all ${previewEntries.length} entries`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
