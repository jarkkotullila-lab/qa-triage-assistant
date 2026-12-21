import { useEffect, useRef } from 'react';
import { BookOpen, X } from 'lucide-react';

interface HelpGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HelpGuideModal({ isOpen, onClose }: HelpGuideModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    closeButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <h2
              id="help-guide-title"
              className="font-display text-base font-bold tracking-tight text-slate-900"
            >
              QA Triage Assistant Guide
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-slate-700">
          <section className="space-y-1.5">
            <h3 className="text-xs font-semibold text-slate-900">Purpose</h3>
            <p>
              Turn raw Playwright or Robot Framework failure artifacts into a fast first-pass
              triage and a reproducible, copy-pasteable bug ticket draft&mdash;without needing access
              to client source code.
            </p>
          </section>

          <section className="space-y-2 border-t border-slate-200 pt-5">
            <h3 className="text-xs font-semibold text-slate-900">Key Features</h3>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Local parsing &amp; redaction (scrubs tokens, emails, and client secrets before AI
                analysis)
              </li>
              <li>
                Smart classification (App Bug, Test Script Issue, Environment Flake, or Needs Visual
                Check)
              </li>
              <li>
                Client-formatted ticket drafts (Markdown or Jira Wiki) with extracted failure
                screenshots
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-slate-200 pt-5">
            <h3 className="text-xs font-semibold text-slate-900">Where to Start</h3>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Choose a Client Template from the top dropdown.</li>
              <li>
                Check or uncheck <span className="font-medium text-slate-900">&quot;Send screenshots to AI&quot;</span>{' '}
                based on client NDA rules.
              </li>
              <li>
                Drag &amp; drop a <code className="text-xs text-slate-900">.zip</code>,{' '}
                <code className="text-xs text-slate-900">output.xml</code>, or screenshot (plus
                optional notes) and click{' '}
                <span className="font-medium text-slate-900">&quot;Analyze &amp; Draft&quot;</span>.
              </li>
            </ol>
          </section>

          <section className="space-y-2 border-t border-slate-200 pt-5">
            <h3 className="text-xs font-semibold text-slate-900">Rules to Follow</h3>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Keep <span className="font-medium text-slate-900">&quot;Send screenshots to AI&quot;</span>{' '}
                OFF if screenshots contain customer PII or sensitive UI data.
              </li>
              <li>
                Always review the generated draft and verify any{' '}
                <code className="text-xs text-slate-900">[Verify step]</code> placeholders before
                submitting to Jira, Linear, GitHub, or Azure DevOps.
              </li>
            </ul>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            Start Triaging
          </button>
        </div>
      </div>
    </div>
  );
}