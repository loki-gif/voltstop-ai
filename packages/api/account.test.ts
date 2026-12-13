import { expect, it, vi } from "vitest";
import {
  authHeaders,
  account,
  authenticate,
  secureBase,
  useNativeVault,
} from "./account";

it("isolates web session hints and keeps mobile refresh material in the vault", async () => {
  expect(secureBase("http://192.168.1.20:8000")).toBe(false);
  const base = "https://example.invalid";
  expect(await authHeaders(base, "cookie:opaque-id", false)).toEqual({
    "X-Volt-Session": "opaque-id",
  });
  const stored = new Map<string, string>();
  useNativeVault({
    async getItemAsync(k) {
      return stored.get(k) ?? null;
    },
    async setItemAsync(k, v) {
      stored.set(k, v);
    },
    async deleteItemAsync(k) {
      stored.delete(k);
    },
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        user: "driver",
        sid: "one",
        access: "first",
        refresh: "older",
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        user: "driver",
        sid: "one",
        access: "second",
        refresh: "newer",
      }),
    )
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal("fetch", request);
  try {
    const session = await authenticate(base, "login");
    expect(session).not.toHaveProperty("refresh");
    expect([...stored.values()]).toEqual(["older"]);
    const restored = await authenticate(base, "refresh");
    expect(request.mock.calls[1][1].headers["X-Refresh"]).toBe("older");
    expect(restored.token).toBe("second");
    expect([...stored.values()]).toEqual(["newer"]);
    await account(base, "/auth/logout", {}, restored.token);
    expect(stored.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
