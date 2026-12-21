# QA Triage Assistant

Local-first personal workspace for QA automation consultants working with **Playwright** and **Robot Framework**.

Takes test failure artifacts (`trace.zip`, `output.xml` or `.zip` bundles, screenshots, and `.log`/`.txt` files), parses them locally in Python, scrubs PII/secrets with identity-preserving placeholders, and uses the Gemini API to either:

1. Draft a copy-pasteable, template-matched bug ticket (`APP_BUG`), or
2. Provide a concise root-cause diagnosis and fix suggestion (`TEST_SCRIPT_ISSUE`, `ENV_OR_FLAKE`, `NEEDS_VISUAL_CHECK`, `INSUFFICIENT_EVIDENCE`).

## Architecture (Local-First)

- **`backend/` (FastAPI, Python):** All file parsing, temporary run storage, PII/secret redaction, and Gemini API calls stay local.
- **`frontend/` (React, Vite, TypeScript, Tailwind CSS v4):** Single-page split workspace running on `http://localhost:5173`.
- **`backend/exporters/base.py` & `frontend/src/api/exporters.ts`:** Clean extension interfaces for future v2 Jira / GitHub / Linear / ADO push integrations.

## Quick Start

### Prerequisites
- Python 3.11+
- Node.js 20+
- A Gemini API key (`GEMINI_API_KEY`)

### Windows

    $env:GEMINI_API_KEY="your-api-key-here"
    cd frontend
    npm install
    cd ..
    .\start.bat

### macOS / Linux

    chmod +x start.sh
    cd frontend && npm install && cd ..
    export GEMINI_API_KEY="your-api-key-here"
    ./start.sh

Open `http://localhost:5173` in your browser (FastAPI Swagger docs at `http://127.0.0.1:8000/docs`).