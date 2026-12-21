from __future__ import annotations

import shutil
import tempfile
import threading
import time
import uuid
import zipfile
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from models import (
    ExtractedScreenshot,
    FailedTestCase,
    ParsedEvidenceBundle,
    UploadedArtifactSummary,
)

MAX_ZIP_MEMBER_BYTES = 100 * 1024 * 1024


class RunNotFoundError(Exception):
    pass


@dataclass
class RunRecord:
    run_id: str
    root_dir: Path
    uploads_dir: Path
    extracted_dir: Path
    screenshots_dir: Path
    created_at: float
    expires_at: float
    uploaded_files: list[UploadedArtifactSummary] = field(default_factory=list)
    failed_tests: list[FailedTestCase] = field(default_factory=list)
    evidence_by_test_id: dict[str, ParsedEvidenceBundle] = field(default_factory=dict)
    screenshots: dict[str, tuple[ExtractedScreenshot, Path]] = field(default_factory=dict)
    log_excerpts: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


class RunStore:
    """Manages short-lived temporary workspace directories per upload run."""

    def __init__(self, ttl_seconds: int = 1800, max_runs: int = 1) -> None:
        self._ttl_seconds = ttl_seconds
        self._max_runs = max(1, max_runs)
        self._base_dir = Path(tempfile.mkdtemp(prefix="qa_triage_runs_"))
        self._runs: dict[str, RunRecord] = {}
        self._lock = threading.Lock()

    def create_run(self) -> RunRecord:
        with self._lock:
            self._cleanup_expired_locked()
            while len(self._runs) >= self._max_runs:
                oldest_id = min(self._runs, key=lambda rid: self._runs[rid].created_at)
                self._delete_run_locked(oldest_id)

            now = time.time()
            run_id = uuid.uuid4().hex[:12]
            root_dir = self._base_dir / run_id
            uploads_dir = root_dir / "uploads"
            extracted_dir = root_dir / "extracted"
            screenshots_dir = root_dir / "screenshots"

            for d in (uploads_dir, extracted_dir, screenshots_dir):
                d.mkdir(parents=True, exist_ok=True)

            record = RunRecord(
                run_id=run_id,
                root_dir=root_dir,
                uploads_dir=uploads_dir,
                extracted_dir=extracted_dir,
                screenshots_dir=screenshots_dir,
                created_at=now,
                expires_at=now + self._ttl_seconds,
            )
            self._runs[run_id] = record
            return record

    def get_run(self, run_id: str) -> RunRecord:
        with self._lock:
            self._cleanup_expired_locked()
            record = self._runs.get(run_id)
            if record is None:
                raise RunNotFoundError(f"Run '{run_id}' was not found or has expired.")
            return record

    def delete_run(self, run_id: str) -> bool:
        with self._lock:
            return self._delete_run_locked(run_id)

    def cleanup_expired(self) -> int:
        with self._lock:
            return self._cleanup_expired_locked()

    def shutdown(self) -> None:
        with self._lock:
            for rid in list(self._runs.keys()):
                self._delete_run_locked(rid)
            shutil.rmtree(self._base_dir, ignore_errors=True)

    def _cleanup_expired_locked(self) -> int:
        now = time.time()
        expired = [rid for rid, rec in self._runs.items() if rec.expires_at <= now]
        for rid in expired:
            self._delete_run_locked(rid)
        return len(expired)

    def _delete_run_locked(self, run_id: str) -> bool:
        rec = self._runs.pop(run_id, None)
        if rec is None:
            return False
        shutil.rmtree(rec.root_dir, ignore_errors=True)
        return True

    @staticmethod
    def format_expires_iso(expires_at: float) -> str:
        return datetime.fromtimestamp(expires_at, tz=timezone.utc).isoformat()

    @staticmethod
    def safe_extract_zip(
        zip_path: Path,
        dest_dir: Path,
        allowed_extensions: set[str] | None = None,
        max_member_bytes: int = MAX_ZIP_MEMBER_BYTES,
    ) -> list[Path]:
        extracted_paths: list[Path] = []
        dest_resolved = dest_dir.resolve()

        with zipfile.ZipFile(zip_path, "r") as zf:
            for info in zf.infolist():
                if info.is_dir() or info.file_size > max_member_bytes:
                    continue

                rel_name = info.filename.lstrip("/\\")
                target = (dest_resolved / rel_name).resolve()
                if not target.is_relative_to(dest_resolved):
                    raise ValueError(f"Unsafe zip entry path detected: {info.filename}")

                if allowed_extensions is not None and target.suffix.lower() not in allowed_extensions:
                    continue

                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(info, "r") as src, open(target, "wb") as dst:
                    shutil.copyfileobj(src, dst, length=64 * 1024)
                extracted_paths.append(target)

        return extracted_paths