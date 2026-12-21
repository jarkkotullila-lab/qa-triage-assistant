from __future__ import annotations

import re
import shutil
import uuid
from pathlib import Path
from typing import Any

from robot.api import ExecutionResult, ResultVisitor

from models import (
    ExtractedScreenshot,
    FailedTestCase,
    ParsedEvidenceBundle,
    TimelineStep,
)
from parsers.playwright_trace import detect_image_mime

MAX_TIMELINE_STEPS = 50
_IMG_SRC_RE = re.compile(r'<img[^>]+src=["\']([^"\']+)["\']', re.IGNORECASE)


def _elapsed_ms(item: Any) -> int | None:
    elapsed_td = getattr(item, "elapsed_time", None)
    if elapsed_td is not None and hasattr(elapsed_td, "total_seconds"):
        return int(elapsed_td.total_seconds() * 1000)
    raw_ms = getattr(item, "elapsedtime", None)
    if isinstance(raw_ms, (int, float)):
        return int(raw_ms)
    return None


def _full_name(item: Any) -> str:
    return str(getattr(item, "full_name", None) or getattr(item, "longname", None) or getattr(item, "name", "Unknown"))


def _iter_child_items(node: Any) -> list[Any]:
    items: list[Any] = []
    setup = getattr(node, "setup", None)
    if setup and getattr(setup, "name", None):
        items.append(setup)

    body = getattr(node, "body", None)
    if body is not None:
        items.extend(list(body))
    else:
        keywords = getattr(node, "keywords", None)
        if keywords is not None:
            items.extend(list(keywords))

    teardown = getattr(node, "teardown", None)
    if teardown and getattr(teardown, "name", None):
        items.append(teardown)
    return items


class _RobotFailureVisitor(ResultVisitor):
    def __init__(self) -> None:
        self.tests: list[dict[str, Any]] = []

    def visit_test(self, test: Any) -> None:
        status = str(getattr(test, "status", "UNKNOWN")).upper()
        if status not in {"FAIL", "ERROR"}:
            return

        steps: list[dict[str, Any]] = []
        error_messages: list[str] = []
        referenced_images: list[str] = []
        self._walk_node(test, depth=0, steps=steps, error_messages=error_messages, referenced_images=referenced_images)

        suite_name = None
        parent = getattr(test, "parent", None)
        if parent is not None:
            suite_name = _full_name(parent)

        tags = [str(t) for t in (getattr(test, "tags", ()) or ())]

        self.tests.append(
            {
                "name": str(getattr(test, "name", "Unknown Test")),
                "full_name": _full_name(test),
                "suite": suite_name,
                "status": status,
                "duration_ms": _elapsed_ms(test),
                "message": str(getattr(test, "message", "") or ""),
                "tags": tags,
                "steps": steps,
                "error_messages": error_messages,
                "referenced_images": referenced_images,
            }
        )

    def _walk_node(
        self,
        node: Any,
        depth: int,
        steps: list[dict[str, Any]],
        error_messages: list[str],
        referenced_images: list[str],
    ) -> None:
        for child in _iter_child_items(node):
            node_type = type(child).__name__

            if node_type == "Message":
                msg = str(getattr(child, "message", "") or "")
                level = str(getattr(child, "level", "INFO")).upper()
                if getattr(child, "html", False):
                    for match in _IMG_SRC_RE.findall(msg):
                        referenced_images.append(match)
                if level in {"FAIL", "ERROR", "WARN"} and msg:
                    clean_msg = re.sub(r"<[^>]+>", " ", msg).strip()
                    error_messages.append(f"[{level}] {clean_msg[:600]}")
                continue

            kw_name = getattr(child, "name", None) or getattr(child, "type", node_type)
            kw_args = getattr(child, "args", ()) or ()
            kw_status = str(getattr(child, "status", "")).upper()
            indent = "  " * min(depth, 4)

            if kw_name:
                args_str = "  ".join(str(a) for a in kw_args)
                if len(args_str) > 120:
                    args_str = args_str[:117] + "..."
                action = f"{indent}{kw_name}" + (f"    {args_str}" if args_str else "")
                step_status = "fail" if kw_status in {"FAIL", "ERROR"} else ("warn" if kw_status == "WARN" else "ok")
                steps.append(
                    {
                        "action": action,
                        "status": step_status,
                        "duration_ms": _elapsed_ms(child),
                        "detail": str(getattr(child, "message", "") or "")[:200] or None,
                    }
                )

            if hasattr(child, "body") or hasattr(child, "keywords") or hasattr(child, "setup"):
                self._walk_node(child, depth + 1, steps, error_messages, referenced_images)


