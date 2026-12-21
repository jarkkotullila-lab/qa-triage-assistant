from __future__ import annotations

import re
from collections import Counter

from models import (
    ConsoleEntry,
    FailedTestCase,
    NetworkFailure,
    ParsedEvidenceBundle,
    RedactionSummary,
    RedactionTokenEntry,
    TimelineStep,
)

_BEARER_RE = re.compile(
    r"(?i)\b(Authorization\s*:\s*Bearer\s+|Bearer\s+)([A-Za-z0-9._\-+/=]{10,})"
)
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_API_KEY_RE = re.compile(
    r"\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|"
    r"glpat-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b"
)
_QUERY_SECRET_RE = re.compile(
    r"(?i)([?&](?:token|access_token|id_token|refresh_token|api_key|apikey|"
    r"secret|password|passwd|auth|code|sig|signature|x-amz-signature|"
    r"x-amz-credential|x-amz-security-token)=)([^&\s\"'<>]+)"
)
_KV_SECRET_RE = re.compile(
    r"(?i)((?:\"|')?(?:password|passwd|secret|client_secret|api_secret|"
    r"access_token|refresh_token|id_token|session_id|sessionid|cookie|"
    r"set-cookie|x-api-key|api-key|authorization)(?:\"|')?\s*[:=]\s*(?:\"|')?)"
    r"([^\"'\s,;}\]\n]{3,})"
)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_IPV4_RE = re.compile(r"\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b")
_CARD_CANDIDATE_RE = re.compile(r"\b(?:\d[ -]*?){13,19}\b")


def _passes_luhn(digits: str) -> bool:
    total = 0
    reverse = digits[::-1]
    for idx, ch in enumerate(reverse):
        n = int(ch)
        if idx % 2 == 1:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0


class Redactor:
    """Identity-preserving local scrubber for PII, credentials, and client terms."""

    def __init__(self, custom_terms: list[str] | None = None) -> None:
        self._mappings: dict[tuple[str, str], str] = {}
        self._category_counters: Counter[str] = Counter()
        self._redaction_hits: Counter[str] = Counter()
        self._token_hits: Counter[tuple[str, str]] = Counter()

        cleaned_terms = sorted(
            {t.strip() for t in (custom_terms or []) if t and t.strip()},
            key=len,
            reverse=True,
        )
        self._custom_patterns: list[re.Pattern[str]] = []
        for term in cleaned_terms:
            escaped = re.escape(term)
            if term[0].isalnum() and term[-1].isalnum():
                self._custom_patterns.append(re.compile(rf"(?i)\b{escaped}\b"))
            else:
                self._custom_patterns.append(re.compile(rf"(?i){escaped}"))

    def _token_for(self, category: str, raw_value: str) -> str:
        key = (category, raw_value)
        if key not in self._mappings:
            self._category_counters[category] += 1
            self._mappings[key] = f"[{category}_{self._category_counters[category]}]"
        token = self._mappings[key]
        cat_key = category.lower()
        self._redaction_hits[cat_key] += 1
        self._token_hits[(token, cat_key)] += 1
        return token

    def scrub_text(self, text: str) -> str:
        if not text:
            return text

        out = text

        for pat in self._custom_patterns:
            out = pat.sub(
                lambda m: self._token_for("CUSTOM_TERM", m.group(0).lower()),
                out,
            )

        out = _BEARER_RE.sub(
            lambda m: f"{m.group(1)}{self._token_for('BEARER_TOKEN', m.group(2))}",
            out,
        )

        out = _JWT_RE.sub(lambda m: self._token_for("JWT", m.group(0)), out)

        out = _API_KEY_RE.sub(lambda m: self._token_for("API_KEY", m.group(0)), out)

        out = _QUERY_SECRET_RE.sub(
            lambda m: f"{m.group(1)}{self._token_for('SECRET', m.group(2))}",
            out,
        )

        out = _KV_SECRET_RE.sub(
            lambda m: f"{m.group(1)}{self._token_for('SECRET', m.group(2))}",
            out,
        )

        out = _EMAIL_RE.sub(
            lambda m: self._token_for("EMAIL", m.group(0).lower()),
            out,
        )

        def _replace_ip(match: re.Match[str]) -> str:
            octets = [int(g) for g in match.groups()]
            if any(o > 255 for o in octets):
                return match.group(0)
            ip = match.group(0)
            if ip in {"127.0.0.1", "0.0.0.0"}:
                return ip
            return self._token_for("IP", ip)

        out = _IPV4_RE.sub(_replace_ip, out)

        def _replace_card(match: re.Match[str]) -> str:
            raw = match.group(0)
            digits = re.sub(r"[ -]", "", raw)
            if 13 <= len(digits) <= 19 and _passes_luhn(digits):
                return self._token_for("CARD", digits)
            return raw

        out = _CARD_CANDIDATE_RE.sub(_replace_card, out)

        return out

    def scrub_failed_test(self, test: FailedTestCase) -> FailedTestCase:
        return test.model_copy(
            update={
                "name": self.scrub_text(test.name),
                "suite": self.scrub_text(test.suite) if test.suite else None,
                "error_preview": self.scrub_text(test.error_preview),
            }
        )

    def scrub_bundle(self, bundle: ParsedEvidenceBundle) -> ParsedEvidenceBundle:
        scrubbed_steps = [
            TimelineStep(
                index=step.index,
                timestamp=step.timestamp,
                action=self.scrub_text(step.action),
                status=step.status,
                duration_ms=step.duration_ms,
                detail=self.scrub_text(step.detail) if step.detail else None,
            )
            for step in bundle.timeline_steps
        ]
        scrubbed_network = [
            NetworkFailure(
                method=net.method,
                url=self.scrub_text(net.url),
                status=net.status,
                status_text=self.scrub_text(net.status_text) if net.status_text else None,
                duration_ms=net.duration_ms,
                response_excerpt=self.scrub_text(net.response_excerpt) if net.response_excerpt else None,
            )
            for net in bundle.network_failures
        ]
        scrubbed_console = [
            ConsoleEntry(
                level=entry.level,
                timestamp=entry.timestamp,
                message=self.scrub_text(entry.message),
            )
            for entry in bundle.console_errors
        ]
        return ParsedEvidenceBundle(
            framework=bundle.framework,
            test_name=self.scrub_text(bundle.test_name),
            failed_step=self.scrub_text(bundle.failed_step) if bundle.failed_step else None,
            error_message=self.scrub_text(bundle.error_message),
            stack_or_keyword_trace=self.scrub_text(bundle.stack_or_keyword_trace),
            timeline_steps=scrubbed_steps,
            network_failures=scrubbed_network,
            console_errors=scrubbed_console,
            screenshots_sent_to_llm=bundle.screenshots_sent_to_llm,
            attached_screenshots=list(bundle.attached_screenshots),
        )

    def summary(self, max_samples: int = 30) -> RedactionSummary:
        samples = [
            RedactionTokenEntry(token=token, category=cat, count=count)
            for (token, cat), count in self._token_hits.most_common(max_samples)
        ]
        return RedactionSummary(
            total_redactions=sum(self._redaction_hits.values()),
            categories=dict(sorted(self._redaction_hits.items())),
            sample_replacements=samples,
        )