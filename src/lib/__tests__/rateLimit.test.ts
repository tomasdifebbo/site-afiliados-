import { describe, it, expect, beforeEach } from "vitest";
import { checkRateLimit, resetRateLimitStore } from "@/lib/rateLimit";

describe("rateLimit", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("allows requests up to the limit and blocks subsequent ones", () => {
    const now = 1_700_000_000_000;
    const key = "login:127.0.0.1";

    for (let i = 0; i < 3; i++) {
      const res = checkRateLimit(key, 3, 60_000, now + i * 100);
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(2 - i);
    }

    const blocked = checkRateLimit(key, 3, 60_000, now + 500);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("resets quota after the window expires", () => {
    const now = 1_700_000_000_000;
    const key = "login:10.0.0.1";

    expect(checkRateLimit(key, 1, 10_000, now).allowed).toBe(true);
    expect(checkRateLimit(key, 1, 10_000, now + 5_000).allowed).toBe(false);
    expect(checkRateLimit(key, 1, 10_000, now + 10_001).allowed).toBe(true);
  });

  it("tracks separate keys independently", () => {
    const now = 1_700_000_000_000;
    expect(checkRateLimit("login:ip-a", 1, 60_000, now).allowed).toBe(true);
    expect(checkRateLimit("login:ip-a", 1, 60_000, now).allowed).toBe(false);
    expect(checkRateLimit("login:ip-b", 1, 60_000, now).allowed).toBe(true);
  });
});
