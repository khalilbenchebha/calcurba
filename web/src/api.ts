import type {
  AdminOverview,
  AuthResponse,
  AuthTokenResponse,
  Payment,
  ResetTokenResponse,
  UserResponse,
} from "./types";

export const WORKSPACE_KEY = "calculatrice.workspace";
const AUTH_TOKEN_KEY = "calculatrice.auth.token";
const ADMIN_TOKEN_KEY = "calculatrice.admin.token";

export function getAuthToken(): string | null {
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  }
}

export function getAdminToken(): string | null {
  return window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string | null): void {
  if (token) {
    window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  } else {
    window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  }
}

export function getWorkspaceId(): string {
  const existing = window.localStorage.getItem(WORKSPACE_KEY);
  if (existing) {
    return existing;
  }
  const generated =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : `ws${Math.random().toString(36).slice(2)}`;
  window.localStorage.setItem(WORKSPACE_KEY, generated);
  return generated;
}

export async function apiRegister(
  email: string,
  password: string
): Promise<AuthResponse> {
  return apiFetch<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function apiLogin(email: string, password: string): Promise<AuthResponse> {
  return apiFetch<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function apiLogout(token: string): Promise<void> {
  await apiFetch<unknown>("/api/auth/logout", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function apiMe(token: string): Promise<UserResponse> {
  return apiFetch<UserResponse>("/api/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function apiForgotPassword(email: string): Promise<void> {
  await apiFetch<unknown>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function apiResetPassword(
  token: string,
  password: string
): Promise<void> {
  await apiFetch<unknown>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
}

export async function apiVerifyEmail(token: string): Promise<void> {
  await apiFetch<unknown>("/api/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

export async function apiChangePassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<AuthTokenResponse> {
  return apiFetch<AuthTokenResponse>("/api/auth/password", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
}

function headers(extra?: HeadersInit): Headers {
  const result = new Headers(extra);
  result.set("X-Workspace-Id", getWorkspaceId());
  const token = getAuthToken();
  if (token) {
    result.set("Authorization", `Bearer ${token}`);
  }
  return result;
}

export class ApiError extends Error {
  status: number;
  errors: { field: string; message: string }[];

  constructor(
    message: string,
    status: number,
    errors: { field: string; message: string }[] = []
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

async function perform<T>(path: string, init: RequestInit): Promise<T> {
  const requestHeaders = new Headers(init.headers);
  if (init.body && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }
  const response = await fetch(path, { ...init, headers: requestHeaders });
  if (!response.ok) {
    let message = `Erreur ${response.status}`;
    let errors: { field: string; message: string }[] = [];
    try {
      const payload = (await response.json()) as {
        detail?: unknown;
        errors?: { field: string; message: string }[];
      };
      if (typeof payload.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload.detail)) {
        const first = payload.detail[0] as { msg?: unknown } | undefined;
        if (first && typeof first.msg === "string") {
          message = first.msg;
        } else {
          message = "Requête invalide.";
        }
      }
      errors = Array.isArray(payload.errors) ? payload.errors : [];
    } catch {
      // Keep the HTTP status message.
    }
    throw new ApiError(message, response.status, errors);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  return perform<T>(path, { ...init, headers: headers(init.headers) });
}

export async function adminFetch<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const requestHeaders = new Headers(init.headers);
  requestHeaders.set("Authorization", `Bearer ${token}`);
  return perform<T>(path, { ...init, headers: requestHeaders });
}

export async function adminOverview(token: string): Promise<AdminOverview> {
  return adminFetch<AdminOverview>("/api/admin/overview", token);
}

export async function adminUsers(token: string): Promise<UserResponse[]> {
  return adminFetch<UserResponse[]>("/api/admin/users", token);
}

export async function adminSetPlan(
  token: string,
  userId: string,
  plan: "free" | "pro",
  planExpiresAt: string | null
): Promise<UserResponse> {
  return adminFetch<UserResponse>(`/api/admin/users/${userId}/plan`, token, {
    method: "PUT",
    body: JSON.stringify({ plan, plan_expires_at: planExpiresAt }),
  });
}

export interface AdminPaymentInput {
  amount_cents: number;
  currency?: string;
  period_start?: string | null;
  period_end: string | null;
  method?: string;
  reference?: string;
  note?: string;
  activate_pro?: boolean;
}

export async function adminCreatePayment(
  token: string,
  userId: string,
  payload: AdminPaymentInput
): Promise<Payment> {
  return adminFetch<Payment>(`/api/admin/users/${userId}/payments`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function adminPayments(
  token: string,
  userId: string
): Promise<Payment[]> {
  return adminFetch<Payment[]>(
    `/api/admin/users/${userId}/payments`,
    token
  );
}

export async function adminDeletePayment(
  token: string,
  paymentId: string
): Promise<void> {
  await adminFetch<unknown>(`/api/admin/payments/${paymentId}`, token, {
    method: "DELETE",
  });
}

export async function adminResetToken(
  token: string,
  userId: string
): Promise<ResetTokenResponse> {
  return adminFetch<ResetTokenResponse>(
    `/api/admin/users/${userId}/reset-token`,
    token,
    { method: "POST" }
  );
}

export async function downloadExport(
  path: string,
  filename: string
): Promise<void> {
  const response = await fetch(path, { headers: headers() });
  if (!response.ok) {
    throw new ApiError("Export indisponible.", response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
