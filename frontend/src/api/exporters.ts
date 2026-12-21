import type { TicketDraft, TriageResponse } from '../types/triage';

const FENCE = '\u0060\u0060\u0060';

export interface TicketExporter {
  readonly id: 'clipboard_markdown' | 'file_markdown' | 'jira' | 'github' | 'linear' | 'ado';
  readonly label: string;
  readonly supportsDirectPush: boolean;
  exportTicket(draft: TicketDraft, contentOverride?: string): Promise<ExportResult>;
}

export interface ExportResult {
  ok: boolean;
  message: string;
  externalUrl?: string;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/markdown;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function slugifyFilename(title: string, fallback = 'triage-report'): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function formatDiagnosisAsMarkdown(result: TriageResponse): string {
  const lines: string[] = [
    `# QA Triage Diagnosis: ${result.headline}`,
    '',
    `- **Classification:** ${result.classification}`,
    `- **Confidence:** ${result.confidence}`,
    `- **Test:** ${result.evidence.test_name} (${result.evidence.framework})`,
    '',
    '## Reasoning',
    result.reasoning,
    '',
    '## Root Cause Hypothesis',
    result.root_cause_hypothesis,
  ];

  if (result.fix_suggestion) {
    lines.push('', '## Suggested Fix', result.fix_suggestion.summary);
    if (result.fix_suggestion.probable_location) {
      lines.push('', `**Probable Location:** \`${result.fix_suggestion.probable_location}\``);
    }
    if (result.fix_suggestion.code_patch) {
      const lang = result.fix_suggestion.code_language || '';
      lines.push('', `${FENCE}${lang}`, result.fix_suggestion.code_patch, FENCE);
    }
    if (result.fix_suggestion.verification_steps.length > 0) {
      lines.push('', '### Verification Steps');
      for (const step of result.fix_suggestion.verification_steps) {
        lines.push(`- [ ] ${step}`);
      }
    }
  }

  if (result.suggested_next_steps.length > 0) {
    lines.push('', '## Recommended Next Steps');
    for (const step of result.suggested_next_steps) {
      lines.push(`1. ${step}`);
    }
  }

  return lines.join('\n');
}