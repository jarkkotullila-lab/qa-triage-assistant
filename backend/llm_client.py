from __future__ import annotations

import asyncio
import os
import time
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

from google import genai
from google.genai import types
from pydantic import BaseModel

from models import (
    ClientTemplate,
    ConfidenceLevel,
    FixSuggestion,
    LLMMetadata,
    ParsedEvidenceBundle,
    RedactionSummary,
    TicketDraft,
    TriageClassification,
    TriageResponse,
)

DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"


class LLMConfigurationError(RuntimeError):
    pass


class _LLMOutputSchema(BaseModel):
    classification: TriageClassification
    confidence: ConfidenceLevel
    headline: str
    reasoning: str
    root_cause_hypothesis: str
    suggested_next_steps: list[str]

    ticket_title: str
    ticket_severity: str
    ticket_summary: str
    ticket_environment: str
    ticket_steps_to_reproduce: list[str]
    ticket_expected_result: str
    ticket_actual_result: str
    ticket_evidence_notes: list[str]

    fix_summary: str
    fix_probable_location: str
    fix_code_patch: str
    fix_code_language: str
    fix_verification_steps: list[str]


def _render_ticket_markup(template: ClientTemplate, draft: TicketDraft) -> str:
    if template.format == "jira_wiki":
        steps_jira = "\n".join(f"# {s}" for s in draft.steps_to_reproduce) or "# N/A"
        notes_jira = "\n".join(f"* {n}" for n in draft.evidence_notes) or "* None captured"
        return (
            f"h2. {draft.title}\n\n"
            f"*Severity:* {draft.severity}\n"
            f"*Environment:* {draft.environment}\n\n"
            f"h3. Summary\n{draft.summary}\n\n"
            f"h3. Steps to Reproduce\n{steps_jira}\n\n"
            f"h3. Expected Result\n{draft.expected_result}\n\n"
            f"h3. Actual Result\n{draft.actual_result}\n\n"
            f"h3. Evidence & Attachments\n{notes_jira}"
        )

    if template.format == "plain_text":
        steps_txt = "\n".join(f"{i}. {s}" for i, s in enumerate(draft.steps_to_reproduce, start=1)) or "1. N/A"
        notes_txt = "\n".join(f"- {n}" for n in draft.evidence_notes) or "- None captured"
        return (
            f"{draft.title}\n"
            f"Severity: {draft.severity}\n"
            f"Environment: {draft.environment}\n\n"
            f"Summary:\n{draft.summary}\n\n"
            f"Steps to Reproduce:\n{steps_txt}\n\n"
            f"Expected Result:\n{draft.expected_result}\n\n"
            f"Actual Result:\n{draft.actual_result}\n\n"
            f"Evidence:\n{notes_txt}"
        )

    steps_md = "\n".join(f"{i}. {s}" for i, s in enumerate(draft.steps_to_reproduce, start=1)) or "1. N/A"
    notes_md = "\n".join(f"- {n}" for n in draft.evidence_notes) or "- None captured"
    return (
        f"## Summary\n{draft.summary}\n\n"
        f"## Environment\n- **Environment:** {draft.environment}\n- **Severity:** {draft.severity}\n\n"
        f"## Steps to Reproduce\n{steps_md}\n\n"
        f"## Expected Behavior\n{draft.expected_result}\n\n"
        f"## Actual Behavior\n{draft.actual_result}\n\n"
        f"## Evidence & Logs\n{notes_md}"
    )


def _build_prompt(
    evidence: ParsedEvidenceBundle,
    template: ClientTemplate,
    consultant_notes: str,
    test_snippet: str,
    environment_override: str | None,
    logs_excerpt: str,
) -> str:
    timeline_str = "\n".join(
        f"- [{st.status.upper()}] {st.action}" + (f" ({st.detail})" if st.detail else "")
        for st in evidence.timeline_steps
    ) or "None captured"
    net_str = "\n".join(
        f"- {n.method} {n.url} -> {n.status} ({n.response_excerpt or ''})"
        for n in evidence.network_failures
    ) or "None"
    console_str = "\n".join(
        f"- [{c.level.upper()}] {c.message}" for c in evidence.console_errors
    ) or "None"

    return f"""Analyze the following scrubbed test failure evidence and classify the root cause.

## Classification Options (pick EXACTLY ONE)
- APP_BUG: Clear defect in the application under test (HTTP 5xx, unexpected 4xx, app error state, wrong business calculation).
- TEST_SCRIPT_ISSUE: Broken/ambiguous selector, wrong assertion, missing wait, or test data bug in the automation code.
- ENV_OR_FLAKE: Transient timeout, runner/network drop, sandbox outage, or race condition without deterministic app defect.
- NEEDS_VISUAL_CHECK: Layout/rendering ambiguity requiring human review of screenshots.
- INSUFFICIENT_EVIDENCE: Not enough concrete data to assign blame responsibly.

## Client Ticket Template
- Template: {template.name} ({template.format})
- Allowed severity scale: {", ".join(template.severity_scale)}
- Sections: {", ".join(template.sections)}
- Instructions: {template.llm_instructions or "Keep output factual, concise, and developer-ready."}

## Evidence
- Framework: {evidence.framework}
- Test Name: {evidence.test_name}
- Failed Step: {evidence.failed_step or "Unknown"}
- Environment Override: {environment_override or "Not provided"}

### Error Message
{evidence.error_message or "None"}

### Stack / Keyword Trace
{evidence.stack_or_keyword_trace or "None"}

### Timeline Steps
{timeline_str}

### Failed Network Requests
{net_str}

### Console Errors / Warnings
{console_str}

### Attached Log Excerpt
{logs_excerpt or "None"}

### Consultant Notes
{consultant_notes or "None"}

### Test Code Snippet
{test_snippet or "None"}

## Rules
- Never invent URLs, endpoints, or stack frames absent from the evidence.
- Preserve redacted tokens verbatim (e.g. [EMAIL_1], [CUSTOM_TERM_1]).
- If classification is APP_BUG, complete all `ticket_*` fields using one of the allowed severity values.
- If classification is NOT APP_BUG, complete all `fix_*` fields with actionable debugging and code/selector suggestions.
"""


