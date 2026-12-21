import { useState } from 'react';
import { ChevronDown, ChevronRight, Eye, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ClientTemplate, RedactionSummary } from '../types/triage';

interface PrivacyAndContextPanelProps {
  templates: ClientTemplate[];
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  strictRedaction: boolean;
  onToggleStrictRedaction: (value: boolean) => void;
  sendScreenshotsToLlm: boolean;
  onToggleSendScreenshots: (value: boolean) => void;
  extraRedactionTerms: string;
  onChangeExtraRedactionTerms: (value: string) => void;
  environmentOverride: string;
  onChangeEnvironmentOverride: (value: string) => void;
  consultantNotes: string;
  onChangeConsultantNotes: (value: string) => void;
  testSnippet: string;
  onChangeTestSnippet: (value: string) => void;
  redactionPreview: RedactionSummary | null;
  screenshotCount: number;
}

export function PrivacyAndContextPanel({
  templates,
  selectedTemplateId,
  onSelectTemplate,
  strictRedaction,
  onToggleStrictRedaction,
  sendScreenshotsToLlm,
  onToggleSendScreenshots,
  extraRedactionTerms,
  onChangeExtraRedactionTerms,
  environmentOverride,
  onChangeEnvironmentOverride,
  consultantNotes,
  onChangeConsultantNotes,
  testSnippet,
  onChangeTestSnippet,
  redactionPreview,
  screenshotCount,
}: PrivacyAndContextPanelProps) {
  const [showSnippetField, setShowSnippetField] = useState(Boolean(testSnippet));
  const activeTemplate = templates.find((t) => t.id === selectedTemplateId) ?? templates[0];

  const categoryEntries = redactionPreview
    ? Object.entries(redactionPreview.categories).filter(([, count]) => count > 0)
    : [];

  return (
    <section id="privacy-context" aria-labelledby="privacy-heading" className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="client-template-select"
            className="text-sm font-semibold text-slate-900"
          >
            Client Ticket Template
          </label>
          {activeTemplate && (
            <span className="text-xs text-slate-500">
              {activeTemplate.format === 'jira_wiki'
                ? 'Jira markup'
                : activeTemplate.format === 'plain_text'
                  ? 'Plain text'
                  : 'Markdown'}
            </span>
          )}
        </div>

        <select
          id="client-template-select"
          value={selectedTemplateId}
          onChange={(e) => onSelectTemplate(e.target.value)}
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
        >
          {templates.map((tpl) => (
            <option key={tpl.id} value={tpl.id}>
              {tpl.name}
            </option>
          ))}
        </select>

        {activeTemplate && (
          <p className="text-xs leading-relaxed text-slate-500">
            {activeTemplate.description}
            {activeTemplate.custom_redaction_terms.length > 0 && (
              <>
                {' '}
                Scrubs template terms:{' '}
                <span className="font-mono text-[11px] text-slate-700">
                  {activeTemplate.custom_redaction_terms.join(', ')}
                </span>
                .
              </>
            )}
          </p>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="privacy-heading" className="text-sm font-semibold text-slate-900">
            Privacy &amp; Local Redaction
          </h2>
          {redactionPreview && (
            <span className="font-mono text-xs text-slate-600 tabular-nums">
              {redactionPreview.total_redactions} scrubbed
            </span>
          )}
        </div>

        <div className="flex items-start justify-between gap-3 py-1">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-900">
                Scrub PII &amp; secrets locally
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Replaces emails, tokens, keys, and custom client terms with deterministic placeholders
              before calling Gemini.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={strictRedaction}
            aria-label="Scrub PII and secrets locally"
            onClick={() => onToggleStrictRedaction(!strictRedaction)}
            className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ${
              strictRedaction
                ? 'border-blue-700 bg-blue-700'
                : 'border-slate-300 bg-slate-200'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                strictRedaction ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {redactionPreview && categoryEntries.length > 0 && (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-medium text-slate-800">Local scrubber preview:</span>{' '}
            <span className="tabular-nums">
              {categoryEntries
                .map(([category, count]) => `${category.replace(/_/g, ' ')} (${count})`)
                .join(' \u00b7 ')}
            </span>
          </div>
        )}

        <div className="flex items-start justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Eye className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-900">
                Send screenshots to AI
              </span>
              {screenshotCount > 0 && (
                <span className="text-xs text-slate-500 tabular-nums">
                  &middot; {screenshotCount} available
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Off by default. Screenshots remain local-only unless you explicitly opt in for visual
              bug verification.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={sendScreenshotsToLlm}
            aria-label="Send screenshots to AI"
            onClick={() => onToggleSendScreenshots(!sendScreenshotsToLlm)}
            className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ${
              sendScreenshotsToLlm
                ? 'border-amber-600 bg-amber-600'
                : 'border-slate-300 bg-slate-200'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                sendScreenshotsToLlm ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {sendScreenshotsToLlm && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <p className="leading-relaxed">
              Screenshots are not pixel-redacted automatically. Confirm images contain no live
              customer PII before running triage.
            </p>
          </div>
        )}

        <div className="pt-1">
          <label
            htmlFor="extra-redaction-terms"
            className="block text-xs font-medium text-slate-700"
          >
            Additional terms to scrub locally (comma-separated)
          </label>
          <input
            id="extra-redaction-terms"
            type="text"
            value={extraRedactionTerms}
            onChange={(e) => onChangeExtraRedactionTerms(e.target.value)}
            placeholder="e.g. client-prod.example, Acme Corp, INV-9042"
            className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-5">
        <h2 className="text-sm font-semibold text-slate-900">Consultant Context</h2>

        <div>
          <label htmlFor="env-override" className="block text-xs font-medium text-slate-700">
            Environment / Build (optional)
          </label>
          <input
            id="env-override"
            type="text"
            value={environmentOverride}
            onChange={(e) => onChangeEnvironmentOverride(e.target.value)}
            placeholder="e.g. Staging build 2026.12.20-rc2 | Chromium 131"
            className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div>
          <label htmlFor="consultant-notes" className="block text-xs font-medium text-slate-700">
            Notes &amp; Observations (optional)
          </label>
          <textarea
            id="consultant-notes"
            rows={3}
            value={consultantNotes}
            onChange={(e) => onChangeConsultantNotes(e.target.value)}
            placeholder="Repro consistency, recent deploys, test data setup, or hunch..."
            className="mt-1.5 w-full resize-y rounded-md border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowSnippetField((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            {showSnippetField ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {showSnippetField ? 'Hide test code snippet' : 'Add Playwright or Robot test snippet'}
            </span>
          </button>

          {showSnippetField && (
            <textarea
              id="test-snippet"
              rows={4}
              value={testSnippet}
              onChange={(e) => onChangeTestSnippet(e.target.value)}
              placeholder="Paste the failing Playwright test block or Robot Framework keyword..."
              className="mt-2 w-full resize-y rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs leading-relaxed text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          )}
        </div>
      </div>
    </section>
  );
}