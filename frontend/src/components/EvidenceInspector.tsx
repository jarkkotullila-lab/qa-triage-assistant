import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  ImageOff,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ExtractedScreenshot,
  ParsedEvidenceBundle,
  RedactionSummary,
} from '../types/triage';
import { resolveArtifactUrl } from '../api/client';
import { formatDuration, formatFramework } from '../utils/formatters';

interface EvidenceInspectorProps {
  evidence: ParsedEvidenceBundle;
  redactionReport: RedactionSummary;
}

type EvidenceTab = 'trace' | 'network' | 'redaction' | 'screenshots';

function ScreenshotCard({
  screenshot,
  onOpen,
}: {
  screenshot: ExtractedScreenshot;
  onOpen: (shot: ExtractedScreenshot) => void;
}) {
  const [failed, setFailed] = useState(false);
  const src = resolveArtifactUrl(screenshot.url);

  return (
    <button
      type="button"
      onClick={() => onOpen(screenshot)}
      className="group flex flex-col overflow-hidden rounded-md border border-slate-200 bg-white text-left transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-slate-100">
        {!failed && src ? (
          <img
            src={src}
            alt={screenshot.caption || screenshot.filename}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-4 text-slate-400">
            <ImageOff className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-medium text-slate-500">Preview unavailable</span>
          </div>
        )}
      </div>
      <div className="px-3 py-2.5">
        <p className="truncate font-mono text-xs font-medium text-slate-900">
          {screenshot.filename}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
          {screenshot.timestamp ? `Captured at ${screenshot.timestamp}` : 'Attached failure image'}
        </p>
      </div>
    </button>
  );
}