class BaseLLMProvider(ABC):
    provider_name: str

    @abstractmethod
    async def analyze_failure(
        self,
        run_id: str,
        selected_test_id: str | None,
        evidence: ParsedEvidenceBundle,
        template: ClientTemplate,
        redaction_report: RedactionSummary,
        screenshot_paths: list[tuple[str, Path]],
        consultant_notes: str,
        test_snippet: str,
        environment_override: str | None,
        logs_excerpt: str,
    ) -> TriageResponse:
        raise NotImplementedError


class GeminiProvider(BaseLLMProvider):
    provider_name = "gemini"

    def __init__(self, api_key: str | None = None, model_name: str | None = None) -> None:
        self._api_key = api_key or os.getenv("GEMINI_API_KEY", "").strip()
        self._model_name = model_name or os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key)

    @property
    def model_name(self) -> str:
        return self._model_name

    async def analyze_failure(
        self,
        run_id: str,
        selected_test_id: str | None,
        evidence: ParsedEvidenceBundle,
        template: ClientTemplate,
        redaction_report: RedactionSummary,
        screenshot_paths: list[tuple[str, Path]],
        consultant_notes: str,
        test_snippet: str,
        environment_override: str | None,
        logs_excerpt: str,
    ) -> TriageResponse:
        if not self._api_key:
            raise LLMConfigurationError(
                "GEMINI_API_KEY is not set. Export GEMINI_API_KEY before running triage."
            )

        prompt_text = _build_prompt(
            evidence=evidence,
            template=template,
            consultant_notes=consultant_notes,
            test_snippet=test_snippet,
            environment_override=environment_override,
            logs_excerpt=logs_excerpt,
        )
        contents: list[Any] = [prompt_text]
        if evidence.screenshots_sent_to_llm:
            for mime_type, img_path in screenshot_paths[:3]:
                if img_path.is_file():
                    contents.append(
                        types.Part.from_bytes(
                            data=img_path.read_bytes(),
                            mime_type=mime_type,
                        )
                    )

        def _invoke() -> _LLMOutputSchema:
            client = genai.Client(api_key=self._api_key)
            response = client.models.generate_content(
                model=self._model_name,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=(
                        "You are a senior QA automation consultant specializing in Playwright and "
                        "Robot Framework triage. Classify defects strictly from evidence."
                    ),
                    temperature=0.2,
                    response_mime_type="application/json",
                    response_schema=_LLMOutputSchema,
                ),
            )
            if response.parsed is not None:
                return _LLMOutputSchema.model_validate(response.parsed)
            if response.text:
                return _LLMOutputSchema.model_validate_json(response.text)
            raise RuntimeError("Gemini returned an empty response.")

        t0 = time.perf_counter()
        parsed = await asyncio.to_thread(_invoke)
        elapsed_ms = int((time.perf_counter() - t0) * 1000)

        ticket_draft: TicketDraft | None = None
        fix_suggestion: FixSuggestion | None = None

        if parsed.classification == "APP_BUG":
            draft = TicketDraft(
                template_id=template.id,
                template_name=template.name,
                title=parsed.ticket_title,
                severity=parsed.ticket_severity,
                environment=environment_override or parsed.ticket_environment or f"{evidence.framework} automated run",
                summary=parsed.ticket_summary,
                steps_to_reproduce=parsed.ticket_steps_to_reproduce,
                expected_result=parsed.ticket_expected_result,
                actual_result=parsed.ticket_actual_result,
                evidence_notes=parsed.ticket_evidence_notes,
                rendered_markdown="",
            )
            draft.rendered_markdown = _render_ticket_markup(template, draft)
            ticket_draft = draft
        else:
            fix_suggestion = FixSuggestion(
                summary=parsed.fix_summary,
                probable_location=parsed.fix_probable_location or None,
                code_patch=parsed.fix_code_patch or None,
                code_language=parsed.fix_code_language or None,
                verification_steps=parsed.fix_verification_steps,
            )

        return TriageResponse(
            run_id=run_id,
            selected_test_id=selected_test_id,
            classification=parsed.classification,
            confidence=parsed.confidence,
            headline=parsed.headline,
            reasoning=parsed.reasoning,
            root_cause_hypothesis=parsed.root_cause_hypothesis,
            suggested_next_steps=parsed.suggested_next_steps,
            fix_suggestion=fix_suggestion,
            ticket_draft=ticket_draft,
            evidence=evidence,
            redaction_report=redaction_report,
            llm_metadata=LLMMetadata(
                provider=self.provider_name,
                model=self._model_name,
                elapsed_ms=elapsed_ms,
            ),
        )