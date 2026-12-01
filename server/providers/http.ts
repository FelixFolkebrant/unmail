export class ProviderError extends Error {
  constructor(
    public status: number,
    message: string,
    public request?: string,
  ) {
    super(message);
  }
}
export async function providerResponse(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, signal: init.signal || AbortSignal.timeout(90_000) });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: { message?: string } | string;
      error_description?: string;
    };
    const message =
      typeof body.error === 'object' ? body.error?.message : body.error_description || body.error;
    const { origin, pathname } = new URL(url);
    throw new ProviderError(
      response.status,
      message || `Provider request failed (${response.status}).`,
      `${init.method || 'GET'} ${origin}${pathname}`,
    );
  }
  return response;
}
export async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await providerResponse(url, init);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
