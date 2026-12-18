import { NextRequest, NextResponse } from "next/server";

export const COOKIE_NAME = "achadinhos_admin_token";

function getSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET não configurada no ambiente.");
  }
  return secret;
}

/** Edge + Node compatible constant-time string comparison */
function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bytesA = enc.encode(a);
  const bytesB = enc.encode(b);
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

/** Computes a SHA-256 HMAC signature using Web Crypto API (Edge and Node compatible) */
async function computeHash(data: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const keyData = enc.encode(secret);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(data));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Generates a signed session token valid for 7 days */
export async function createSessionToken(nowMs: number = Date.now()): Promise<string> {
  const secret = getSecret();
  const payload = `admin_${nowMs}`;
  const sig = await computeHash(payload, secret);
  return `${payload}.${sig}`;
}

/** Verifies that a session token is valid and not expired (7 days) */
export async function verifySessionToken(
  token: string | null | undefined,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [payload, sig] = parts;
  if (!payload.startsWith("admin_") || !sig) return false;

  const secret = getSecret();
  const expectedSig = await computeHash(payload, secret);

  if (!constantTimeEqual(sig, expectedSig)) return false;

  const timeStr = payload.slice("admin_".length);
  if (!/^\d+$/.test(timeStr)) return false;
  const time = Number(timeStr);
  if (!Number.isFinite(time)) return false;

  // 7 dias de validade (e rejeita timestamps no futuro distante)
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
  const ageMs = nowMs - time;
  if (ageMs < -60_000 || ageMs > maxAgeMs) return false;

  return true;
}

/** Validates the admin password using constant-time comparison (fail-closed if env unset) */
export function verifyAdminPassword(password: string): boolean {
  const adminPass = process.env.ADMIN_PASSWORD;
  if (!adminPass || !password) return false;
  return constantTimeEqual(password, adminPass);
}

/** Defense-in-depth auth guard for /api/admin/* route handlers */
export async function requireAdmin(req: NextRequest): Promise<NextResponse | null> {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json(
      { success: false, error: "Acesso não autorizado. Autentique-se em /login." },
      { status: 401 }
    );
  }

  try {
    const isValid = await verifySessionToken(token);
    if (!isValid) {
      return NextResponse.json(
        { success: false, error: "Sessão inválida ou expirada. Autentique-se em /login." },
        { status: 401 }
      );
    }
    return null;
  } catch (err) {
    console.error("Erro ao verificar sessão admin:", err);
    return NextResponse.json(
      { success: false, error: "Erro de configuração de autenticação no servidor." },
      { status: 500 }
    );
  }
}
