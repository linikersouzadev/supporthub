const apiBaseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:3333').replace(/\/$/, '');

export interface ApiErrorBody {
  error?: { code?: string; message?: string; requestId?: string };
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal | undefined;
  workspaceId?: string | undefined;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (options.workspaceId) headers.set('x-workspace-id', options.workspaceId);
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
  };

  if (options.body !== undefined) {
    if (options.body instanceof FormData) init.body = options.body;
    else {
      headers.set('Content-Type', 'application/json');
      init.body = JSON.stringify(options.body);
    }
  }
  if (options.signal) init.signal = options.signal;

  const response = await fetch(`${apiBaseUrl}${path}`, init);
  if (!response.ok) {
    let body: ApiErrorBody = {};
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      // Keep a stable client-side fallback when a proxy/server returns a non-JSON error.
    }
    throw new ApiError(
      response.status,
      body.error?.code ?? 'HTTP_ERROR',
      body.error?.message ?? `A API respondeu com HTTP ${response.status}.`,
      body.error?.requestId,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface ApiHealthResponse {
  status: 'ok';
}

export function getApiHealth(signal?: AbortSignal): Promise<ApiHealthResponse> {
  return apiRequest<ApiHealthResponse>('/health', { signal });
}
