import { BookOpen, X } from 'lucide-react';

interface WelcomeBannerProps {
  onOpenGuide: () => void;
  onDismiss: () => void;
}

export function WelcomeBanner({ onOpenGuide, onDismiss }: WelcomeBannerProps) {
  return (
    <div
      role="region"
      aria-label="Welcome to QA Triage Assistant"
      className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-800"
    >
      <p className="min-w-0 flex-1 leading-relaxed">
        <span className="font-semibold text-slate-900">Welcome to QA Triage Assistant</span> &mdash; Drop
        a Playwright <code className="font-mono text-[11px] text-slate-900">trace.zip</code> or
        Robot Framework <code className="font-mono text-[11px] text-slate-900">output.xml</code>{' '}
        bundle to triage failures and draft developer-ready bug tickets locally.
      </p>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenGuide}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-300 bg-white px-3 text-xs font-medium text-blue-800 whitespace-nowrap shrink-0 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Open Guide</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-blue-100/70 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          Got it
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss welcome banner"
          className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-blue-100/70 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}