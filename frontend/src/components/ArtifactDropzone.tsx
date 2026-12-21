import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  FileArchive,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ArtifactKind, UploadedArtifactSummary } from '../types/triage';
import { formatArtifactKind, formatBytes } from '../utils/formatters';

interface ArtifactDropzoneProps {
  files: File[];
  uploadedSummary: UploadedArtifactSummary[];
  isInspecting: boolean;
  warnings: string[];
  isSampleMode: boolean;
  onFilesSelected: (nextFiles: File[]) => void;
  onRemoveFile: (index: number) => void;
}

const ACCEPTED_EXTENSIONS = '.zip,.xml,.png,.jpg,.jpeg,.webp,.log,.txt';

function inferKindFromFilename(name: string): ArtifactKind {
  const lower = name.toLowerCase();
  if (lower.endsWith('trace.zip') || (lower.includes('trace') && lower.endsWith('.zip'))) {
    return 'playwright_trace';
  }
  if (lower.endsWith('.xml')) return 'robot_xml';
  if (lower.endsWith('.zip')) return 'zip_bundle';
  if (/\.(png|jpe?g|webp|gif)$/.test(lower)) return 'screenshot';
  if (/\.(log|txt|out)$/.test(lower)) return 'log';
  return 'other';
}

function ArtifactIcon({ kind }: { kind: ArtifactKind }) {
  switch (kind) {
    case 'playwright_trace':
    case 'zip_bundle':
      return <FileArchive className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />;
    case 'robot_xml':
      return <FileCode2 className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />;
    case 'screenshot':
      return <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />;
    default:
      return <FileText className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />;
  }
}

export function ArtifactDropzone({
  files,
  uploadedSummary,
  isInspecting,
  warnings,
  isSampleMode,
  onFilesSelected,
  onRemoveFile,
}: ArtifactDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleIncoming = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const incomingArray = Array.from(incoming);
    const merged = [...files];
    for (const file of incomingArray) {
      const existingIdx = merged.findIndex(
        (f) => f.name === file.name && f.size === file.size,
      );
      if (existingIdx >= 0) {
        merged[existingIdx] = file;
      } else {
        merged.push(file);
      }
    }
    onFilesSelected(merged);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleIncoming(event.dataTransfer.files);
  };

  const displayList: Array<{
    key: string;
    filename: string;
    sizeBytes: number;
    kind: ArtifactKind;
    status: string;
    warning?: string | null;
    removableIndex: number | null;
  }> =
    files.length > 0
      ? files.map((file, idx) => {
          const matched = uploadedSummary.find((item) => item.filename === file.name);
          return {
            key: `${file.name}-${file.size}-${idx}`,
            filename: file.name,
            sizeBytes: file.size,
            kind: matched?.kind ?? inferKindFromFilename(file.name),
            status: isInspecting
              ? 'Inspecting...'
              : matched?.status === 'parsed'
                ? 'Parsed locally'
                : matched?.status === 'attached'
                  ? 'Attached'
                  : matched?.status === 'error'
                    ? 'Parse error'
                    : matched?.status === 'skipped'
                      ? 'Skipped'
                      : 'Queued',
            warning: matched?.warning,
            removableIndex: idx,
          };
        })
      : uploadedSummary.map((item, idx) => ({
          key: `summary-${item.filename}-${idx}`,
          filename: item.filename,
          sizeBytes: item.size_bytes,
          kind: item.kind,
          status:
            item.status === 'parsed'
              ? 'Parsed locally'
              : item.status === 'attached'
                ? 'Attached'
                : item.status,
          warning: item.warning,
          removableIndex: null,
        }));

  return (
    <section id="intake" aria-labelledby="intake-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="intake-heading" className="text-sm font-semibold text-slate-900">
          Failure Artifacts
        </h2>
        <span className="text-xs text-slate-500 tabular-nums">
          {displayList.length === 0
            ? 'No files loaded'
            : `${displayList.length} ${displayList.length === 1 ? 'file' : 'files'}`}
        </span>
      </div>

      <div
        role="button"
        tabIndex={0}
        aria-label="Upload Playwright trace.zip, Robot Framework output.xml, screenshots, or log files"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`group relative rounded-lg border border-dashed px-4 py-5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ${
          isDragging
            ? 'border-blue-600 bg-blue-50/60'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-100/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED_EXTENSIONS}
          onChange={(e) => {
            handleIncoming(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
        />

        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 group-hover:border-slate-300">
            {isInspecting ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900">
              {isInspecting
                ? 'Parsing and scrubbing artifacts locally...'
                : 'Drop failure artifacts or browse files'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Playwright <code className="text-[11px] text-slate-800">trace.zip</code>, Robot{' '}
              <code className="text-[11px] text-slate-800">output.xml</code> or{' '}
              <code className="text-[11px] text-slate-800">.zip</code>, screenshots, and{' '}
              <code className="text-[11px] text-slate-800">.log/.txt</code>.
            </p>
          </div>
        </div>
      </div>

      {displayList.length > 0 && (
        <ul className="divide-y divide-slate-200 border-t border-b border-slate-200">
          {displayList.map((item) => (
            <li
              key={item.key}
              className="flex items-center justify-between gap-3 py-2.5 text-sm"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="mt-0.5">
                  <ArtifactIcon kind={item.kind} />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs font-medium text-slate-900">
                    {item.filename}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 tabular-nums">
                    <span>{formatBytes(item.sizeBytes)}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{formatArtifactKind(item.kind)}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span
                      className={
                        item.status === 'Parse error' ? 'text-red-700 font-medium' : 'text-slate-600'
                      }
                    >
                      {item.status}
                    </span>
                  </div>
                  {item.warning && (
                    <p className="mt-1 text-xs text-amber-800">{item.warning}</p>
                  )}
                </div>
              </div>

              {item.removableIndex !== null && !isSampleMode && (
                <button
                  type="button"
                  onClick={() => onRemoveFile(item.removableIndex!)}
                  disabled={isInspecting}
                  aria-label={`Remove ${item.filename}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {warnings.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <ul className="space-y-1">
              {warnings.map((warning, idx) => (
                <li key={idx}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}