def _resolve_screenshot_path(src: str, search_dirs: list[Path]) -> Path | None:
    clean = src.split("?")[0].split("#")[0].strip()
    if not clean or clean.startswith(("http://", "https://", "data:")):
        return None
    candidate_rel = Path(clean)
    filename_only = candidate_rel.name

    for base in search_dirs:
        direct = (base / candidate_rel).resolve()
        if direct.is_file() and direct.is_relative_to(base.resolve()):
            return direct
        for found in base.rglob(filename_only):
            if found.is_file():
                return found
    return None


def parse_robot_output(
    run_id: str,
    xml_path: Path,
    asset_search_dirs: list[Path],
    screenshots_dir: Path,
    source_filename: str,
) -> tuple[
    list[FailedTestCase],
    dict[str, ParsedEvidenceBundle],
    dict[str, tuple[ExtractedScreenshot, Path]],
    list[str],
]:
    """Parse Robot Framework output.xml natively via robot.api.ExecutionResult."""
    warnings: list[str] = []
    result = ExecutionResult(str(xml_path), include_keywords=True)
    visitor = _RobotFailureVisitor()
    result.visit(visitor)

    if not visitor.tests:
        warnings.append(f"{source_filename}: No failed test cases found in output.xml.")

    candidates: list[FailedTestCase] = []
    evidence_map: dict[str, ParsedEvidenceBundle] = {}
    screenshots_map: dict[str, tuple[ExtractedScreenshot, Path]] = {}

    for item in visitor.tests:
        test_id = f"rf_{uuid.uuid4().hex[:8]}"
        attached_refs: list[ExtractedScreenshot] = []

        for img_src in item["referenced_images"][:3]:
            found_path = _resolve_screenshot_path(img_src, asset_search_dirs)
            if not found_path:
                continue
            raw_bytes = found_path.read_bytes()
            mime = detect_image_mime(raw_bytes)
            if not mime:
                continue
            shot_id = f"rf_{uuid.uuid4().hex[:8]}"
            out_path = screenshots_dir / f"{shot_id}{found_path.suffix.lower() or '.png'}"
            shutil.copy2(found_path, out_path)
            ref = ExtractedScreenshot(
                id=shot_id,
                filename=found_path.name,
                url=f"/api/runs/{run_id}/screenshots/{shot_id}",
                source_test_id=test_id,
                caption=f"Robot log screenshot ({found_path.name})",
            )
            screenshots_map[shot_id] = (ref, out_path)
            attached_refs.append(ref)

        primary_error = item["message"] or ("\n".join(item["error_messages"][-3:]) if item["error_messages"] else "Test failed")
        error_lines = primary_error.splitlines()
        error_preview = error_lines[0][:220] if error_lines else "Test failed"

        timeline_steps: list[TimelineStep] = []
        failed_step: str | None = None
        for idx, st in enumerate(item["steps"][-MAX_TIMELINE_STEPS:], start=1):
            if st["status"] == "fail":
                failed_step = st["action"].strip()
            timeline_steps.append(
                TimelineStep(
                    index=idx,
                    action=st["action"],
                    status=st["status"],
                    duration_ms=st["duration_ms"],
                    detail=st["detail"],
                )
            )

        trace_lines = [f"[{s.status.upper()}] {s.action}" for s in timeline_steps[-20:]]
        if item["error_messages"]:
            trace_lines.append("")
            trace_lines.extend(item["error_messages"][-10:])

        candidates.append(
            FailedTestCase(
                test_id=test_id,
                name=item["name"],
                suite=item["suite"],
                framework="robot",
                status="FAIL" if item["status"] == "FAIL" else "ERROR",
                duration_ms=item["duration_ms"],
                error_preview=error_preview,
                source_file=source_filename,
                tags=item["tags"],
                screenshot_count=len(attached_refs),
                log_excerpt_lines=len(timeline_steps),
            )
        )

        evidence_map[test_id] = ParsedEvidenceBundle(
            framework="robot",
            test_name=item["full_name"],
            failed_step=failed_step,
            error_message=primary_error[:2500],
            stack_or_keyword_trace="\n".join(trace_lines)[:3000],
            timeline_steps=timeline_steps,
            screenshots_sent_to_llm=False,
            attached_screenshots=attached_refs,
        )

    return candidates, evidence_map, screenshots_map, warnings