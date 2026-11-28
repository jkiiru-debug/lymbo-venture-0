let inMemoryStaffToken: string | null = null;
let inMemoryCustomerToken: string | null = null;

export function getStoredToken(): string | null {
  return inMemoryStaffToken;
}

export function setStoredToken(token: string | null): void {
  inMemoryStaffToken = token || null;
}

export function getStoredCustomerToken(): string | null {
  return inMemoryCustomerToken;
}

export function setStoredCustomerToken(token: string | null): void {
  inMemoryCustomerToken = token || null;
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const customerToken = getStoredCustomerToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (!headers.has('X-Requested-With')) headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (customerToken && !headers.has('x-customer-token')) {
    headers.set('x-customer-token', customerToken);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 204) {
    return null as T;
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || `HTTP ${res.status}` };
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed with HTTP ${res.status}`) as Error & {
      status?: number;
      data?: any;
    };
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data as T;
}
