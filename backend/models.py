from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

FrameworkKind = Literal["playwright", "robot", "generic"]

ArtifactKind = Literal[
    "playwright_trace",
    "robot_xml",
    "zip_bundle",
    "screenshot",
    "log",
    "other",
]

TriageClassification = Literal[
    "APP_BUG",
    "TEST_SCRIPT_ISSUE",
    "ENV_OR_FLAKE",
    "NEEDS_VISUAL_CHECK",
    "INSUFFICIENT_EVIDENCE",
]

ConfidenceLevel = Literal["HIGH", "MEDIUM", "LOW"]


class ClientTemplate(BaseModel):
    id: str
    name: str
    format: Literal["markdown", "jira_wiki", "plain_text"]
    description: str
    sections: list[str]
    custom_redaction_terms: list[str] = Field(default_factory=list)
    severity_scale: list[str] = Field(default_factory=lambda: ["Critical", "High", "Medium", "Low"])
    llm_instructions: str = ""


class UploadedArtifactSummary(BaseModel):
    filename: str
    size_bytes: int
    kind: ArtifactKind
    status: Literal["parsed", "attached", "skipped", "error"]
    warning: str | None = None


class FailedTestCase(BaseModel):
    test_id: str
    name: str
    suite: str | None = None
    framework: FrameworkKind
    status: Literal["FAIL", "ERROR", "TIMED_OUT"]
    duration_ms: int | None = None
    error_preview: str
    source_file: str
    tags: list[str] = Field(default_factory=list)
    screenshot_count: int = 0
    log_excerpt_lines: int = 0
    failed_requests_count: int = 0
    console_errors_count: int = 0


class ExtractedScreenshot(BaseModel):
    id: str
    filename: str
    url: str
    source_test_id: str | None = None
    timestamp: str | None = None
    caption: str | None = None


class RedactionTokenEntry(BaseModel):
    token: str
    category: str
    count: int


class RedactionSummary(BaseModel):
    total_redactions: int = 0
    categories: dict[str, int] = Field(default_factory=dict)
    sample_replacements: list[RedactionTokenEntry] = Field(default_factory=list)


class UploadInspectResponse(BaseModel):
    run_id: str
    expires_at: str | None = None
    detected_frameworks: list[FrameworkKind]
    uploaded_files: list[UploadedArtifactSummary]
    failed_tests: list[FailedTestCase]
    screenshots: list[ExtractedScreenshot]
    redaction_preview: RedactionSummary
    warnings: list[str] = Field(default_factory=list)


class TriageRequest(BaseModel):
    run_id: str
    selected_test_id: str | None = None
    template_id: str = "github_markdown"
    send_screenshots_to_llm: bool = False
    strict_redaction: bool = True
    extra_redaction_terms: list[str] = Field(default_factory=list)
    consultant_notes: str = ""
    test_snippet: str = ""
    environment_override: str | None = None


class TicketDraft(BaseModel):
    template_id: str
    template_name: str
    title: str
    severity: str
    environment: str
    summary: str
    steps_to_reproduce: list[str]
    expected_result: str
    actual_result: str
    evidence_notes: list[str]
    rendered_markdown: str


class FixSuggestion(BaseModel):
    summary: str
    probable_location: str | None = None
    code_patch: str | None = None
    code_language: str | None = None
    verification_steps: list[str] = Field(default_factory=list)


class TimelineStep(BaseModel):
    index: int
    timestamp: str | None = None
    action: str
    status: Literal["ok", "fail", "warn"]
    duration_ms: int | None = None
    detail: str | None = None


class NetworkFailure(BaseModel):
    method: str
    url: str
    status: int
    status_text: str | None = None
    duration_ms: int | None = None
    response_excerpt: str | None = None


class ConsoleEntry(BaseModel):
    level: Literal["error", "warning", "info"]
    timestamp: str | None = None
    message: str


class ParsedEvidenceBundle(BaseModel):
    framework: FrameworkKind
    test_name: str
    failed_step: str | None = None
    error_message: str
    stack_or_keyword_trace: str
    timeline_steps: list[TimelineStep] = Field(default_factory=list)
    network_failures: list[NetworkFailure] = Field(default_factory=list)
    console_errors: list[ConsoleEntry] = Field(default_factory=list)
    screenshots_sent_to_llm: bool = False
    attached_screenshots: list[ExtractedScreenshot] = Field(default_factory=list)


class LLMMetadata(BaseModel):
    provider: str
    model: str
    elapsed_ms: int | None = None


class TriageResponse(BaseModel):
    run_id: str
    selected_test_id: str | None = None
    classification: TriageClassification
    confidence: ConfidenceLevel
    headline: str
    reasoning: str
    root_cause_hypothesis: str
    suggested_next_steps: list[str] = Field(default_factory=list)
    fix_suggestion: FixSuggestion | None = None
    ticket_draft: TicketDraft | None = None
    evidence: ParsedEvidenceBundle
    redaction_report: RedactionSummary
    llm_metadata: LLMMetadata