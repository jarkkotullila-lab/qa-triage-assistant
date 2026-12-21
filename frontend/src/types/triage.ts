export type FrameworkKind = 'playwright' | 'robot' | 'generic';

export type ArtifactKind =
  | 'playwright_trace'
  | 'robot_xml'
  | 'zip_bundle'
  | 'screenshot'
  | 'log'
  | 'other';

export type TriageClassification =
  | 'APP_BUG'
  | 'TEST_SCRIPT_ISSUE'
  | 'ENV_OR_FLAKE'
  | 'NEEDS_VISUAL_CHECK'
  | 'INSUFFICIENT_EVIDENCE';

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ClientTemplate {
  id: string;
  name: string;
  format: 'markdown' | 'jira_wiki' | 'plain_text';
  description: string;
  sections: string[];
  custom_redaction_terms: string[];
  severity_scale?: string[];
}

export interface UploadedArtifactSummary {
  filename: string;
  size_bytes: number;
  kind: ArtifactKind;
  status: 'parsed' | 'attached' | 'skipped' | 'error';
  warning?: string | null;
}

export interface FailedTestCase {
  test_id: string;
  name: string;
  suite?: string | null;
  framework: FrameworkKind;
  status: 'FAIL' | 'ERROR' | 'TIMED_OUT';
  duration_ms?: number | null;
  error_preview: string;
  source_file: string;
  tags?: string[];
  screenshot_count: number;
  log_excerpt_lines: number;
  failed_requests_count?: number;
  console_errors_count?: number;
}

export interface ExtractedScreenshot {
  id: string;
  filename: string;
  url: string;
  source_test_id?: string | null;
  timestamp?: string | null;
  caption?: string | null;
}

export interface RedactionTokenEntry {
  token: string;
  category: string;
  count: number;
}

export interface RedactionSummary {
  total_redactions: number;
  categories: Record<string, number>;
  sample_replacements: RedactionTokenEntry[];
}

export interface UploadInspectResponse {
  run_id: string;
  expires_at?: string | null;
  detected_frameworks: FrameworkKind[];
  uploaded_files: UploadedArtifactSummary[];
  failed_tests: FailedTestCase[];
  screenshots: ExtractedScreenshot[];
  redaction_preview: RedactionSummary;
  warnings: string[];
}

export interface TriageRequest {
  run_id: string;
  selected_test_id: string | null;
  template_id: string;
  send_screenshots_to_llm: boolean;
  strict_redaction: boolean;
  extra_redaction_terms: string[];
  consultant_notes: string;
  test_snippet: string;
  environment_override?: string | null;
}

export interface TicketDraft {
  template_id: string;
  template_name: string;
  title: string;
  severity: string;
  environment: string;
  summary: string;
  steps_to_reproduce: string[];
  expected_result: string;
  actual_result: string;
  evidence_notes: string[];
  rendered_markdown: string;
}

export interface FixSuggestion {
  summary: string;
  probable_location?: string | null;
  code_patch?: string | null;
  code_language?: string | null;
  verification_steps: string[];
}

export interface TimelineStep {
  index: number;
  timestamp?: string | null;
  action: string;
  status: 'ok' | 'fail' | 'warn';
  duration_ms?: number | null;
  detail?: string | null;
}

export interface NetworkFailure {
  method: string;
  url: string;
  status: number;
  status_text?: string | null;
  duration_ms?: number | null;
  response_excerpt?: string | null;
}

export interface ConsoleEntry {
  level: 'error' | 'warning' | 'info';
  timestamp?: string | null;
  message: string;
}

export interface ParsedEvidenceBundle {
  framework: FrameworkKind;
  test_name: string;
  failed_step?: string | null;
  error_message: string;
  stack_or_keyword_trace: string;
  timeline_steps: TimelineStep[];
  network_failures: NetworkFailure[];
  console_errors: ConsoleEntry[];
  screenshots_sent_to_llm: boolean;
  attached_screenshots: ExtractedScreenshot[];
}

export interface LLMMetadata {
  provider: string;
  model: string;
  elapsed_ms?: number | null;
}

export interface TriageResponse {
  run_id: string;
  selected_test_id: string | null;
  classification: TriageClassification;
  confidence: ConfidenceLevel;
  headline: string;
  reasoning: string;
  root_cause_hypothesis: string;
  suggested_next_steps: string[];
  fix_suggestion?: FixSuggestion | null;
  ticket_draft?: TicketDraft | null;
  evidence: ParsedEvidenceBundle;
  redaction_report: RedactionSummary;
  llm_metadata: LLMMetadata;
}

export interface HealthResponse {
  status: string;
  llm_provider?: string;
  gemini_configured?: boolean;
  model?: string;
  templates_loaded?: number;
}