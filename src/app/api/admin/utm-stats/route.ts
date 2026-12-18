import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getUtmStats, resetUtmStats } from "@/lib/utmTracking";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const stats = await getUtmStats();
  return NextResponse.json({ success: true, stats });
}

export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const stats = await resetUtmStats();
  return NextResponse.json({ success: true, stats });
}
