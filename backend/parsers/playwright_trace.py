from __future__ import annotations

import io
import json
import uuid
import zipfile
from pathlib import Path
from typing import Any

from models import (
    ConsoleEntry,
    ExtractedScreenshot,
    FailedTestCase,
    NetworkFailure,
    ParsedEvidenceBundle,
    TimelineStep,
)

MAX_TIMELINE_STEPS = 45
MAX_CONSOLE_ERRORS = 25
MAX_NETWORK_FAILURES = 25
MAX_SCREENSHOTS = 3


def detect_image_mime(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _fmt_rel_ts(ts: float | None, min_ts: float | None) -> str | None:
    if ts is None or min_ts is None or ts < min_ts:
        return None
    rel_ms = int(ts - min_ts)
    mins, rem_ms = divmod(rel_ms, 60000)
    secs, ms = divmod(rem_ms, 1000)
    return f"{mins:02d}:{secs:02d}.{ms:03d}"


def _format_params(params: dict[str, Any] | None) -> str:
    if not params:
        return ""
    interesting: list[str] = []
    for key in ("selector", "url", "value", "text", "key", "name", "role"):
        if key in params and params[key] not in (None, ""):
            val = str(params[key])
            if len(val) > 120:
                val = val[:117] + "..."
            interesting.append(f"{key}={val!r}")
    return ", ".join(interesting)


def _format_error(err: Any) -> str:
    if not err:
        return ""
    if isinstance(err, dict):
        msg = str(err.get("message") or err.get("name") or "")
        stack = str(err.get("stack") or "")
        if stack and msg and msg not in stack:
            return f"{msg}\n{stack}"
        return stack or msg
    return str(err)


def parse_playwright_trace(
    run_id: str,
    zip_path: Path,
    screenshots_dir: Path,
    source_filename: str,
) -> tuple[
    list[FailedTestCase],
    dict[str, ParsedEvidenceBundle],
    dict[str, tuple[ExtractedScreenshot, Path]],
    list[str],
]:
    """Stream-parse a Playwright trace.zip archive without loading whole files into RAM."""
    warnings: list[str] = []
    open_calls: dict[str, dict[str, Any]] = {}
    actions: list[dict[str, Any]] = []
    errors: list[str] = []
    console_entries: list[ConsoleEntry] = []
    network_failures: list[NetworkFailure] = []
    screencast_frames: list[tuple[float, str]] = []
    inferred_title: str | None = None
    inferred_suite: str | None = None
    browser_info = ""
    min_ts: float | None = None
    max_ts: float | None = None

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        trace_entries = [n for n in names if n.endswith(".trace")]
        network_entries = [n for n in names if n.endswith(".network")]

        if not trace_entries:
            warnings.append(f"{source_filename}: No .trace JSONL entries found inside zip.")

        for entry_name in sorted(trace_entries):
            with zf.open(entry_name, "r") as raw_stream:
                text_stream = io.TextIOWrapper(raw_stream, encoding="utf-8", errors="replace")
                for line in text_stream:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        event = json.loads(line)
                    except json.JSONDecodeError:
                        continue

                    ev_type = event.get("type")
                    if ev_type == "context-options":
                        title = event.get("title")
                        if title and not inferred_title:
                            inferred_title = str(title)
                        b_name = event.get("browserName") or ""
                        if b_name:
                            browser_info = str(b_name)

                    elif ev_type == "before":
                        call_id = str(event.get("callId") or "")
                        start_time = event.get("startTime")
                        if isinstance(start_time, (int, float)):
                            min_ts = start_time if min_ts is None else min(min_ts, start_time)
                        title = (
                            event.get("title")
                            or event.get("apiName")
                            or ".".join(p for p in [event.get("class"), event.get("method")] if p)
                            or "action"
                        )
                        if not inferred_title and entry_name == "test.trace" and event.get("method") == "test":
                            inferred_title = str(title)
                        stack = event.get("stack")
                        if not inferred_suite and isinstance(stack, list) and stack:
                            top_file = stack[0].get("file") if isinstance(stack[0], dict) else None
                            if top_file:
                                inferred_suite = str(top_file)

                        if call_id:
                            open_calls[call_id] = {
                                "title": str(title),
                                "params": _format_params(event.get("params")),
                                "start": start_time,
                            }

                    elif ev_type == "after":
                        call_id = str(event.get("callId") or "")
                        end_time = event.get("endTime")
                        if isinstance(end_time, (int, float)):
                            max_ts = end_time if max_ts is None else max(max_ts, end_time)

                        started = open_calls.pop(call_id, None)
                        err_text = _format_error(event.get("error"))
                        if started:
                            dur = None
                            if isinstance(started.get("start"), (int, float)) and isinstance(end_time, (int, float)):
                                dur = max(0, int(end_time - started["start"]))
                            actions.append(
                                {
                                    "title": started["title"],
                                    "params": started["params"],
                                    "start": started.get("start"),
                                    "duration_ms": dur,
                                    "error": err_text,
                                }
                            )
                        if err_text:
                            errors.append(err_text)

                    elif ev_type == "error":
                        err_text = _format_error(event.get("error") or event)
                        if err_text:
                            errors.append(err_text)

                    elif ev_type == "event" and event.get("method") == "pageError":
                        err_text = _format_error(event.get("params", {}).get("error"))
                        if err_text:
                            errors.append(f"PageError: {err_text}")

                    elif ev_type == "console":
                        msg_type = str(event.get("messageType") or event.get("type") or "log").lower()
                        text = str(event.get("text") or "").strip()
                        if msg_type in {"error", "warning", "assert"} and text:
                            level = "warning" if msg_type == "warning" else "error"
                            console_entries.append(
                                ConsoleEntry(
                                    level=level,
                                    timestamp=_fmt_rel_ts(event.get("time"), min_ts),
                                    message=text[:500],
                                )
                            )

                    elif ev_type == "screencast-frame":
                        sha1 = event.get("sha1")
                        ts = float(event.get("timestamp") or 0)
                        if sha1:
                            screencast_frames.append((ts, str(sha1)))

        for pending in open_calls.values():
            actions.append(
                {
                    "title": pending["title"],
                    "params": pending["params"],
                    "start": pending.get("start"),
                    "duration_ms": None,
                    "error": "Action still pending when trace stopped",
                }
            )

        for net_entry in sorted(network_entries):
            with zf.open(net_entry, "r") as raw_stream:
                text_stream = io.TextIOWrapper(raw_stream, encoding="utf-8", errors="replace")
                for line in text_stream:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        rec = json.loads(line)
                    except json.JSONDecodeError:
                        continue

                    if rec.get("type") != "resource-snapshot":
                        continue
                    snap = rec.get("snapshot") or {}
                    req = snap.get("request") or {}
                    resp = snap.get("response") or {}

                    method = str(req.get("method") or "GET")
                    url = str(req.get("url") or "")
                    status = resp.get("status")
                    status_text = str(resp.get("statusText") or "") or None
                    failure_text = resp.get("_failureText") or snap.get("_failureText") or ""
                    dur = snap.get("time")

                    is_failure = (isinstance(status, int) and (status >= 400 or status <= 0)) or bool(failure_text)
                    if is_failure:
                        content = resp.get("content") or {}
                        excerpt = content.get("text")
                        if isinstance(excerpt, str) and len(excerpt) > 400:
                            excerpt = excerpt[:397] + "..."
                        elif not excerpt and failure_text:
                            excerpt = str(failure_text)

                        network_failures.append(
                            NetworkFailure(
                                method=method,
                                url=url[:500],
                                status=int(status) if isinstance(status, int) else 0,
                                status_text=status_text,
                                duration_ms=int(dur) if isinstance(dur, (int, float)) else None,
                                response_excerpt=excerpt if isinstance(excerpt, str) else None,
                            )
                        )

        test_id = f"pw_{uuid.uuid4().hex[:8]}"
        extracted_screenshots: dict[str, tuple[ExtractedScreenshot, Path]] = {}
        candidate_zip_images: list[tuple[str, str, str | None]] = []

        if screencast_frames:
            screencast_frames.sort(key=lambda item: item[0])
            for ts, sha1 in screencast_frames[-MAX_SCREENSHOTS:]:
                for prefix in ("resources/", "screencast/", ""):
                    candidate = f"{prefix}{sha1}"
                    if candidate in names:
                        candidate_zip_images.append(
                            (candidate, f"Trace frame ({sha1[:10]})", _fmt_rel_ts(ts, min_ts))
                        )
                        break

        if not candidate_zip_images:
            img_names = [
                n
                for n in names
                if n.lower().endswith((".png", ".jpg", ".jpeg", ".webp"))
                and ("screencast" in n.lower() or "attachment" in n.lower() or "fail" in n.lower())
            ]
            if not img_names:
                img_names = [n for n in names if n.lower().endswith((".png", ".jpg", ".jpeg", ".webp"))]
            for img_name in sorted(img_names)[-MAX_SCREENSHOTS:]:
                candidate_zip_images.append((img_name, f"Trace image ({Path(img_name).name})", None))

        for zip_img_path, caption, rel_ts in candidate_zip_images[:MAX_SCREENSHOTS]:
            try:
                raw_bytes = zf.read(zip_img_path)
            except KeyError:
                continue
            mime = detect_image_mime(raw_bytes)
            if not mime:
                continue
            ext = ".png" if mime == "image/png" else (".webp" if mime == "image/webp" else ".jpg")
            shot_id = f"pw_{uuid.uuid4().hex[:8]}"
            out_path = screenshots_dir / f"{shot_id}{ext}"
            out_path.write_bytes(raw_bytes)
            ref = ExtractedScreenshot(
                id=shot_id,
                filename=Path(zip_img_path).name,
                url=f"/api/runs/{run_id}/screenshots/{shot_id}",
                source_test_id=test_id,
                timestamp=rel_ts,
                caption=caption,
            )
            extracted_screenshots[shot_id] = (ref, out_path)

    total_duration_ms = int(max_ts - min_ts) if (min_ts is not None and max_ts is not None and max_ts >= min_ts) else None
    test_name = inferred_title or Path(source_filename).stem
    display_name = f"{test_name} ({browser_info})" if browser_info else test_name

    primary_error = errors[-1] if errors else "No explicit error captured in trace; inspect timeline and screenshots."
    lower_err = primary_error.lower()
    test_status = "TIMED_OUT" if ("timeout" in lower_err or "timed out" in lower_err) else "FAIL"

    timeline_steps: list[TimelineStep] = []
    failed_step: str | None = None
    for idx, act in enumerate(actions[-MAX_TIMELINE_STEPS:], start=1):
        action_str = f"{act['title']} [{act['params']}]" if act["params"] else act["title"]
        has_err = bool(act["error"])
        if has_err:
            failed_step = action_str
        timeline_steps.append(
            TimelineStep(
                index=idx,
                timestamp=_fmt_rel_ts(act.get("start"), min_ts),
                action=action_str,
                status="fail" if has_err else "ok",
                duration_ms=act["duration_ms"],
                detail=(act["error"].splitlines()[0][:220] if has_err else None),
            )
        )

    error_lines = primary_error.splitlines()
    error_msg = error_lines[0][:500] if error_lines else primary_error[:500]
    stack_trace = "\n".join(error_lines[:35]) if len(error_lines) > 1 else primary_error[:2500]

    candidate = FailedTestCase(
        test_id=test_id,
        name=display_name,
        suite=inferred_suite,
        framework="playwright",
        status=test_status,
        duration_ms=total_duration_ms,
        error_preview=error_msg[:220],
        source_file=source_filename,
        screenshot_count=len(extracted_screenshots),
        log_excerpt_lines=len(timeline_steps),
        failed_requests_count=len(network_failures),
        console_errors_count=len(console_entries),
    )

    bundle = ParsedEvidenceBundle(
        framework="playwright",
        test_name=display_name,
        failed_step=failed_step,
        error_message=error_msg,
        stack_or_keyword_trace=stack_trace,
        timeline_steps=timeline_steps,
        network_failures=network_failures[:MAX_NETWORK_FAILURES],
        console_errors=console_entries[:MAX_CONSOLE_ERRORS],
        screenshots_sent_to_llm=False,
        attached_screenshots=[ref for ref, _ in extracted_screenshots.values()],
    )

    return [candidate], {test_id: bundle}, extracted_screenshots, warnings