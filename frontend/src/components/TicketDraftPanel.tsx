import { useEffect, useState } from 'react';
import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import type { TicketDraft } from '../types/triage';
import {
  copyToClipboard,
  downloadTextFile,
  slugifyFilename,
} from '../api/exporters';

interface TicketDraftPanelProps {
  draft: TicketDraft;
}

export function TicketDraftPanel({ draft }: TicketDraftPanelProps) {
  const [viewMode, setViewMode] = useState<'structured' | 'markdown'>('structured');
  const [editableMarkdown, setEditableMarkdown] = useState(draft.rendered_markdown);
  const [copiedKey, setCopiedKey] = useState<'markdown' | 'title' | null>(null);

  useEffect(() => {
    setEditableMarkdown(draft.rendered_markdown);
  }, [draft]);

  const isModified = editableMarkdown !== draft.rendered_markdown;

  const handleCopy = async (text: string, key: 'markdown' | 'title') => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    }
  };

  const handleDownload = () => {
    const filename = `${slugifyFilename(draft.title, 'bug-ticket')}.md`;
    downloadTextFile(filename, editableMarkdown);
  };

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-slate-900">Bug Ticket Draft</h3>
          <div
            role="tablist"
            aria-label="Ticket draft view mode"
            className="inline-flex items-center rounded-md bg-slate-100 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'structured'}
              onClick={() => setViewMode('structured')}
              className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'structured'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Structured
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'markdown'}
              onClick={() => setViewMode('markdown')}
              className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'markdown'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Editable Markdown
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isModified && (
            <button
              type="button"
              onClick={() => setEditableMarkdown(draft.rendered_markdown)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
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
            onClick={() => handleCopy(editableMarkdown, 'markdown')}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            {copiedKey === 'markdown' ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Markdown</span>
              </>
            )}
          </button>
        </div>
      </div>

      {viewMode === 'structured' ? (
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <div className="space-y-2 border-b border-slate-200 pb-4">
            <div className="flex items-start justify-between gap-3">
              <h4 className="text-base font-semibold leading-snug text-slate-900">
                {draft.title}
              </h4>
              <button
                type="button"
                onClick={() => handleCopy(draft.title, 'title')}
                aria-label="Copy ticket title"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                {copiedKey === 'title' ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>Title</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>Template: {draft.template_name}</span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-medium text-slate-800">Severity: {draft.severity}</span>
              <span aria-hidden="true">&middot;</span>
              <span>{draft.environment}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <h5 className="text-xs font-semibold text-slate-900">Summary</h5>
            <p className="text-sm leading-relaxed text-slate-700">{draft.summary}</p>
          </div>

          <div className="space-y-2">
            <h5 className="text-xs font-semibold text-slate-900">Steps to Reproduce</h5>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
              {draft.steps_to_reproduce.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-b border-slate-200 py-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <h5 className="text-xs font-semibold text-emerald-800">Expected Behavior</h5>
              <p className="text-sm leading-relaxed text-slate-700">{draft.expected_result}</p>
            </div>
            <div className="space-y-1.5">
              <h5 className="text-xs font-semibold text-red-700">Actual Behavior</h5>
              <p className="text-sm leading-relaxed text-slate-700">{draft.actual_result}</p>
            </div>
          </div>

          {draft.evidence_notes.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-slate-900">Evidence &amp; Attachments</h5>
              <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
                {draft.evidence_notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {isModified && (
            <p className="text-xs text-amber-800">
              You have manual edits in the Markdown tab. Copying or downloading uses your edited
              Markdown version.
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col p-5">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500 tabular-nums">
            <span>Edit copy-pasteable template output before copying to your issue tracker.</span>
            <span>
              {editableMarkdown.split('\n').length} lines &middot; {editableMarkdown.length} chars
            </span>
          </div>
          <textarea
            aria-label="Editable bug ticket markdown"
            value={editableMarkdown}
            onChange={(e) => setEditableMarkdown(e.target.value)}
            className="min-h-[420px] flex-1 resize-y rounded-md border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>
      )}
    </div>
  );
}