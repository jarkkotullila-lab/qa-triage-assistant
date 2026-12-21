import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bug,
  Columns2,
  Eye,
  FileText,
  HelpCircle,
  PanelLeft,
  PanelRight,
  Wrench,
} from 'lucide-react';
import type { TriageClassification, TriageResponse } from '../types/triage';
import {
  formatConfidence,
  formatDuration,
  getClassificationMeta,
} from '../utils/formatters';
import { TicketDraftPanel } from './TicketDraftPanel';
import { DiagnosisPanel } from './DiagnosisPanel';
import { EvidenceInspector } from './EvidenceInspector';
import { SAMPLE_SCENARIOS, type SampleScenario } from '../data/sampleFixtures';

interface ResultsSplitViewProps {
  result: TriageResponse | null;
  isTriaging: boolean;
  isSampleMode: boolean;
  hasInspectData: boolean;
  onLoadSample: (scenarioId: SampleScenario['id']) => void;
}

type PaneLayout = 'split' | 'deliverable' | 'evidence';

function ClassificationIcon({ classification }: { classification: TriageClassification }) {
  switch (classification) {
    case 'APP_BUG':
      return <Bug className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />;
    case 'TEST_SCRIPT_ISSUE':
      return <Wrench className="h-4 w-4 shrink-0 text-teal-800" aria-hidden="true" />;
    case 'ENV_OR_FLAKE':
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />;
    case 'NEEDS_VISUAL_CHECK':
      return <Eye className="h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />;
    case 'INSUFFICIENT_EVIDENCE':
      return <HelpCircle className="h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />;
    default:
      return <AlertOctagon className="h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />;
  }
}

