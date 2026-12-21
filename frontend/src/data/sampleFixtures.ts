import type {
  ClientTemplate,
  TriageResponse,
  UploadInspectResponse,
} from '../types/triage';

const FENCE = '\u0060\u0060\u0060';

export const FALLBACK_TEMPLATES: ClientTemplate[] = [
  {
    id: 'github_markdown',
    name: 'GitHub Issues (Markdown)',
    format: 'markdown',
    description: 'Developer-ready Markdown bug report with reproduction steps, expected/actual diff, and redacted trace excerpt.',
    sections: [
      'Summary',
      'Environment',
      'Steps to Reproduce',
      'Expected Behavior',
      'Actual Behavior',
      'Evidence & Logs',
    ],
    custom_redaction_terms: ['acme-staging.internal', 'order_token'],
    severity_scale: ['Critical', 'High', 'Medium', 'Low'],
  },
  {
    id: 'jira_standard',
    name: 'Jira Standard Bug',
    format: 'jira_wiki',
    description: 'Structured Jira defect template with severity, environment matrix, reproduction steps, and QA impact notes.',
    sections: [
      'Defect Summary',
      'Environment',
      'Steps to Reproduce',
      'Expected vs. Actual',
      'Attachments & Redacted Trace',
    ],
    custom_redaction_terms: ['internal.corp', 'session_id'],
    severity_scale: ['Blocker', 'Critical', 'Major', 'Minor'],
  },
];

function createWireframeScreenshotDataUri(
  title: string,
  subtitle: string,
  errorBanner: string,
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
    <rect width="960" height="540" fill="#F8FAFC"/>
    <rect x="0" y="0" width="960" height="44" fill="#0F172A"/>
    <circle cx="24" cy="22" r="5" fill="#475569"/>
    <circle cx="42" cy="22" r="5" fill="#475569"/>
    <circle cx="60" cy="22" r="5" fill="#475569"/>
    <rect x="92" y="12" width="380" height="20" rx="4" fill="#1E293B"/>
    <text x="104" y="26" font-family="monospace" font-size="11" fill="#CBD5E1">https://[HOST_1]/checkout/confirm</text>
    <rect x="64" y="80" width="832" height="396" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5"/>
    <text x="96" y="124" font-family="sans-serif" font-size="22" font-weight="600" fill="#0F172A">${title}</text>
    <text x="96" y="150" font-family="sans-serif" font-size="14" fill="#475569">${subtitle}</text>
    <rect x="96" y="178" width="768" height="56" rx="6" fill="#FEF2F2" stroke="#FECACA" stroke-width="1.5"/>
    <text x="116" y="211" font-family="monospace" font-size="13" fill="#B91C1C">${errorBanner}</text>
    <rect x="96" y="264" width="340" height="16" rx="4" fill="#E2E8F0"/>
    <rect x="96" y="294" width="260" height="14" rx="4" fill="#F1F5F9"/>
    <rect x="96" y="330" width="768" height="1" fill="#E2E8F0"/>
    <rect x="96" y="356" width="180" height="40" rx="6" fill="#1D4ED8"/>
    <text x="134" y="381" font-family="sans-serif" font-size="13" font-weight="600" fill="#FFFFFF">Confirm Order</text>
    <text x="96" y="446" font-family="monospace" font-size="11" fill="#64748B">Captured locally (not uploaded to LLM) &#183; PII masked: [EMAIL_1], [ORDER_ID_1]</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface SampleScenario {
  id: 'playwright_app_bug' | 'robot_script_issue';
  label: string;
  description: string;
  inspect: UploadInspectResponse;
  triage: TriageResponse;
  notes: string;
  snippet: string;
}

