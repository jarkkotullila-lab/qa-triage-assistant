#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
VENV_DIR="$BACKEND_DIR/.venv"

if [ ! -d "$VENV_DIR" ]; then
  echo "[QA Triage] Creating Python virtual environment..."
  python3 -m venv "$VENV_DIR"
fi

# shellcheck disable=SC1091
source "$VENV_DIR/bin/activate"

echo "[QA Triage] Installing/verifying backend dependencies..."
pip install --quiet --upgrade pip
pip install --quiet -r "$BACKEND_DIR/requirements.txt"

if [ -z "${GEMINI_API_KEY:-}" ]; then
  echo "[QA Triage] WARNING: GEMINI_API_KEY is not set. /docs and /inspect will work, but /triage requires GEMINI_API_KEY."
fi

cleanup() {
  echo ""
  echo "[QA Triage] Shutting down..."
  if [ -n "${BACKEND_PID:-}" ]; then kill "$BACKEND_PID" 2>/dev/null || true; fi
  if [ -n "${FRONTEND_PID:-}" ]; then kill "$FRONTEND_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT INT TERM

echo "[QA Triage] Starting FastAPI backend on http://localhost:8000 (Swagger: http://localhost:8000/docs)"
(cd "$BACKEND_DIR" && uvicorn main:app --host 127.0.0.1 --port 8000 --reload) &
BACKEND_PID=$!

if [ -f "$FRONTEND_DIR/package.json" ]; then
  echo "[QA Triage] Starting Vite frontend on http://localhost:5173"
  (cd "$FRONTEND_DIR" && npm run dev) &
  FRONTEND_PID=$!
else
  echo "[QA Triage] frontend/package.json not found yet â€” running backend only."
fi

wait