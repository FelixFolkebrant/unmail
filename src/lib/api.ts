export class LoggedMailboxRequestError extends Error {
  constructor(
    message: string,
    readonly id: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) {
    const message = data.error || 'Request failed.';
    throw typeof data.mailboxErrorId === 'number'
      ? new LoggedMailboxRequestError(message, data.mailboxErrorId)
      : new Error(message);
  }
  return data as T;
}
