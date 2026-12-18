import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getInvideoAuthStatus, startInvideoDeviceLogin } from "@/lib/invideoSlideshow";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const status = await getInvideoAuthStatus();
  return NextResponse.json({
    success: true,
    ...status,
  });
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const res = await startInvideoDeviceLogin();
    return NextResponse.json({
      success: true,
      ...res,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Falha ao iniciar autenticação no invideo." },
      { status: 500 }
    );
  }
}
