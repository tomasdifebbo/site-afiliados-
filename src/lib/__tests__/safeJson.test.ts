import { describe, it, expect } from "vitest";
import { safeResponseJson } from "@/lib/safeJson";

describe("safeResponseJson", () => {
  it("parses valid JSON responses", async () => {
    const res = new Response(JSON.stringify({ ok: true, count: 3 }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
    const data = await safeResponseJson<{ ok: boolean; count: number }>(res);
    expect(data).toEqual({ ok: true, count: 3 });
  });

  it("throws session error when server returns HTML instead of JSON", async () => {
    const res = new Response("<!DOCTYPE html><html><body>Login</body></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    await expect(safeResponseJson(res)).rejects.toThrow(/Sessão expirada/);
  });

  it("throws generic invalid server response error on non-JSON text", async () => {
    const res = new Response("Internal Server Error", {
      status: 500,
      headers: { "content-type": "text/plain" },
    });
    await expect(safeResponseJson(res)).rejects.toThrow(/Resposta inválida do servidor \(HTTP 500\)/);
  });
});
