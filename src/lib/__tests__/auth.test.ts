import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import {
  COOKIE_NAME,
  createSessionToken,
  verifySessionToken,
  verifyAdminPassword,
  requireAdmin,
} from "@/lib/auth";

describe("auth", () => {
  const originalSecret = process.env.ADMIN_SESSION_SECRET;
  const originalPassword = process.env.ADMIN_PASSWORD;

  beforeEach(() => {
    process.env.ADMIN_SESSION_SECRET = "test_secret_key_for_vitest_suite_12345";
    process.env.ADMIN_PASSWORD = "SuperStrongPassword!2026";
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = originalSecret;

    if (originalPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = originalPassword;
  });

  it("creates and verifies a valid session token", async () => {
    const now = 1_700_000_000_000;
    const token = await createSessionToken(now);
    expect(token).toMatch(/^admin_\d+\.[a-f0-9]{64}$/);
    expect(await verifySessionToken(token, now + 1000)).toBe(true);
  });

  it("rejects a tampered signature", async () => {
    const now = 1_700_000_000_000;
    const token = await createSessionToken(now);
    const [payload, sig] = token.split(".");
    const tamperedSig = (sig[0] === "a" ? "b" : "a") + sig.slice(1);
    expect(await verifySessionToken(`${payload}.${tamperedSig}`, now)).toBe(false);
  });

  it("rejects an expired token (> 7 days)", async () => {
    const now = 1_700_000_000_000;
    const token = await createSessionToken(now);
    const eightDaysLater = now + 8 * 24 * 60 * 60 * 1000;
    expect(await verifySessionToken(token, eightDaysLater)).toBe(false);
  });

  it("rejects null, empty, or malformed tokens", async () => {
    expect(await verifySessionToken(null)).toBe(false);
    expect(await verifySessionToken(undefined)).toBe(false);
    expect(await verifySessionToken("")).toBe(false);
    expect(await verifySessionToken("not-a-valid-token")).toBe(false);
    expect(await verifySessionToken("user_12345.deadbeef")).toBe(false);
  });

  it("fails closed when ADMIN_SESSION_SECRET is missing", async () => {
    delete process.env.ADMIN_SESSION_SECRET;
    await expect(createSessionToken()).rejects.toThrow(/ADMIN_SESSION_SECRET/);
    await expect(verifySessionToken("admin_123.abc")).rejects.toThrow(/ADMIN_SESSION_SECRET/);
  });

  it("verifies admin password and fails closed when env var is missing", () => {
    expect(verifyAdminPassword("SuperStrongPassword!2026")).toBe(true);
    expect(verifyAdminPassword("wrong-password")).toBe(false);
    expect(verifyAdminPassword("admin")).toBe(false);

    delete process.env.ADMIN_PASSWORD;
    expect(verifyAdminPassword("admin")).toBe(false);
    expect(verifyAdminPassword("SuperStrongPassword!2026")).toBe(false);
  });

  it("requireAdmin returns 401 without cookie and null with valid cookie", async () => {
    const unauthReq = new NextRequest("http://localhost:3000/api/admin/import");
    const unauthRes = await requireAdmin(unauthReq);
    expect(unauthRes?.status).toBe(401);

    const token = await createSessionToken();
    const authReq = new NextRequest("http://localhost:3000/api/admin/import", {
      headers: { cookie: `${COOKIE_NAME}=${token}` },
    });
    const authRes = await requireAdmin(authReq);
    expect(authRes).toBeNull();
  });
});