export const SAMPLE_SCENARIOS: Record<SampleScenario['id'], SampleScenario> = {
  playwright_app_bug: {
    id: 'playwright_app_bug',
    label: 'Playwright App Bug',
    description: 'Checkout POST /api/v2/orders returns 500 on promo discount rounding.',
    notes: 'Reproduced twice against staging build 2026.12.20-rc2 when applying 15% promo code on multi-line cart.',
    snippet: `await page.getByLabel('Promo code').fill('WINTER15');\nawait page.getByRole('button', { name: 'Apply' }).click();\nawait page.getByRole('button', { name: 'Confirm Order' }).click();\nawait expect(page.getByTestId('order-confirmation')).toBeVisible();`,
    inspect: {
      run_id: 'sample-pw-8f21a4',
      expires_at: null,
      detected_frameworks: ['playwright'],
      uploaded_files: [
        {
          filename: 'checkout-promo-trace.zip',
          size_bytes: 2481920,
          kind: 'playwright_trace',
          status: 'parsed',
        },
        {
          filename: 'checkout-failure.png',
          size_bytes: 184320,
          kind: 'screenshot',
          status: 'attached',
        },
      ],
      failed_tests: [
        {
          test_id: 'pw-test-1',
          name: 'applies percentage promo code and submits checkout order',
          suite: 'tests/checkout/promo-checkout.spec.ts',
          framework: 'playwright',
          status: 'FAIL',
          duration_ms: 8420,
          error_preview:
            'AssertionError: Timed out 5000ms waiting for expect(locator).toBeVisible() \u2014 locator("[data-testid=order-confirmation]")',
          source_file: 'checkout-promo-trace.zip',
          tags: ['@checkout', '@payments'],
          screenshot_count: 1,
          log_excerpt_lines: 42,
          failed_requests_count: 1,
          console_errors_count: 2,
        },
        {
          test_id: 'pw-test-2',
          name: 'retains promo discount after shipping method switch',
          suite: 'tests/checkout/promo-checkout.spec.ts',
          framework: 'playwright',
          status: 'FAIL',
          duration_ms: 6190,
          error_preview:
            'Error: expect(received).toBe(expected) \u2014 Expected "$84.15", Received "$84.15000000000001"',
          source_file: 'checkout-promo-trace.zip',
          tags: ['@checkout'],
          screenshot_count: 0,
          log_excerpt_lines: 18,
          failed_requests_count: 1,
          console_errors_count: 1,
        },
      ],
      screenshots: [
        {
          id: 'ss-pw-1',
          filename: 'checkout-failure.png',
          url: createWireframeScreenshotDataUri(
            'Order Confirmation',
            'Cart total with WINTER15 discount applied',
            'HTTP 500 \u00b7 Unable to process order payload (amount_cents precision mismatch)',
          ),
          source_test_id: 'pw-test-1',
          timestamp: '00:08.390',
          caption: 'Final failure frame captured on assertion timeout',
        },
      ],
      redaction_preview: {
        total_redactions: 9,
        categories: {
          email: 3,
          bearer_token: 2,
          hostname: 2,
          custom_term: 2,
        },
        sample_replacements: [
          { token: '[EMAIL_1]', category: 'email', count: 3 },
          { token: '[BEARER_TOKEN_1]', category: 'bearer_token', count: 2 },
          { token: '[HOST_1]', category: 'hostname', count: 2 },
          { token: '[CUSTOM_TERM_1]', category: 'custom_term', count: 2 },
        ],
      },
      warnings: [],
    },
    triage: {
      run_id: 'sample-pw-8f21a4',
      selected_test_id: 'pw-test-1',
      classification: 'APP_BUG',
      confidence: 'HIGH',
      headline: 'Checkout order submission fails with HTTP 500 when percentage promo produces fractional cents',
      reasoning:
        'The Playwright selector and user flow succeeded up to clicking "Confirm Order". Immediately after click, POST /api/v2/orders returned HTTP 500 with a backend decimal serialization error, preventing the confirmation banner from rendering.',
      root_cause_hypothesis:
        'Frontend promo calculation sends an unrounded floating-point total (84.15000000000001) to POST /api/v2/orders, triggering an unhandled Decimal/integer cents validation exception on the order service.',
      suggested_next_steps: [
        'File the drafted bug ticket against the Checkout / Payments backend & web team.',
        'Attach local checkout-failure.png and trace excerpt if client policy permits internal upload.',
        'Keep the Playwright test unchanged\u2014it accurately caught a real regression.',
      ],
      ticket_draft: {
        template_id: 'github_markdown',
        template_name: 'GitHub Issues (Markdown)',
        title: '[Checkout] Order submission returns HTTP 500 when 15% promo code produces unrounded total',
        severity: 'High',
        environment: 'Staging (build 2026.12.20-rc2) \u00b7 Chromium 131 \u00b7 Playwright',
        summary:
          'Submitting an order after applying the `WINTER15` percentage promo code fails with an HTTP 500 error from `POST /api/v2/orders`. Users see an error banner and cannot complete checkout.',
        steps_to_reproduce: [
          'Sign in as a test customer (`[EMAIL_1]`) with at least two items in the shopping cart.',
          'Navigate to `https://[HOST_1]/checkout/confirm`.',
          'Enter promo code `WINTER15` into the Promo code field and click **Apply**.',
          'Click **Confirm Order**.',
        ],
        expected_result:
          '`POST /api/v2/orders` succeeds with HTTP 201 and the order confirmation view (`[data-testid="order-confirmation"]`) is displayed.',
        actual_result:
          '`POST /api/v2/orders` fails with HTTP 500 (`Invalid amount_cents: expected integer, received 8415.000000000002`). The UI displays an unhandled error banner and order confirmation never renders.',
        evidence_notes: [
          'Failed API request: `POST https://[HOST_1]/api/v2/orders` -> `500 Internal Server Error` (412 ms).',
          'Browser console logged `TypeError` / failed submission telemetry immediately following the 500 response.',
          'All PII and auth headers were scrubbed locally (9 items redacted).',
        ],
        rendered_markdown: `## Summary
Submitting an order after applying the \`WINTER15\` percentage promo code fails with an HTTP 500 error from \`POST /api/v2/orders\`. Users remain stuck on the checkout page and cannot complete purchase.

## Environment
- **Target:** Staging (\`2026.12.20-rc2\`)
- **Browser:** Chromium 131 (Playwright)
- **Test Case:** \`tests/checkout/promo-checkout.spec.ts\` \u2014 *applies percentage promo code and submits checkout order*

## Steps to Reproduce
1. Sign in as customer \`[EMAIL_1]\` with a multi-item cart.
2. Open \`https://[HOST_1]/checkout/confirm\`.
3. Fill \`WINTER15\` into **Promo code** and click **Apply**.
4. Click **Confirm Order**.

## Expected Behavior
\`POST /api/v2/orders\` returns \`201 Created\` and the order confirmation view (\`[data-testid="order-confirmation"]\`) becomes visible.

## Actual Behavior
\`POST /api/v2/orders\` returns \`500 Internal Server Error\` with payload error:
${FENCE}text
Invalid amount_cents: expected integer, received 8415.000000000002
${FENCE}
Checkout displays an error banner and the confirmation screen never loads.

## Evidence & Logs
- **Network Failure:** \`POST https://[HOST_1]/api/v2/orders\` \u2014 HTTP \`500\` (412ms)
- **Console Error:** \`OrderSubmitError: Server rejected checkout payload (500)\`
- **Local Artifact:** \`checkout-failure.png\` (kept local; attach manually if permitted by client policy)`,
      },
      fix_suggestion: null,
      evidence: {
        framework: 'playwright',
        test_name: 'applies percentage promo code and submits checkout order',
        failed_step: 'expect(page.getByTestId("order-confirmation")).toBeVisible()',
        error_message:
          'AssertionError: Timed out 5000ms waiting for expect(locator).toBeVisible() \u2014 locator("[data-testid=order-confirmation]")',
        stack_or_keyword_trace: `Error: Timed out 5000ms waiting for expect(locator).toBeVisible()
Locator: getByTestId('order-confirmation')
Expected: visible
Received: <element(s) not found>
    at tests/checkout/promo-checkout.spec.ts:48:65`,
        timeline_steps: [
          { index: 1, timestamp: '00:00.410', action: 'page.goto("https://[HOST_1]/checkout/confirm")', status: 'ok', duration_ms: 820 },
          { index: 2, timestamp: '00:01.340', action: 'locator.fill(getByLabel("Promo code"), "WINTER15")', status: 'ok', duration_ms: 95 },
          { index: 3, timestamp: '00:01.480', action: 'locator.click(getByRole("button", { name: "Apply" }))', status: 'ok', duration_ms: 340 },
          { index: 4, timestamp: '00:02.890', action: 'locator.click(getByRole("button", { name: "Confirm Order" }))', status: 'warn', duration_ms: 412, detail: 'Triggered POST /api/v2/orders -> 500' },
          { index: 5, timestamp: '00:03.390', action: 'expect(getByTestId("order-confirmation")).toBeVisible()', status: 'fail', duration_ms: 5002, detail: 'Timed out waiting for confirmation element' },
        ],
        network_failures: [
          {
            method: 'POST',
            url: 'https://[HOST_1]/api/v2/orders',
            status: 500,
            status_text: 'Internal Server Error',
            duration_ms: 412,
            response_excerpt: '{"error":"Invalid amount_cents: expected integer, received 8415.000000000002","request_id":"[REQ_ID_1]"}',
          },
        ],
        console_errors: [
          {
            level: 'error',
            timestamp: '00:03.310',
            message: 'Failed to load resource: the server responded with a status of 500 (Internal Server Error)',
          },
          {
            level: 'error',
            timestamp: '00:03.314',
            message: 'OrderSubmitError: Server rejected checkout payload for user [EMAIL_1]',
          },
        ],
        screenshots_sent_to_llm: false,
        attached_screenshots: [
          {
            id: 'ss-pw-1',
            filename: 'checkout-failure.png',
            url: createWireframeScreenshotDataUri(
              'Order Confirmation',
              'Cart total with WINTER15 discount applied',
              'HTTP 500 \u00b7 Unable to process order payload (amount_cents precision mismatch)',
            ),
            source_test_id: 'pw-test-1',
            timestamp: '00:08.390',
            caption: 'Final failure frame captured on assertion timeout',
          },
        ],
      },
      redaction_report: {
        total_redactions: 9,
        categories: {
          email: 3,
          bearer_token: 2,
          hostname: 2,
          custom_term: 2,
        },
        sample_replacements: [
          { token: '[EMAIL_1]', category: 'email', count: 3 },
          { token: '[BEARER_TOKEN_1]', category: 'bearer_token', count: 2 },
          { token: '[HOST_1]', category: 'hostname', count: 2 },
          { token: '[CUSTOM_TERM_1]', category: 'custom_term', count: 2 },
        ],
      },
      llm_metadata: {
        provider: 'Sample Fixture (Offline Preview)',
        model: 'local-fixture',
        elapsed_ms: 0,
      },
    },
  },
  robot_script_issue: {
    id: 'robot_script_issue',
    label: 'Robot Test Script Issue',
    description: 'Strict mode locator violation in Robot Framework Browser library after UI table refactor.',
    notes: 'Started failing after frontend added a second "Export" button in the mobile drawer.',
    snippet: `Export Invoices CSV\n    Click    button:has-text("Export")\n    Wait For Elements State    text=Download started    visible`,
    inspect: {
      run_id: 'sample-rf-3c09d2',
      expires_at: null,
      detected_frameworks: ['robot'],
      uploaded_files: [
        {
          filename: 'output.xml',
          size_bytes: 612480,
          kind: 'robot_xml',
          status: 'parsed',
        },
      ],
      failed_tests: [
        {
          test_id: 's1-s2-t3',
          name: 'Finance Admin Can Export Monthly Invoices CSV',
          suite: 'Suites.Billing.Invoice Export',
          framework: 'robot',
          status: 'FAIL',
          duration_ms: 4180,
          error_preview:
            'Error: locator.click: Error: strict mode violation: locator(\'button:has-text("Export")\') resolved to 2 elements',
          source_file: 'output.xml',
          tags: ['billing', 'smoke'],
          screenshot_count: 0,
          log_excerpt_lines: 29,
          failed_requests_count: 0,
          console_errors_count: 0,
        },
      ],
      screenshots: [],
      redaction_preview: {
        total_redactions: 4,
        categories: {
          email: 2,
          api_key: 1,
          hostname: 1,
        },
        sample_replacements: [
          { token: '[EMAIL_1]', category: 'email', count: 2 },
          { token: '[API_KEY_1]', category: 'api_key', count: 1 },
          { token: '[HOST_1]', category: 'hostname', count: 1 },
        ],
      },
      warnings: [],
    },
    triage: {
      run_id: 'sample-rf-3c09d2',
      selected_test_id: 's1-s2-t3',
      classification: 'TEST_SCRIPT_ISSUE',
      confidence: 'HIGH',
      headline: 'Ambiguous button selector violates Browser library strict mode (matched 2 Export buttons)',
      reasoning:
        'No application or API errors occurred. Robot Framework Browser library threw a strict mode violation because `button:has-text("Export")` matched both the main toolbar button and a newly added drawer button.',
      root_cause_hypothesis:
        'The keyword `Export Invoices CSV` relies on an unscoped text selector (`button:has-text("Export")`) rather than scoping to the invoice toolbar container or accessible test ID.',
      suggested_next_steps: [
        'Scope the Robot Framework locator to the invoice toolbar region or `data-testid`.',
        'Re-run suite `Suites.Billing.Invoice Export` locally to confirm single-element resolution.',
        'Do not file an application bug unless duplicate visible Export buttons are unintended UX.',
      ],
      ticket_draft: null,
      fix_suggestion: {
        summary:
          'Scope the `Click` keyword locator inside `Export Invoices CSV` to the toolbar region or visible `data-testid="invoice-export-btn"` so Playwright/Browser strict mode resolves deterministically to a single button.',
        probable_location: 'resources/billing/invoices.resource \u2014 Keyword: Export Invoices CSV',
        code_language: 'robotframework',
        code_patch: `Export Invoices CSV
    [Documentation]    Triggers CSV export from the primary invoice toolbar.
    Click    [data-testid="invoice-toolbar"] >> role=button[name="Export CSV"]
    Wait For Elements State    text=Download started    visible    timeout=10s`,
        verification_steps: [
          'Run `robot --test "Finance Admin Can Export Monthly Invoices CSV" suites/billing/` locally.',
          'Verify strict mode resolves exactly 1 matching button on desktop and narrow viewports.',
        ],
      },
      evidence: {
        framework: 'robot',
        test_name: 'Finance Admin Can Export Monthly Invoices CSV',
        failed_step: 'Browser.Click    button:has-text("Export")',
        error_message:
          'Error: locator.click: Error: strict mode violation: locator(\'button:has-text("Export")\') resolved to 2 elements:\n  1) <button data-testid="invoice-export-btn">Export CSV</button>\n  2) <button class="drawer-action">Export</button>',
        stack_or_keyword_trace: `Suite: Suites.Billing.Invoice Export
  Test: Finance Admin Can Export Monthly Invoices CSV
    Keyword: Login As Finance Admin [PASS \u00b7 1.92s]
    Keyword: Open Monthly Invoices Table [PASS \u00b7 1.44s]
    Keyword: Export Invoices CSV [FAIL \u00b7 0.82s]
      -> Browser.Click  button:has-text("Export") [FAIL]
         strict mode violation: resolved to 2 elements`,
        timeline_steps: [
          { index: 1, timestamp: '00:00.000', action: 'Login As Finance Admin ([EMAIL_1])', status: 'ok', duration_ms: 1920 },
          { index: 2, timestamp: '00:01.920', action: 'Open Monthly Invoices Table', status: 'ok', duration_ms: 1440 },
          { index: 3, timestamp: '00:03.360', action: 'Browser.Click  button:has-text("Export")', status: 'fail', duration_ms: 820, detail: 'Strict mode violation: matched 2 elements' },
        ],
        network_failures: [],
        console_errors: [],
        screenshots_sent_to_llm: false,
        attached_screenshots: [],
      },
      redaction_report: {
        total_redactions: 4,
        categories: {
          email: 2,
          api_key: 1,
          hostname: 1,
        },
        sample_replacements: [
          { token: '[EMAIL_1]', category: 'email', count: 2 },
          { token: '[API_KEY_1]', category: 'api_key', count: 1 },
          { token: '[HOST_1]', category: 'hostname', count: 1 },
        ],
      },
      llm_metadata: {
        provider: 'Sample Fixture (Offline Preview)',
        model: 'local-fixture',
        elapsed_ms: 0,
      },
    },
  },
};