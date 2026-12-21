from __future__ import annotations

import json
import os
import shutil
import sys
import uuid
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from llm_client import GeminiProvider, LLMConfigurationError
from models import (
    ClientTemplate,
    ExtractedScreenshot,
    FrameworkKind,
    ParsedEvidenceBundle,
    RedactionSummary,
    TriageRequest,
    TriageResponse,
    UploadedArtifactSummary,
    UploadInspectResponse,
)
from parsers.playwright_trace import detect_image_mime, parse_playwright_trace
from parsers.robot_parser import parse_robot_output
from redactor import Redactor
from run_store import RunNotFoundError, RunRecord, RunStore

TEMPLATES_DIR = BACKEND_DIR / "templates"
MAX_TOTAL_UPLOAD_BYTES = 250 * 1024 * 1024
MAX_LOG_BYTES_READ = 128 * 1024

run_store = RunStore(
    ttl_seconds=int(os.getenv("TRIAGE_RUN_TTL_SECONDS", "1800")),
    max_runs=int(os.getenv("TRIAGE_MAX_RUNS", "1")),
)
llm_provider = GeminiProvider()


def _load_templates() -> dict[str, ClientTemplate]:
    templates: dict[str, ClientTemplate] = {}
    if not TEMPLATES_DIR.is_dir():
        return templates
    for path in sorted(TEMPLATES_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        tpl = ClientTemplate.model_validate(data)
        templates[tpl.id] = tpl
    return templates


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    run_store.shutdown()


app = FastAPI(
    title="QA Triage Assistant API",
    version="0.2.0",
    description="Local-first Playwright & Robot Framework failure parser, PII redactor, and Gemini triage backend.",
    lifespan=lifespan,
)

extra_origins = [
    o.strip() for o in os.getenv("CORS_ALLOW_ORIGINS", "").split(",") if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        *extra_origins,
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _is_playwright_trace_zip(zip_path: Path) -> bool:
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            return any(name.endswith(".trace") for name in zf.namelist())
    except zipfile.BadZipFile:
        return False


def _zip_contains_robot_xml(zip_path: Path) -> bool:
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            return any(Path(name).name.lower() == "output.xml" for name in zf.namelist())
    except zipfile.BadZipFile:
        return False


def _read_log_tail(path: Path, max_bytes: int = MAX_LOG_BYTES_READ) -> str:
    size = path.stat().st_size
    with open(path, "rb") as f:
        if size > max_bytes:
            f.seek(size - max_bytes)
            prefix = f"[...truncated first {size - max_bytes} bytes...]\n"
        else:
            prefix = ""
        text = f.read().decode("utf-8", errors="replace")
    return prefix + text


def _parse_terms_param(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return []
    try:
        loaded = json.loads(raw)
        if isinstance(loaded, list):
            return [str(x).strip() for x in loaded if str(x).strip()]
    except json.JSONDecodeError:
        pass
    return [t.strip() for t in raw.split(",") if t.strip()]


@app.get("/health")
def health() -> dict[str, object]:
    templates = _load_templates()
    return {
        "status": "ok",
        "llm_provider": llm_provider.provider_name,
        "gemini_configured": llm_provider.is_configured,
        "model": llm_provider.model_name,
        "templates_loaded": len(templates),
    }


@app.get("/api/templates", response_model=list[ClientTemplate])
def list_templates() -> list[ClientTemplate]:
    return list(_load_templates().values())


@app.post("/api/upload/inspect", response_model=UploadInspectResponse)
async def inspect_upload(
    files: list[UploadFile] = File(default=[]),
    template_id: str | None = Form(default=None),
    extra_redaction_terms: str | None = Form(default=None),
) -> UploadInspectResponse:
    if not files:
        raise HTTPException(status_code=400, detail="Provide at least one artifact file.")

    templates = _load_templates()
    tpl = templates.get(template_id or "")
    custom_terms = [
        *(tpl.custom_redaction_terms if tpl else []),
        *_parse_terms_param(extra_redaction_terms),
    ]

    record = run_store.create_run()
    total_bytes = 0
    saved_paths: list[tuple[str, Path, int]] = []

    try:
        for upload in files:
            safe_name = Path(upload.filename or f"artifact_{uuid.uuid4().hex[:6]}").name
            dest_path = record.uploads_dir / f"{uuid.uuid4().hex[:6]}_{safe_name}"
            size = 0
            with open(dest_path, "wb") as out_f:
                while chunk := await upload.read(64 * 1024):
                    size += len(chunk)
                    total_bytes += len(chunk)
                    if total_bytes > MAX_TOTAL_UPLOAD_BYTES:
                        raise HTTPException(status_code=413, detail="Total upload exceeds 250 MB limit.")
                    out_f.write(chunk)
            saved_paths.append((safe_name, dest_path, size))

        frameworks_seen: set[FrameworkKind] = set()
        standalone_xmls: list[tuple[str, Path]] = []

        for orig_name, path, size in saved_paths:
            suffix = path.suffix.lower()

            if suffix == ".zip":
                if _is_playwright_trace_zip(path):
                    record.uploaded_files.append(
                        UploadedArtifactSummary(
                            filename=orig_name,
                            size_bytes=size,
                            kind="playwright_trace",
                            status="parsed",
                        )
                    )
                    tests, ev_map, shots, warns = parse_playwright_trace(
                        run_id=record.run_id,
                        zip_path=path,
                        screenshots_dir=record.screenshots_dir,
                        source_filename=orig_name,
                    )
                    record.failed_tests.extend(tests)
                    record.evidence_by_test_id.update(ev_map)
                    record.screenshots.update(shots)
                    record.warnings.extend(warns)
                    frameworks_seen.add("playwright")

                elif _zip_contains_robot_xml(path):
                    record.uploaded_files.append(
                        UploadedArtifactSummary(
                            filename=orig_name,
                            size_bytes=size,
                            kind="zip_bundle",
                            status="parsed",
                        )
                    )
                    bundle_dir = record.extracted_dir / uuid.uuid4().hex[:8]
                    bundle_dir.mkdir(parents=True, exist_ok=True)
                    extracted = RunStore.safe_extract_zip(path, bundle_dir)
                    xml_candidates = [p for p in extracted if p.name.lower() == "output.xml"]
                    for xml_path in xml_candidates:
                        tests, ev_map, shots, warns = parse_robot_output(
                            run_id=record.run_id,
                            xml_path=xml_path,
                            asset_search_dirs=[bundle_dir, xml_path.parent, record.uploads_dir],
                            screenshots_dir=record.screenshots_dir,
                            source_filename=orig_name,
                        )
                        record.failed_tests.extend(tests)
                        record.evidence_by_test_id.update(ev_map)
                        record.screenshots.update(shots)
                        record.warnings.extend(warns)
                        frameworks_seen.add("robot")
                else:
                    msg = f"{orig_name}: Zip did not contain a Playwright .trace or Robot output.xml."
                    record.uploaded_files.append(
                        UploadedArtifactSummary(
                            filename=orig_name,
                            size_bytes=size,
                            kind="zip_bundle",
                            status="skipped",
                            warning=msg,
                        )
                    )
                    record.warnings.append(msg)

            elif suffix == ".xml":
                record.uploaded_files.append(
                    UploadedArtifactSummary(
                        filename=orig_name,
                        size_bytes=size,
                        kind="robot_xml",
                        status="parsed",
                    )
                )
                standalone_xmls.append((orig_name, path))

            elif suffix in {".png", ".jpg", ".jpeg", ".webp"}:
                raw_bytes = path.read_bytes()
                mime = detect_image_mime(raw_bytes)
                if mime:
                    record.uploaded_files.append(
                        UploadedArtifactSummary(
                            filename=orig_name,
                            size_bytes=size,
                            kind="screenshot",
                            status="attached",
                        )
                    )
                    shot_id = f"img_{uuid.uuid4().hex[:8]}"
                    shot_path = record.screenshots_dir / f"{shot_id}{suffix}"
                    shutil.copy2(path, shot_path)
                    ref = ExtractedScreenshot(
                        id=shot_id,
                        filename=orig_name,
                        url=f"/api/runs/{record.run_id}/screenshots/{shot_id}",
                        caption=f"Uploaded screenshot ({orig_name})",
                    )
                    record.screenshots[shot_id] = (ref, shot_path)
                else:
                    msg = f"{orig_name}: Invalid image header."
                    record.uploaded_files.append(
                        UploadedArtifactSummary(
                            filename=orig_name,
                            size_bytes=size,
                            kind="other",
                            status="skipped",
                            warning=msg,
                        )
                    )
                    record.warnings.append(msg)

            elif suffix in {".log", ".txt", ".out"}:
                record.uploaded_files.append(
                    UploadedArtifactSummary(
                        filename=orig_name,
                        size_bytes=size,
                        kind="log",
                        status="attached",
                    )
                )
                record.log_excerpts.append(f"--- {orig_name} ---\n{_read_log_tail(path)}")

            else:
                msg = f"{orig_name}: Unsupported file type skipped."
                record.uploaded_files.append(
                    UploadedArtifactSummary(
                        filename=orig_name,
                        size_bytes=size,
                        kind="other",
                        status="skipped",
                        warning=msg,
                    )
                )
                record.warnings.append(msg)

        for orig_name, xml_path in standalone_xmls:
            tests, ev_map, shots, warns = parse_robot_output(
                run_id=record.run_id,
                xml_path=xml_path,
                asset_search_dirs=[record.uploads_dir],
                screenshots_dir=record.screenshots_dir,
                source_filename=orig_name,
            )
            record.failed_tests.extend(tests)
            record.evidence_by_test_id.update(ev_map)
            record.screenshots.update(shots)
            record.warnings.extend(warns)
            frameworks_seen.add("robot")

        if not frameworks_seen:
            frameworks_seen.add("generic")

        preview_redactor = Redactor(custom_terms=custom_terms)
        safe_failed_tests = [preview_redactor.scrub_failed_test(t) for t in record.failed_tests]
        for bundle in record.evidence_by_test_id.values():
            preview_redactor.scrub_bundle(bundle)
        for excerpt in record.log_excerpts:
            preview_redactor.scrub_text(excerpt)

        return UploadInspectResponse(
            run_id=record.run_id,
            expires_at=RunStore.format_expires_iso(record.expires_at),
            detected_frameworks=sorted(frameworks_seen),
            uploaded_files=record.uploaded_files,
            failed_tests=safe_failed_tests,
            screenshots=[ref for ref, _ in record.screenshots.values()],
            redaction_preview=preview_redactor.summary(),
            warnings=record.warnings,
        )
    except HTTPException:
        run_store.delete_run(record.run_id)
        raise
    except Exception as exc:
        run_store.delete_run(record.run_id)
        raise HTTPException(status_code=400, detail=f"Failed to parse artifacts: {exc}") from exc


def _collect_screenshots_for_test(
    record: RunRecord,
    bundle: ParsedEvidenceBundle,
) -> tuple[list[ExtractedScreenshot], list[tuple[str, Path]]]:
    refs: list[ExtractedScreenshot] = []
    paths: list[tuple[str, Path]] = []
    seen_ids: set[str] = set()

    for ref in bundle.attached_screenshots:
        if ref.id in record.screenshots and ref.id not in seen_ids:
            seen_ids.add(ref.id)
            stored_ref, path = record.screenshots[ref.id]
            refs.append(stored_ref)
            mime = detect_image_mime(path.read_bytes()) or "image/png"
            paths.append((mime, path))

    for sid, (stored_ref, path) in record.screenshots.items():
        if stored_ref.source_test_id is None and sid not in seen_ids:
            seen_ids.add(sid)
            refs.append(stored_ref)
            mime = detect_image_mime(path.read_bytes()) or "image/png"
            paths.append((mime, path))

    return refs, paths


@app.post("/api/triage", response_model=TriageResponse)
async def triage_run(req: TriageRequest) -> TriageResponse:
    try:
        record = run_store.get_run(req.run_id)
    except RunNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    templates = _load_templates()
    template = templates.get(req.template_id)
    if template is None:
        raise HTTPException(status_code=404, detail=f"Template '{req.template_id}' not found.")

    if req.selected_test_id:
        base_bundle = record.evidence_by_test_id.get(req.selected_test_id)
        if base_bundle is None:
            raise HTTPException(
                status_code=404,
                detail=f"Test '{req.selected_test_id}' not found in run '{req.run_id}'.",
            )
        bundle = base_bundle.model_copy(deep=True)
    elif len(record.failed_tests) == 1:
        only_id = record.failed_tests[0].test_id
        bundle = record.evidence_by_test_id[only_id].model_copy(deep=True)
    else:
        bundle = ParsedEvidenceBundle(
            framework="generic",
            test_name="Direct Artifact Triage",
            error_message="Analyzing attached logs, screenshots, and consultant notes.",
            stack_or_keyword_trace="\n\n".join(record.log_excerpts)[:3000],
        )

    attached_refs, screenshot_paths = _collect_screenshots_for_test(record, bundle)
    bundle.attached_screenshots = attached_refs
    bundle.screenshots_sent_to_llm = req.send_screenshots_to_llm

    combined_logs = "\n\n".join(record.log_excerpts)
    notes = req.consultant_notes
    snippet = req.test_snippet
    env_override = req.environment_override

    if req.strict_redaction:
        terms = [*template.custom_redaction_terms, *req.extra_redaction_terms]
        redactor = Redactor(custom_terms=terms)
        bundle = redactor.scrub_bundle(bundle)
        combined_logs = redactor.scrub_text(combined_logs)
        notes = redactor.scrub_text(notes)
        snippet = redactor.scrub_text(snippet)
        if env_override:
            env_override = redactor.scrub_text(env_override)
        redaction_report = redactor.summary()
    else:
        redaction_report = RedactionSummary()

    try:
        return await llm_provider.analyze_failure(
            run_id=req.run_id,
            selected_test_id=req.selected_test_id,
            evidence=bundle,
            template=template,
            redaction_report=redaction_report,
            screenshot_paths=screenshot_paths,
            consultant_notes=notes,
            test_snippet=snippet,
            environment_override=env_override,
            logs_excerpt=combined_logs,
        )
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LLM triage failed: {exc}") from exc


@app.get("/api/runs/{run_id}/screenshots/{screenshot_id}")
def get_screenshot(run_id: str, screenshot_id: str) -> FileResponse:
    try:
        record = run_store.get_run(run_id)
    except RunNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    item = record.screenshots.get(screenshot_id)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Screenshot '{screenshot_id}' not found.")

    ref, img_path = item
    if not img_path.is_file():
        raise HTTPException(status_code=404, detail="Screenshot file no longer exists.")

    mime = detect_image_mime(img_path.read_bytes()) or "image/png"
    return FileResponse(path=img_path, media_type=mime, filename=ref.filename)


@app.delete("/api/runs/{run_id}")
def delete_run(run_id: str) -> dict[str, object]:
    deleted = run_store.delete_run(run_id)
    return {"run_id": run_id, "deleted": deleted}