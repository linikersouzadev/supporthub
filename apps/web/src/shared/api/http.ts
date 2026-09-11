const apiBaseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:3333').replace(/\/$/, '');

export interface ApiHealthResponse {
  status: 'ok';
}

export async function getApiHealth(signal?: AbortSignal): Promise<ApiHealthResponse> {
  const response = await fetch(`${apiBaseUrl}/health`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal: signal ?? null,
  });

  if (!response.ok) {
    throw new Error(`Health check returned HTTP ${response.status}.`);
  }

  return (await response.json()) as ApiHealthResponse;
}
