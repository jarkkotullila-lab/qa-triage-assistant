import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  HelpCircle,
  Loader2,
  Play,
  RefreshCw,
  ServerOff,
  X,
} from 'lucide-react';
import {
  ApiError,
  checkBackendHealth,
  deleteRun,
  fetchTemplates,
  getApiBaseUrl,
  inspectArtifacts,
  runTriage,
  setApiBaseUrl,
} from './api/client';
import type {
  ClientTemplate,
  TriageResponse,
  UploadInspectResponse,
} from './types/triage';
import {
  FALLBACK_TEMPLATES,
  SAMPLE_SCENARIOS,
  type SampleScenario,
} from './data/sampleFixtures';
import { ArtifactDropzone } from './components/ArtifactDropzone';
import { TestPicker } from './components/TestPicker';
import { PrivacyAndContextPanel } from './components/PrivacyAndContextPanel';
import { ResultsSplitView } from './components/ResultsSplitView';
import { WelcomeBanner } from './components/WelcomeBanner';
import { HelpGuideModal } from './components/HelpGuideModal';

const WELCOME_DISMISSED_STORAGE_KEY = 'qa_triage_welcome_dismissed';

function readWelcomeDismissed(): boolean {
  try {
    return window.localStorage.getItem(WELCOME_DISMISSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function parseCommaTerms(raw: string): string[] {
  return raw
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean);
}

export default function App() {
  const [backendStatus, setBackendStatus] = useState<'checking' | 'connected' | 'offline'>(
    'checking',
  );
  const [backendUrl, setBackendUrl] = useState<string>(() => getApiBaseUrl());
  const [backendUrlInput, setBackendUrlInput] = useState<string>(() => getApiBaseUrl());
  const [templates, setTemplates] = useState<ClientTemplate[]>(FALLBACK_TEMPLATES);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    FALLBACK_TEMPLATES[0].id,
  );
  const [offlineBannerDismissed, setOfflineBannerDismissed] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(() => readWelcomeDismissed());
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const handleDismissWelcome = () => {
    setWelcomeDismissed(true);
    try {
      window.localStorage.setItem(WELCOME_DISMISSED_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const [files, setFiles] = useState<File[]>([]);
  const [inspectResponse, setInspectResponse] = useState<UploadInspectResponse | null>(null);
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);

  const [strictRedaction, setStrictRedaction] = useState(true);
  const [sendScreenshotsToLlm, setSendScreenshotsToLlm] = useState(false);
  const [extraRedactionTerms, setExtraRedactionTerms] = useState('');
  const [environmentOverride, setEnvironmentOverride] = useState('');
  const [consultantNotes, setConsultantNotes] = useState('');
  const [testSnippet, setTestSnippet] = useState('');

  const [triageResult, setTriageResult] = useState<TriageResponse | null>(null);
  const [isTriaging, setIsTriaging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<SampleScenario['id'] | null>(null);

  const inspectAbortRef = useRef<AbortController | null>(null);
  const triageAbortRef = useRef<AbortController | null>(null);

  const isSampleMode = activeSampleId !== null;
  const hasSessionData = files.length > 0 || inspectResponse !== null || triageResult !== null;

  const connectBackend = useCallback(async (overrideUrl?: string) => {
    if (overrideUrl !== undefined) {
      const normalized = setApiBaseUrl(overrideUrl);
      setBackendUrl(normalized);
      setBackendUrlInput(normalized);
    }
    setBackendStatus('checking');
    try {
      const [liveTemplates] = await Promise.all([
        fetchTemplates(),
        checkBackendHealth().catch(() => null),
      ]);
      const resolvedUrl = getApiBaseUrl();
      setBackendUrl(resolvedUrl);
      setBackendUrlInput(resolvedUrl);
      if (liveTemplates.length > 0) {
        setTemplates(liveTemplates);
        setSelectedTemplateId((prev) =>
          liveTemplates.some((t) => t.id === prev) ? prev : liveTemplates[0].id,
        );
      }
      setBackendStatus('connected');
      setOfflineBannerDismissed(false);
    } catch {
      setBackendStatus('offline');
    }
  }, []);

  useEffect(() => {
    void connectBackend();
  }, [connectBackend]);

  const parsedExtraTerms = useMemo(
    () => parseCommaTerms(extraRedactionTerms),
    [extraRedactionTerms],
  );

  const triggerInspect = useCallback(
    async (nextFiles: File[]) => {
      inspectAbortRef.current?.abort();

      if (nextFiles.length === 0) {
        if (inspectResponse && !isSampleMode) {
          void deleteRun(inspectResponse.run_id).catch(() => undefined);
        }
        setInspectResponse(null);
        setSelectedTestId(null);
        setTriageResult(null);
        setErrorMessage(null);
        return;
      }

      const controller = new AbortController();
      inspectAbortRef.current = controller;

      setActiveSampleId(null);
      setIsInspecting(true);
      setErrorMessage(null);
      setTriageResult(null);

      try {
        const result = await inspectArtifacts(
          nextFiles,
          parsedExtraTerms,
          selectedTemplateId,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        setInspectResponse(result);
        setSelectedTestId(result.failed_tests[0]?.test_id ?? null);
        setBackendStatus('connected');
      } catch (err) {
        if (controller.signal.aborted) return;
        setInspectResponse(null);
        setSelectedTestId(null);
        if (err instanceof ApiError) {
          if (err.isNetworkError) {
            setBackendStatus('offline');
            setOfflineBannerDismissed(false);
          }
          setErrorMessage(err.message);
        } else {
          setErrorMessage('Failed to inspect uploaded artifacts.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsInspecting(false);
        }
      }
    },
    [inspectResponse, isSampleMode, parsedExtraTerms, selectedTemplateId],
  );

  const handleFilesSelected = (nextFiles: File[]) => {
    setFiles(nextFiles);
    void triggerInspect(nextFiles);
  };

  const handleRemoveFile = (index: number) => {
    const nextFiles = files.filter((_, idx) => idx !== index);
    setFiles(nextFiles);
    void triggerInspect(nextFiles);
  };

  const handleLoadSample = (scenarioId: SampleScenario['id']) => {
    inspectAbortRef.current?.abort();
    triageAbortRef.current?.abort();

    if (inspectResponse && !isSampleMode) {
      void deleteRun(inspectResponse.run_id).catch(() => undefined);
    }

    const scenario = SAMPLE_SCENARIOS[scenarioId];
    setFiles([]);
    setActiveSampleId(scenarioId);
    setInspectResponse(scenario.inspect);
    setSelectedTestId(scenario.inspect.failed_tests[0]?.test_id ?? null);
    setConsultantNotes(scenario.notes);
    setTestSnippet(scenario.snippet);
    setSendScreenshotsToLlm(false);
    setStrictRedaction(true);
    setErrorMessage(null);
    setTriageResult(scenario.triage);
  };

  const handleClearSession = async () => {
    inspectAbortRef.current?.abort();
    triageAbortRef.current?.abort();

    const runToDelete = !isSampleMode ? inspectResponse?.run_id : null;

    setFiles([]);
    setActiveSampleId(null);
    setInspectResponse(null);
    setSelectedTestId(null);
    setTriageResult(null);
    setConsultantNotes('');
    setTestSnippet('');
    setEnvironmentOverride('');
    setExtraRedactionTerms('');
    setSendScreenshotsToLlm(false);
    setStrictRedaction(true);
    setErrorMessage(null);
    setIsInspecting(false);
    setIsTriaging(false);

    if (runToDelete) {
      try {
        await deleteRun(runToDelete);
      } catch {
        // Temp folders are also cleaned up by backend TTL
      }
    }
  };

  const handleRunTriage = async () => {
    if (!inspectResponse) return;

    if (isSampleMode && activeSampleId) {
      const scenario = SAMPLE_SCENARIOS[activeSampleId];
      const chosenTemplate =
        templates.find((t) => t.id === selectedTemplateId) ?? templates[0];
      setTriageResult({
        ...scenario.triage,
        selected_test_id: selectedTestId,
        evidence: {
          ...scenario.triage.evidence,
          screenshots_sent_to_llm: sendScreenshotsToLlm,
        },
        ticket_draft: scenario.triage.ticket_draft
          ? {
              ...scenario.triage.ticket_draft,
              template_id: chosenTemplate.id,
              template_name: chosenTemplate.name,
              environment:
                environmentOverride.trim() || scenario.triage.ticket_draft.environment,
            }
          : null,
      });
      return;
    }

    triageAbortRef.current?.abort();
    const controller = new AbortController();
    triageAbortRef.current = controller;

    setIsTriaging(true);
    setErrorMessage(null);

    try {
      const response = await runTriage(
        {
          run_id: inspectResponse.run_id,
          selected_test_id: selectedTestId,
          template_id: selectedTemplateId,
          send_screenshots_to_llm: sendScreenshotsToLlm,
          strict_redaction: strictRedaction,
          extra_redaction_terms: parsedExtraTerms,
          consultant_notes: consultantNotes.trim(),
          test_snippet: testSnippet.trim(),
          environment_override: environmentOverride.trim() || null,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;

      setTriageResult(response);
      setBackendStatus('connected');
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError) {
        if (err.isNetworkError) {
          setBackendStatus('offline');
          setOfflineBannerDismissed(false);
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Triage request failed. Check local FastAPI backend logs for details.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsTriaging(false);
      }
    }
  };

  const canRunTriage = Boolean(inspectResponse) && !isInspecting && !isTriaging;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-[1520px] items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#intake"
            className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            QA Triage Assistant
          </a>

          <nav
            aria-label="Workspace sections"
            className="hidden xl:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#intake"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900"
            >
              Artifacts
            </a>
            <a
              href="#privacy-context"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900"
            >
              Privacy
            </a>
            <a
              href="#triage-output"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900"
            >
              Triage Output
            </a>
            <a
              href="#evidence"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900"
            >
              Evidence
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2">
              <label
                htmlFor="header-template-select"
                className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0"
              >
                Template
              </label>
              <select
                id="header-template-select"
                aria-label="Client Template"
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="h-9 max-w-[200px] truncate rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              aria-label="Open Help Guide"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <HelpCircle className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>Guide</span>
            </button>

            {hasSessionData ? (
              <button
                type="button"
                onClick={() => void handleClearSession()}
                className="h-9 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Clear Session
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleLoadSample('playwright_app_bug')}
                className="h-9 rounded-md bg-slate-900 px-3.5 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Load Sample
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1520px] px-4 py-6 sm:px-6">
        {!welcomeDismissed && (
          <WelcomeBanner
            onOpenGuide={() => setIsGuideOpen(true)}
            onDismiss={handleDismissWelcome}
          />
        )}

        {backendStatus === 'offline' && !offlineBannerDismissed && (
          <div
            role="status"
            className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <ServerOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Could not connect to FastAPI at{' '}
                  <code className="font-mono text-[11px]">{backendUrl}</code>
                </p>
                <p className="leading-relaxed text-amber-900">
                  Start Uvicorn locally on{' '}
                  <code className="font-mono text-[11px]">http://127.0.0.1:8000</code> and open
                  this frontend on{' '}
                  <code className="font-mono text-[11px]">http://localhost:5173</code>.
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void connectBackend(backendUrlInput);
              }}
              className="flex flex-wrap items-center gap-2 shrink-0"
            >
              <input
                type="url"
                aria-label="Local FastAPI backend URL"
                value={backendUrlInput}
                onChange={(e) => setBackendUrlInput(e.target.value)}
                placeholder="http://127.0.0.1:8000"
                className="h-8 w-48 rounded-md border border-amber-300 bg-white px-2.5 font-mono text-[11px] text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              <button
                type="submit"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 text-xs font-medium text-amber-950 whitespace-nowrap shrink-0 transition-colors hover:bg-amber-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Connect</span>
              </button>
              <button
                type="button"
                onClick={() => setOfflineBannerDismissed(true)}
                aria-label="Dismiss backend connection notice"
                className="flex h-8 w-8 items-center justify-center rounded-md text-amber-800 hover:bg-amber-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-4 rounded-lg border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error message"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-700 hover:bg-red-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[430px_minmax(0,1fr)]">
          <aside className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="space-y-6">
              <ArtifactDropzone
                files={files}
                uploadedSummary={inspectResponse?.uploaded_files ?? []}
                isInspecting={isInspecting}
                warnings={inspectResponse?.warnings ?? []}
                isSampleMode={isSampleMode}
                onFilesSelected={handleFilesSelected}
                onRemoveFile={handleRemoveFile}
              />

              <TestPicker
                failedTests={inspectResponse?.failed_tests ?? []}
                selectedTestId={selectedTestId}
                onSelectTest={setSelectedTestId}
                hasRunLoaded={Boolean(inspectResponse)}
              />

              <div className="border-t border-slate-200 pt-5">
                <PrivacyAndContextPanel
                  templates={templates}
                  selectedTemplateId={selectedTemplateId}
                  onSelectTemplate={setSelectedTemplateId}
                  strictRedaction={strictRedaction}
                  onToggleStrictRedaction={setStrictRedaction}
                  sendScreenshotsToLlm={sendScreenshotsToLlm}
                  onToggleSendScreenshots={setSendScreenshotsToLlm}
                  extraRedactionTerms={extraRedactionTerms}
                  onChangeExtraRedactionTerms={setExtraRedactionTerms}
                  environmentOverride={environmentOverride}
                  onChangeEnvironmentOverride={setEnvironmentOverride}
                  consultantNotes={consultantNotes}
                  onChangeConsultantNotes={setConsultantNotes}
                  testSnippet={testSnippet}
                  onChangeTestSnippet={setTestSnippet}
                  redactionPreview={inspectResponse?.redaction_preview ?? null}
                  screenshotCount={inspectResponse?.screenshots.length ?? 0}
                />
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  disabled={!canRunTriage}
                  onClick={() => void handleRunTriage()}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {isTriaging ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Running Triage via Local Backend...</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      <span>
                        {isSampleMode ? 'Update Sample Preview' : 'Analyze & Draft'}
                      </span>
                    </>
                  )}
                </button>
                <p className="text-center text-[11px] text-slate-500">
                  {!inspectResponse
                    ? backendStatus === 'connected'
                      ? `Connected to ${backendUrl}. Upload at least one artifact above.`
                      : 'Upload at least one artifact above to enable triage.'
                    : isSampleMode
                      ? 'Showing offline sample fixture. Drop real files above to analyze locally.'
                      : `Sends redacted evidence via ${backendUrl}`}
                </p>
              </div>
            </div>
          </aside>

          <div className="min-w-0 lg:min-h-[700px]">
            <ResultsSplitView
              result={triageResult}
              isTriaging={isTriaging}
              isSampleMode={isSampleMode}
              hasInspectData={Boolean(inspectResponse)}
              onLoadSample={handleLoadSample}
            />
          </div>
        </div>
      </main>

      <HelpGuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
    </div>
  );
}