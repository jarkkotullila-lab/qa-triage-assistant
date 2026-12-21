import type {
  ArtifactKind,
  ConfidenceLevel,
  FrameworkKind,
  TriageClassification,
} from '../types/triage';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatDuration(ms?: number | null): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '\u2014';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(2)}s`;
  const mins = Math.floor(seconds / 60);
  const rem = (seconds % 60).toFixed(1);
  return `${mins}m ${rem}s`;
}

export function formatFramework(framework: FrameworkKind): string {
  switch (framework) {
    case 'playwright':
      return 'Playwright';
    case 'robot':
      return 'Robot Framework';
    default:
      return 'Generic Artifact';
  }
}

export function formatArtifactKind(kind: ArtifactKind): string {
  switch (kind) {
    case 'playwright_trace':
      return 'Playwright Trace';
    case 'robot_xml':
      return 'Robot output.xml';
    case 'zip_bundle':
      return 'ZIP Bundle';
    case 'screenshot':
      return 'Screenshot';
    case 'log':
      return 'Log / Text';
    default:
      return 'Attachment';
  }
}

export function formatConfidence(confidence: ConfidenceLevel): string {
  switch (confidence) {
    case 'HIGH':
      return 'High confidence';
    case 'MEDIUM':
      return 'Medium confidence';
    case 'LOW':
      return 'Low confidence';
  }
}

export interface ClassificationMeta {
  code: TriageClassification;
  label: string;
  shortAction: string;
  textClass: string;
  surfaceClass: string;
  borderClass: string;
}

export function getClassificationMeta(classification: TriageClassification): ClassificationMeta {
  switch (classification) {
    case 'APP_BUG':
      return {
        code: 'APP_BUG',
        label: 'Application Bug',
        shortAction: 'Developer-ready ticket drafted',
        textClass: 'text-red-700',
        surfaceClass: 'bg-red-50/70',
        borderClass: 'border-red-200',
      };
    case 'TEST_SCRIPT_ISSUE':
      return {
        code: 'TEST_SCRIPT_ISSUE',
        label: 'Test Script Issue',
        shortAction: 'Test locator or assertion fix suggested',
        textClass: 'text-teal-800',
        surfaceClass: 'bg-teal-50/70',
        borderClass: 'border-teal-200',
      };
    case 'ENV_OR_FLAKE':
      return {
        code: 'ENV_OR_FLAKE',
        label: 'Environment or Flake',
        shortAction: 'Transient environment or timing issue diagnosed',
        textClass: 'text-amber-800',
        surfaceClass: 'bg-amber-50/70',
        borderClass: 'border-amber-200',
      };
    case 'NEEDS_VISUAL_CHECK':
      return {
        code: 'NEEDS_VISUAL_CHECK',
        label: 'Needs Visual Check',
        shortAction: 'Review local screenshot before filing',
        textClass: 'text-amber-800',
        surfaceClass: 'bg-amber-50/70',
        borderClass: 'border-amber-200',
      };
    case 'INSUFFICIENT_EVIDENCE':
      return {
        code: 'INSUFFICIENT_EVIDENCE',
        label: 'Insufficient Evidence',
        shortAction: 'Add trace, log excerpt, or repro notes',
        textClass: 'text-slate-700',
        surfaceClass: 'bg-slate-100/80',
        borderClass: 'border-slate-300',
      };
  }
}