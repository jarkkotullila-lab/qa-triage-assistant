import { useState } from 'react';
import { Check, Copy, Download, Wrench } from 'lucide-react';
import type { TriageResponse } from '../types/triage';
import {
  copyToClipboard,
  downloadTextFile,
  formatDiagnosisAsMarkdown,
  slugifyFilename,
} from '../api/exporters';

interface DiagnosisPanelProps {
  result: TriageResponse;
}

export function DiagnosisPanel({ result }: DiagnosisPanelProps) {
  const [copiedKey, setCopiedKey] = useState<'summary' | 'patch' | null>(null);
  const fix = result.fix_suggestion;

  const handleCopy = async (text: string, key: 'summary' | 'patch') => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    }
  };

  const handleDownload = () => {
    const markdown = formatDiagnosisAsMarkdown(result);
    const filename = `${slugifyFilename(result.headline, 'triage-diagnosis')}.md`;
    downloadTextFile(filename, markdown);
  };

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <div className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-slate-600" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">Diagnosis &amp; Fix Suggestion</h3>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download .md</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopy(formatDiagnosisAsMarkdown(result), 'summary')}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            {copiedKey === 'summary' ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Diagnosis</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold text-slate-900">Root Cause Hypothesis</h4>
          <p className="text-sm leading-relaxed text-slate-700">{result.root_cause_hypothesis}</p>
        </div>

        {fix && (
          <div className="space-y-4 border-t border-slate-200 pt-5">
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold text-slate-900">Recommended Fix</h4>
              <p className="text-sm leading-relaxed text-slate-700">{fix.summary}</p>
            </div>

            {fix.probable_location && (
              <div className="space-y-1">
                <span className="text-xs font-medium text-slate-500">Probable Location</span>
                <p className="font-mono text-xs text-slate-900">{fix.probable_location}</p>
              </div>
            )}

            {fix.code_patch && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Suggested Patch{fix.code_language ? ` \u00b7 ${fix.code_language}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(fix.code_patch ?? '', 'patch')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50"
                  >
                    {copiedKey === 'patch' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy Patch</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-900">
                  <code>{fix.code_patch}</code>
                </pre>
              </div>
            )}

            {fix.verification_steps.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-900">Verification Checklist</h4>
                <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
                  {fix.verification_steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {result.suggested_next_steps.length > 0 && (
          <div className="space-y-2 border-t border-slate-200 pt-5">
            <h4 className="text-xs font-semibold text-slate-900">Next Steps</h4>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
              {result.suggested_next_steps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}