export function EvidenceInspector({
  evidence,
  redactionReport,
}: EvidenceInspectorProps) {
  const [activeTab, setActiveTab] = useState<EvidenceTab>('trace');
  const [lightboxShot, setLightboxShot] = useState<ExtractedScreenshot | null>(null);

  const networkCount = evidence.network_failures.length + evidence.console_errors.length;
  const screenshotCount = evidence.attached_screenshots.length;

  return (
    <div id="evidence" className="flex h-full flex-col bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
        <h3 className="text-sm font-semibold text-slate-900">Redacted Evidence</h3>
        <div
          role="tablist"
          aria-label="Evidence sections"
          className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'trace'}
            onClick={() => setActiveTab('trace')}
            className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'trace'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Trace &amp; Steps
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'network'}
            onClick={() => setActiveTab('network')}
            className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums transition-colors ${
              activeTab === 'network'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Network &amp; Logs ({networkCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'redaction'}
            onClick={() => setActiveTab('redaction')}
            className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums transition-colors ${
              activeTab === 'redaction'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Redaction ({redactionReport.total_redactions})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'screenshots'}
            onClick={() => setActiveTab('screenshots')}
            className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums transition-colors ${
              activeTab === 'screenshots'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Screenshots ({screenshotCount})
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5">
        {activeTab === 'trace' && (
          <div className="space-y-5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span>{formatFramework(evidence.framework)}</span>
                {evidence.failed_step && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="font-mono text-slate-700">{evidence.failed_step}</span>
                  </>
                )}
              </div>
              <p className="text-sm font-medium text-slate-900">{evidence.test_name}</p>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold text-red-700">Error Message</h4>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-md border border-red-200 bg-red-50/50 p-3 font-mono text-xs leading-relaxed text-red-900">
                {evidence.error_message}
              </pre>
            </div>

            {evidence.timeline_steps.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-900">Execution Timeline</h4>
                <div className="overflow-x-auto rounded-md border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2 pl-3 pr-2 font-medium">#</th>
                        <th className="px-2 py-2 font-medium">Time</th>
                        <th className="px-2 py-2 font-medium">Action / Keyword</th>
                        <th className="py-2 pl-2 pr-3 text-right font-medium">Duration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {evidence.timeline_steps.map((step) => (
                        <tr
                          key={step.index}
                          className={step.status === 'fail' ? 'bg-red-50/50' : 'hover:bg-slate-50'}
                        >
                          <td className="py-2.5 pl-3 pr-2 font-mono text-slate-500 tabular-nums">
                            {step.index}
                          </td>
                          <td className="px-2 py-2.5 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                            {step.timestamp || '\u2014'}
                          </td>
                          <td className="px-2 py-2.5">
                            <div className="flex items-start gap-1.5">
                              {step.status === 'fail' ? (
                                <AlertCircle
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600"
                                  aria-hidden="true"
                                />
                              ) : (
                                <CheckCircle2
                                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                    step.status === 'warn' ? 'text-amber-600' : 'text-emerald-600'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="break-all font-mono text-slate-900">{step.action}</p>
                                {step.detail && (
                                  <p className="mt-0.5 text-[11px] text-slate-600">{step.detail}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 pl-2 pr-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDuration(step.duration_ms)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {evidence.stack_or_keyword_trace && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-slate-900">
                  Redacted Stack / Keyword Trace
                </h4>
                <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-800">
                  {evidence.stack_or_keyword_trace}
                </pre>
              </div>
            )}
          </div>
        )}

        {activeTab === 'network' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-900">Failed HTTP Requests</h4>
              {evidence.network_failures.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No HTTP 4xx/5xx or aborted network requests captured for this test.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-2 pl-3 pr-2 font-medium">Method</th>
                          <th className="px-2 py-2 font-medium">Status</th>
                          <th className="px-2 py-2 font-medium">Redacted URL</th>
                          <th className="py-2 pl-2 pr-3 text-right font-medium">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {evidence.network_failures.map((req, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 pl-3 pr-2 font-mono font-semibold text-slate-800">
                              {req.method}
                            </td>
                            <td className="px-2 py-2.5 font-mono font-semibold text-red-700 tabular-nums">
                              {req.status}
                            </td>
                            <td className="px-2 py-2.5 break-all font-mono text-slate-800">
                              {req.url}
                            </td>
                            <td className="py-2.5 pl-2 pr-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                              {formatDuration(req.duration_ms)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {evidence.network_failures.map(
                    (req, idx) =>
                      req.response_excerpt && (
                        <div key={`resp-${idx}`} className="space-y-1">
                          <span className="font-mono text-[11px] text-slate-500">
                            Response body excerpt &middot; {req.method} {req.status}
                          </span>
                          <pre className="overflow-x-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                            {req.response_excerpt}
                          </pre>
                        </div>
                      ),
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-5">
              <h4 className="text-xs font-semibold text-slate-900">Console Errors &amp; Warnings</h4>
              {evidence.console_errors.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No browser console errors recorded in this artifact bundle.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
                  {evidence.console_errors.map((entry, idx) => (
                    <li key={idx} className="px-3 py-2.5 text-xs">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                        <span
                          className={
                            entry.level === 'error'
                              ? 'font-semibold text-red-700'
                              : 'font-semibold text-amber-800'
                          }
                        >
                          {entry.level === 'error' ? 'Console Error' : 'Console Warning'}
                        </span>
                        {entry.timestamp && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span className="font-mono">{entry.timestamp}</span>
                          </>
                        )}
                      </div>
                      <p className="mt-1 break-words font-mono text-slate-800">{entry.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {activeTab === 'redaction' && (
          <div className="space-y-5">
            <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 text-xs text-emerald-950">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {redactionReport.total_redactions} sensitive{' '}
                  {redactionReport.total_redactions === 1 ? 'item' : 'items'} scrubbed locally
                </p>
                <p className="leading-relaxed text-emerald-900">
                  Identity-preserving placeholders ensure repeated emails, hosts, or tokens stay
                  correlatable across trace steps and logs without exposing raw values to Gemini.
                </p>
              </div>
            </div>

            {redactionReport.sample_replacements.length === 0 ? (
              <p className="text-xs text-slate-500">
                No PII patterns, secrets, or custom client terms were detected in the extracted
                payload.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 pl-3 pr-2 font-medium">Placeholder Token</th>
                      <th className="px-2 py-2 font-medium">Category</th>
                      <th className="py-2 pl-2 pr-3 text-right font-medium">Occurrences</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {redactionReport.sample_replacements.map((item) => (
                      <tr key={item.token}>
                        <td className="py-2.5 pl-3 pr-2 font-mono font-medium text-slate-900">
                          {item.token}
                        </td>
                        <td className="px-2 py-2.5 text-slate-600">
                          {item.category.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2.5 pl-2 pr-3 text-right font-mono text-slate-700 tabular-nums">
                          {item.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'screenshots' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              {evidence.screenshots_sent_to_llm ? (
                <>
                  <Eye className="h-4 w-4 text-amber-700" aria-hidden="true" />
                  <span>Screenshots were included in the LLM triage request (opted in).</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>Screenshots stayed local only and were not sent to Gemini.</span>
                </>
              )}
            </div>

            {evidence.attached_screenshots.length === 0 ? (
              <p className="text-xs text-slate-500">
                No screenshots were extracted or attached for this run.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {evidence.attached_screenshots.map((shot) => (
                  <ScreenshotCard
                    key={shot.id}
                    screenshot={shot}
                    onOpen={(selected) => setLightboxShot(selected)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {lightboxShot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Screenshot preview: ${lightboxShot.filename}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 sm:p-8"
          onClick={() => setLightboxShot(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold text-slate-900">
                  {lightboxShot.filename}
                </p>
                {lightboxShot.caption && (
                  <p className="truncate text-xs text-slate-500">{lightboxShot.caption}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxShot(null)}
                aria-label="Close screenshot preview"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-auto bg-slate-100 p-4">
              <img
                src={resolveArtifactUrl(lightboxShot.url)}
                alt={lightboxShot.caption || lightboxShot.filename}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[72vh] w-auto rounded border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}