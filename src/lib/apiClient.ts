import { auth } from './firebase.ts';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let sessionBearerToken: string | null = null;

export function setSessionBearerToken(token: string | null) {
  sessionBearerToken = token;
}

export function hasSessionBearerToken(): boolean {
  return Boolean(sessionBearerToken);
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (sessionBearerToken) {
    return sessionBearerToken;
  }
  const currentUser = auth.currentUser;
  if (currentUser) {
    return currentUser.getIdToken();
  }
  return null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { requireAuthToken?: boolean } = {},
): Promise<T> {
  const { requireAuthToken = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (!headers.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const token = await getActiveBearerToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (requireAuthToken) {
    throw new ApiError('يرجى تسجيل الدخول أولاً', 401);
  }

  const response = await fetch(path, { ...rest, headers });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const errMsg =
      typeof payload === 'object' && payload && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `HTTP ${response.status}`;
    throw new ApiError(errMsg, response.status, payload);
  }

  return payload as T;
}
