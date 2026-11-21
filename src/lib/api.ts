const ADMIN_TOKEN_KEY = 'pa_admin_token';
const PARTICIPANT_TOKEN_PREFIX = 'pa_participant_token_';

export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string | null): void {
  if (token) {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  }
}

export function getParticipantToken(gameCode: string): string | null {
  return localStorage.getItem(`${PARTICIPANT_TOKEN_PREFIX}${gameCode.trim().toUpperCase()}`);
}

export function setParticipantToken(gameCode: string, token: string | null): void {
  const key = `${PARTICIPANT_TOKEN_PREFIX}${gameCode.trim().toUpperCase()}`;
  if (token) {
    localStorage.setItem(key, token);
  } else {
    localStorage.removeItem(key);
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit & { adminAuth?: boolean; participantGameCode?: string } = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (options.adminAuth) {
    const token = getAdminToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  if (options.participantGameCode) {
    const pToken = getParticipantToken(options.participantGameCode);
    if (pToken) headers.set('x-participant-token', pToken);
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: unknown = {};
  let parsedJson = true;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    parsedJson = false;
    data = { error: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    const errMsg = (data as { error?: string })?.error || `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  if (!parsedJson) {
    throw new Error('Unexpected non-JSON response from server.');
  }

  return data as T;
}

export const api = {
  get: <T>(url: string, opts?: { adminAuth?: boolean; participantGameCode?: string }) =>
    requestJson<T>(url, { method: 'GET', ...opts }),

  post: <T>(
    url: string,
    body?: unknown,
    opts?: { adminAuth?: boolean; participantGameCode?: string }
  ) =>
    requestJson<T>(url, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
      ...opts,
    }),

  patch: <T>(
    url: string,
    body?: unknown,
    opts?: { adminAuth?: boolean; participantGameCode?: string }
  ) =>
    requestJson<T>(url, {
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
      ...opts,
    }),

  delete: <T>(url: string, opts?: { adminAuth?: boolean }) =>
    requestJson<T>(url, { method: 'DELETE', ...opts }),
};
