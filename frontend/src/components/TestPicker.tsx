import { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import type { FailedTestCase } from '../types/triage';
import { formatDuration, formatFramework } from '../utils/formatters';

interface TestPickerProps {
  failedTests: FailedTestCase[];
  selectedTestId: string | null;
  onSelectTest: (testId: string) => void;
  hasRunLoaded: boolean;
}

export function TestPicker({
  failedTests,
  selectedTestId,
  onSelectTest,
  hasRunLoaded,
}: TestPickerProps) {
  const [query, setQuery] = useState('');

  const filteredTests = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return failedTests;
    return failedTests.filter(
      (t) =>
        t.name.toLowerCase().includes(trimmed) ||
        (t.suite ?? '').toLowerCase().includes(trimmed) ||
        t.error_preview.toLowerCase().includes(trimmed),
    );
  }, [failedTests, query]);

  if (!hasRunLoaded) {
    return null;
  }

  return (
    <section aria-labelledby="test-picker-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="test-picker-heading" className="text-sm font-semibold text-slate-900">
          Failed Test Picker
        </h2>
        <span className="text-xs text-slate-500 tabular-nums">
          {failedTests.length === 0
            ? 'Direct artifact mode'
            : `${failedTests.length} failed ${failedTests.length === 1 ? 'case' : 'cases'}`}
        </span>
      </div>

      {failedTests.length === 0 ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
          No individual failed test cases were parsed from a trace or XML report. Triage will
          analyze the uploaded logs, screenshots, and your consultant notes directly.
        </p>
      ) : (
        <>
          {failedTests.length > 3 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter failed tests or errors..."
                className="w-full rounded-md border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          )}

          <div
            role="radiogroup"
            aria-label="Select a failed test case to triage"
            className="max-h-72 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white"
          >
            {filteredTests.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                No failed tests match &quot;{query}&quot;.
              </div>
            ) : (
              filteredTests.map((test) => {
                const isSelected = test.test_id === selectedTestId;
                return (
                  <button
                    key={test.test_id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onSelectTest(test.test_id)}
                    className={`flex w-full items-start gap-3 px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'bg-blue-50/70 text-slate-900'
                        : 'bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isSelected
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                      aria-hidden="true"
                    >
                      {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold leading-snug text-slate-900">
                        {test.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 tabular-nums">
                        <span>{formatFramework(test.framework)}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span className="font-medium text-red-700">{test.status}</span>
                        {test.duration_ms !== null && test.duration_ms !== undefined && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span>{formatDuration(test.duration_ms)}</span>
                          </>
                        )}
                        {test.failed_requests_count ? (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span>{test.failed_requests_count} HTTP err</span>
                          </>
                        ) : null}
                        {test.screenshot_count > 0 && (
                          <>
                            <span aria-hidden="true">&middot;</span>
                            <span>
                              {test.screenshot_count}{' '}
                              {test.screenshot_count === 1 ? 'screenshot' : 'screenshots'}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="mt-1.5 truncate font-mono text-[11px] text-slate-600">
                        {test.error_preview}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </>
      )}
    </section>
  );
}