export function ResultsSplitView({
  result,
  isTriaging,
  isSampleMode,
  hasInspectData,
  onLoadSample,
}: ResultsSplitViewProps) {
  const [layout, setLayout] = useState<PaneLayout>('split');

  if (isTriaging) {
    return (
      <section
        id="triage-output"
        aria-label="Running QA triage analysis"
        className="flex h-full flex-col rounded-lg border border-slate-200 bg-white"
      >
        <div className="space-y-3 border-b border-slate-200 p-6">
          <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
          <div className="h-6 w-3/4 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
        </div>
        <div className="grid flex-1 grid-cols-1 divide-y divide-slate-200 xl:grid-cols-2 xl:divide-x xl:divide-y-0">
          <div className="space-y-4 p-6">
            <div className="h-5 w-44 animate-pulse rounded bg-slate-200" />
            <div className="space-y-2">
              <div className="h-3.5 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-3.5 w-5/6 animate-pulse rounded bg-slate-100" />
              <div className="h-3.5 w-4/6 animate-pulse rounded bg-slate-100" />
            </div>
            <div className="h-32 w-full animate-pulse rounded bg-slate-100" />
          </div>
          <div className="space-y-4 p-6">
            <div className="h-5 w-36 animate-pulse rounded bg-slate-200" />
            <div className="h-20 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-40 w-full animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section
        id="triage-output"
        aria-labelledby="empty-workspace-heading"
        className="flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 sm:p-8"
      >
        <div className="max-w-2xl space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500">
              Local-first Playwright &amp; Robot Framework Triage
            </p>
            <h1
              id="empty-workspace-heading"
              className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]"
            >
              {hasInspectData
                ? 'Artifacts inspected. Ready to run triage.'
                : 'Turn raw test failure artifacts into clean bug tickets or fix diagnoses.'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              {hasInspectData
                ? 'Verify the selected failed test, client ticket template, and privacy toggles in the left workspace, then click Analyze & Draft to generate your copy-pasteable deliverable.'
                : 'Drop Playwright trace.zip archives, Robot Framework output.xml reports, screenshots, or logs on the left. All parsing and PII scrubbing execute locally in Python before any redacted summary is sent to Gemini.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-6 sm:grid-cols-3">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-900">01. Parse Locally</p>
              <p className="text-xs leading-relaxed text-slate-600">
                Extracts failed Playwright traces, network 4xx/5xx responses, console logs, and Robot
                keyword hierarchies inside short-lived temp folders.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-900">02. Scrub PII &amp; Secrets</p>
              <p className="text-xs leading-relaxed text-slate-600">
                Applies identity-preserving redaction plus client template terms. Screenshots stay
                local unless you explicitly opt in.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-900">03. Draft or Diagnose</p>
              <p className="text-xs leading-relaxed text-slate-600">
                Outputs a template-matched ticket for Application Bugs or a concise root-cause patch
                for Script Issues, Flakes, and Visual Checks.
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6">
            <p className="text-xs font-semibold text-slate-900">
              Preview workspace with sample triage outputs
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Inspect both split-view layouts immediately, even before starting the local FastAPI
              server.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              {Object.values(SAMPLE_SCENARIOS).map((scenario) => (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => onLoadSample(scenario.id)}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <FileText className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span>Preview: {scenario.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500">
          Supported inputs: Playwright <code className="text-slate-700">trace.zip</code> &middot; Robot
          Framework <code className="text-slate-700">output.xml</code> or{' '}
          <code className="text-slate-700">.zip</code> &middot; Screenshots (
          <code className="text-slate-700">.png/.jpg/.webp</code>) &middot; Logs (
          <code className="text-slate-700">.log/.txt</code>)
        </div>
      </section>
    );
  }

  const meta = getClassificationMeta(result.classification);
  const showTicketDraft = result.classification === 'APP_BUG' && Boolean(result.ticket_draft);

  return (
    <section
      id="triage-output"
      aria-labelledby="triage-verdict-heading"
      className="flex h-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white"
    >
      <div className={`border-b border-slate-200 px-5 py-4 ${meta.surfaceClass}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${meta.textClass}`}>
                <ClassificationIcon classification={result.classification} />
                <span>{meta.label}</span>
              </span>
              <span className="text-slate-400" aria-hidden="true">
                &middot;
              </span>
              <span className="font-mono text-[11px] text-slate-600">{result.classification}</span>
              <span className="text-slate-400" aria-hidden="true">
                &middot;
              </span>
              <span className="text-slate-700">{formatConfidence(result.confidence)}</span>
              <span className="text-slate-400" aria-hidden="true">
                &middot;
              </span>
              <span className="text-slate-600 tabular-nums">
                {result.redaction_report.total_redactions} redacted
              </span>
              {result.llm_metadata.elapsed_ms ? (
                <>
                  <span className="text-slate-400" aria-hidden="true">
                    &middot;
                  </span>
                  <span className="text-slate-600 tabular-nums">
                    {formatDuration(result.llm_metadata.elapsed_ms)}
                  </span>
                </>
              ) : null}
              {isSampleMode && (
                <>
                  <span className="text-slate-400" aria-hidden="true">
                    &middot;
                  </span>
                  <span className="font-medium text-blue-800">Sample fixture preview</span>
                </>
              )}
            </div>

            <h2
              id="triage-verdict-heading"
              className="text-lg font-semibold leading-snug text-slate-900"
            >
              {result.headline}
            </h2>
            <p className="max-w-4xl text-sm leading-relaxed text-slate-700">{result.reasoning}</p>
          </div>

          <div
            role="group"
            aria-label="Results view layout"
            className="inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-white p-0.5"
          >
            <button
              type="button"
              onClick={() => setLayout('split')}
              aria-pressed={layout === 'split'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                layout === 'split'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => setLayout('deliverable')}
              aria-pressed={layout === 'deliverable'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                layout === 'deliverable'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showTicketDraft ? 'Ticket' : 'Diagnosis'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLayout('evidence')}
              aria-pressed={layout === 'evidence'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                layout === 'evidence'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Evidence</span>
            </button>
          </div>
        </div>
      </div>

      <div
        className={`grid min-h-[560px] flex-1 divide-y divide-slate-200 ${
          layout === 'split' ? 'grid-cols-1 xl:grid-cols-2 xl:divide-x xl:divide-y-0' : 'grid-cols-1'
        }`}
      >
        {layout !== 'evidence' && (
          <div className="min-w-0">
            {showTicketDraft && result.ticket_draft ? (
              <TicketDraftPanel draft={result.ticket_draft} />
            ) : (
              <DiagnosisPanel result={result} />
            )}
          </div>
        )}

        {layout !== 'deliverable' && (
          <div className="min-w-0">
            <EvidenceInspector
              evidence={result.evidence}
              redactionReport={result.redaction_report}
            />
          </div>
        )}
      </div>
    </section>
  );
}