import type {
  ClientTemplate,
  HealthResponse,
  TriageRequest,
  TriageResponse,
  UploadInspectResponse,
} from '../types/triage';

const STORAGE_KEY = 'qa_triage_api_base_url';

const ENV_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'http://127.0.0.1:8000';

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function loadInitialBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizeBaseUrl(saved);
    }
  } catch {
    // Ignore storage access errors
  }
  return normalizeBaseUrl(ENV_BASE_URL);
}

let activeBaseUrl = loadInitialBaseUrl();
let detectedApiPrefix: '/api' | '' = '/api';

export function getApiBaseUrl(): string {
  return activeBaseUrl;
}

export function setApiBaseUrl(nextUrl: string): string {
  const normalized = normalizeBaseUrl(nextUrl || ENV_BASE_URL);
  activeBaseUrl = normalized;
  detectedApiPrefix = '/api';
  try {
    window.localStorage.setItem(STORAGE_KEY, normalized);
  } catch {
    // Ignore storage errors
  }
  return activeBaseUrl;
}

export class ApiError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;
  readonly detail?: string;

  constructor(
    message: string,
    options: { status?: number; isNetworkError?: boolean; detail?: string } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? 0;
    this.isNetworkError = options.isNetworkError ?? false;
    this.detail = options.detail;
  }
}

async function parseErrorDetail(response: Response): Promise<string> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const payload = (await response.json()) as {
        detail?: string | Array<{ msg?: string; loc?: Array<string | number> }>;
        message?: string;
      };
      if (typeof payload.detail === 'string') {
        return payload.detail;
      }
      if (Array.isArray(payload.detail)) {
        return payload.detail
          .map((item) => {
            const path = item.loc ? item.loc.join('.') : '';
            return path ? `${path}: ${item.msg ?? 'Invalid value'}` : item.msg ?? 'Invalid value';
          })
          .join('; ');
      }
      if (typeof payload.message === 'string') {
        return payload.message;
      }
    } catch {
      // Fall through
    }
  }
  try {
    const text = await response.text();
    if (text.trim()) {
      return text.trim().slice(0, 300);
    }
  } catch {
    // Ignore
  }
  return response.statusText || `HTTP ${response.status}`;
}

async function requestJsonAt<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const url = `${baseUrl}${path}`;
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError(
      `Could not reach the FastAPI backend at ${baseUrl}. Check that Uvicorn is running and CORS allows ${window.location.origin}.`,
      { isNetworkError: true },
    );
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(detail, {
      status: response.status,
      detail,
      isNetworkError: false,
    });
  }

  return (await response.json()) as T;
}

async function requestWithPrefixFallback<T>(
  suffixPath: string,
  init?: RequestInit,
): Promise<T> {
  const primaryPath = `${detectedApiPrefix}${suffixPath}`;
  try {
    return await requestJsonAt<T>(activeBaseUrl, primaryPath, init);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      const altPrefix: '/api' | '' = detectedApiPrefix === '/api' ? '' : '/api';
      const altResult = await requestJsonAt<T>(
        activeBaseUrl,
        `${altPrefix}${suffixPath}`,
        init,
      );
      detectedApiPrefix = altPrefix;
      return altResult;
    }
    throw err;
  }
}

export async function checkBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  try {
    return await requestJsonAt<HealthResponse>(activeBaseUrl, '/health', {
      method: 'GET',
      signal,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return requestJsonAt<HealthResponse>(activeBaseUrl, '/api/health', {
        method: 'GET',
        signal,
      });
    }
    throw err;
  }
}

export async function fetchTemplates(signal?: AbortSignal): Promise<ClientTemplate[]> {
  const parsePayload = (
    data: ClientTemplate[] | { templates: ClientTemplate[] },
  ): ClientTemplate[] => (Array.isArray(data) ? data : data.templates ?? []);

  try {
    const data = await requestWithPrefixFallback<
      ClientTemplate[] | { templates: ClientTemplate[] }
    >('/templates', { method: 'GET', signal });
    return parsePayload(data);
  } catch (err) {
    if (err instanceof ApiError && err.isNetworkError) {
      const sibling = activeBaseUrl.includes('127.0.0.1')
        ? activeBaseUrl.replace('127.0.0.1', 'localhost')
        : activeBaseUrl.includes('localhost')
          ? activeBaseUrl.replace('localhost', '127.0.0.1')
          : null;

      if (sibling) {
        try {
          const data = await requestJsonAt<
            ClientTemplate[] | { templates: ClientTemplate[] }
          >(sibling, `${detectedApiPrefix}/templates`, { method: 'GET', signal });
          setApiBaseUrl(sibling);
          return parsePayload(data);
        } catch (siblingErr) {
          if (siblingErr instanceof ApiError && siblingErr.status === 404) {
            const altPrefix: '/api' | '' = detectedApiPrefix === '/api' ? '' : '/api';
            const data = await requestJsonAt<
              ClientTemplate[] | { templates: ClientTemplate[] }
            >(sibling, `${altPrefix}/templates`, { method: 'GET', signal });
            setApiBaseUrl(sibling);
            detectedApiPrefix = altPrefix;
            return parsePayload(data);
          }
        }
      }
    }
    throw err;
  }
}

export async function inspectArtifacts(
  files: File[],
  extraRedactionTerms: string[] = [],
  templateId?: string,
  signal?: AbortSignal,
): Promise<UploadInspectResponse> {
  const buildFormData = () => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    if (templateId) {
      formData.append('template_id', templateId);
    }
    if (extraRedactionTerms.length > 0) {
      formData.append('extra_redaction_terms', JSON.stringify(extraRedactionTerms));
    }
    return formData;
  };

  try {
    return await requestJsonAt<UploadInspectResponse>(
      activeBaseUrl,
      `${detectedApiPrefix}/upload/inspect`,
      {
        method: 'POST',
        body: buildFormData(),
        signal,
      },
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      const altPrefix: '/api' | '' = detectedApiPrefix === '/api' ? '' : '/api';
      const result = await requestJsonAt<UploadInspectResponse>(
        activeBaseUrl,
        `${altPrefix}/upload/inspect`,
        {
          method: 'POST',
          body: buildFormData(),
          signal,
        },
      );
      detectedApiPrefix = altPrefix;
      return result;
    }
    throw err;
  }
}

export async function runTriage(
  payload: TriageRequest,
  signal?: AbortSignal,
): Promise<TriageResponse> {
  return requestWithPrefixFallback<TriageResponse>('/triage', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  });
}

export async function deleteRun(runId: string): Promise<{ deleted: boolean }> {
  return requestWithPrefixFallback<{ deleted: boolean }>(
    `/runs/${encodeURIComponent(runId)}`,
    { method: 'DELETE' },
  );
}

export function resolveArtifactUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('data:') ||
    pathOrUrl.startsWith('blob:')
  ) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${activeBaseUrl}${normalizedPath}`;
}