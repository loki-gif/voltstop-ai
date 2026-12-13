import type { Session } from "./index";

type Vault = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};
let vault: Vault | undefined;
export function useNativeVault(storage: Vault) {
  vault = storage;
}
export function secureBase(base: string) {
  return (
    base.startsWith("https://") ||
    /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)
  );
}
export async function authHeaders(base: string, token: string, write: boolean) {
  const headers: Record<string, string> = {};
  if (token && !token.startsWith("cookie:"))
    headers.Authorization = "Bearer " + token;
  if (vault) headers["X-Volt-Client"] = "native";
  else if (!token || token.startsWith("cookie:")) {
    if (token) headers["X-Volt-Session"] = token.slice(7);
    if (write) {
      const r = await fetch(base + "/api/v1/auth/csrf");
      if (!r.ok) throw Error("Session unavailable");
      headers["X-CSRF"] = (await r.json()).csrf;
    }
  }
  return headers;
}
export async function account(
  base: string,
  path: string,
  body?: unknown,
  token = "",
  key?: string,
) {
  if (!secureBase(base)) throw Error("Secure connection required");
  const storageKey =
    "volt.refresh." +
    Array.from(base, (ch) => ch.charCodeAt(0).toString(16)).join(".");
  const headers = await authHeaders(base, token, body !== undefined);
  if (vault && (path === "/auth/refresh" || path === "/auth/logout")) {
    const saved = await vault.getItemAsync(storageKey);
    if (!saved && path === "/auth/refresh") throw Error("No saved session");
    if (saved) headers["X-Refresh"] = saved;
  }
  if (key) headers["Idempotency-Key"] = key;
  const res = await fetch(base + "/api/v1" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "Too many attempts. Try again in a minute."
        : res.status === 422
          ? "Check the email and use a password of 12–128 characters."
          : "Request declined. Check your details or sign in again.",
    );
  const data = await res.json();
  if (vault && data.refresh) await vault.setItemAsync(storageKey, data.refresh);
  if (vault && path === "/auth/logout") await vault.deleteItemAsync(storageKey);
  return data;
}
export async function authenticate(
  base: string,
  action: string,
  body: unknown = {},
  token = "",
): Promise<Session> {
  const data = await account(base, "/auth/" + action, body, token);
  return {
    identity: data.user,
    token: data.access || "cookie:" + data.sid,
    sid: data.sid,
    role: data.role,
    name: data.display_name,
    scope: data.scope,
  };
}
