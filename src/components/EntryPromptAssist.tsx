import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ImageUp,
  Loader2,
  Mic,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { ParsedSheet } from '../utils/spreadsheet';
import { parseQuickExpenseText } from '../utils/quickParse';
import {
  extractInvoiceTextFromImage,
  parseInvoiceOcrText,
} from '../utils/invoiceOcr';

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

interface EntryPromptAssistProps {
  sheet: ParsedSheet;
  canEdit: boolean;
  isEditing?: boolean;
  onApplyValues: (values: string[], sourceLabel: string) => void;
}

type AssistTab = 'voice' | 'invoice';

export function EntryPromptAssist({
  sheet,
  canEdit,
  isEditing = false,
  onApplyValues,
}: EntryPromptAssistProps) {
  const [activeMode, setActiveMode] = useState<AssistTab>('voice');
  const [promptText, setPromptText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [showExtractedText, setShowExtractedText] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedNote, setAppliedNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseTextRef = useRef('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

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
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const applyFromPrompt = (input: string, sourceLabel: string) => {
    const clean = input.trim();
    if (!clean) {
      setError('Type or speak an expense first.');
      return;
    }
    const parsed = parseQuickExpenseText(clean, sheet, {
      preserveDateIfMissing: isEditing,
    });
    if (parsed.length === 0) {
      setError('Could not read expense details from that prompt.');
      return;
    }
    setError(null);
    setAppliedNote(`Filled from ${sourceLabel} — review below before saving.`);
    onApplyValues(
      parsed[0].values.map((v) => v.trim()),
      sourceLabel
    );
  };

  const startVoiceDictation = () => {
    if (!canEdit || isListening) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        'Voice dictation is not supported in this browser. Try Chrome, Edge, or Safari, or type your prompt.'
      );
      return;
    }

    setError(null);
    setAppliedNote(null);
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
        setError('Microphone access was blocked. Allow microphone permission to dictate.');
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setError(`Voice input stopped (${event.error}). You can type your expense instead.`);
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
        applyFromPrompt(finalText, 'voice');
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

  const clearInvoice = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewName('');
    setExtractedText('');
    setShowExtractedText(false);
    setOcrProgress(0);
    setOcrStatus('');
    setError(null);
    setAppliedNote(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleInvoiceFile = async (file: File) => {
    if (!canEdit) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a photo or screenshot of an invoice (PNG, JPG, or WebP).');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const nextUrl = URL.createObjectURL(file);
    setPreviewUrl(nextUrl);
    setPreviewName(file.name);
    setExtractedText('');
    setShowExtractedText(false);
    setError(null);
    setAppliedNote(null);
    setIsScanning(true);
    setOcrProgress(0.05);
    setOcrStatus('Starting reader…');

    try {
      const text = await extractInvoiceTextFromImage(file, (update) => {
        setOcrProgress(update.progress);
        setOcrStatus(update.status);
      });
      setExtractedText(text);
      if (!text) {
        setError('Could not detect readable text on this image. Try a clearer photo.');
        return;
      }
      const values = parseInvoiceOcrText(text, sheet, file.name, {
        preserveDateIfMissing: isEditing,
      });
      setAppliedNote('Filled from invoice copy — review fields below before saving.');
      onApplyValues(values, 'invoice');
    } catch (err) {
      console.error('Invoice OCR failed:', err);
      setError(
        err instanceof Error
          ? `Could not scan invoice image: ${err.message}`
          : 'Could not scan invoice image. Please enter the fields manually.'
      );
    } finally {
      setIsScanning(false);
      setOcrStatus('');
    }
  };

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleInvoiceFile(file);
    }
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-900">
            {isEditing
              ? 'Update fields with AI prompt'
              : 'Quick fill with AI prompt'}
          </div>
          <p className="text-[11px] text-slate-500">
            Runs privately in your browser — no API key or paid billing needed.
          </p>
        </div>

        <div
          className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200"
          role="group"
          aria-label="Quick fill input mode"
        >
          <button
            type="button"
            onClick={() => {
              setActiveMode('voice');
              setError(null);
            }}
            aria-pressed={activeMode === 'voice'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeMode === 'voice'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            Voice / Prompt
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveMode('invoice');
              setError(null);
            }}
            aria-pressed={activeMode === 'invoice'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeMode === 'invoice'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImageUp className="w-3.5 h-3.5" />
            Invoice image
          </button>
        </div>
      </div>

      {activeMode === 'voice' ? (
        <div className="space-y-2.5">
          <textarea
            rows={2}
            value={promptText}
            onChange={(e) => {
              setPromptText(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                applyFromPrompt(promptText, 'prompt');
              }
            }}
            disabled={!canEdit || isListening}
            placeholder='Example: "Milk and vegetables 320 UPI today" or "Electricity bill 1850"'
            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 disabled:bg-slate-100 disabled:text-slate-500 resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {!isListening ? (
              <button
                type="button"
                onClick={startVoiceDictation}
                disabled={!canEdit || !supportsVoice}
                title={
                  supportsVoice
                    ? 'Speak an expense using your microphone'
                    : 'Voice dictation is not supported in this browser'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-3.5 h-3.5 text-teal-700" />
                {supportsVoice ? 'Speak expense' : 'Voice unavailable'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceDictation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-xs font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop listening
              </button>
            )}

            <button
              type="button"
              onClick={() => applyFromPrompt(promptText, 'prompt')}
              disabled={!canEdit || isListening || !promptText.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Fill fields
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={onFileInputChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onFileInputChange}
            className="hidden"
          />

          {!previewUrl ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canEdit || isScanning}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ImageUp className="w-3.5 h-3.5 text-teal-700" />
                Upload invoice copy
              </button>
              <button
                type="button"
                disabled={!canEdit || isScanning}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5 text-teal-700" />
                Take photo
              </button>
            </div>
          ) : (
            <div className="flex items-start gap-3 bg-white border border-slate-200 rounded-lg p-2.5">
              <img
                src={previewUrl}
                alt="Invoice preview"
                className="w-14 h-14 object-cover rounded-md border border-slate-200 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 truncate">
                    {previewName || 'Invoice image'}
                  </span>
                  <button
                    type="button"
                    onClick={clearInvoice}
                    disabled={isScanning}
                    aria-label="Remove invoice image"
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-40"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isScanning ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                      <Loader2 className="w-3 h-3 animate-spin text-teal-700" />
                      <span>{ocrStatus || 'Reading invoice…'}</span>
                      <span className="ml-auto font-mono tabular-nums">
                        {Math.round(ocrProgress * 100)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-700 transition-all duration-200"
                        style={{ width: `${Math.round(ocrProgress * 100)}%` }}
                      />
                    </div>
                  </div>
                ) : extractedText ? (
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setShowExtractedText((s) => !s)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800"
                    >
                      {showExtractedText ? (
                        <>
                          <ChevronUp className="w-3 h-3" />
                          Hide detected text
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3 h-3" />
                          View detected text
                        </>
                      )}
                    </button>
                    {showExtractedText && (
                      <pre className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2 max-h-24 overflow-y-auto whitespace-pre-wrap font-mono">
                        {extractedText}
                      </pre>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}

      {appliedNote && !error && (
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700">
          <Check className="w-3.5 h-3.5 shrink-0" />
          {appliedNote}
        </p>
      )}
    </div>
  );
}
