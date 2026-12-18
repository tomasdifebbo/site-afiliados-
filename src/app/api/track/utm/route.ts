import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimit";
import { normalizeUtmBucket, recordUtmEvent } from "@/lib/utmTracking";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "anon";
    const rate = checkRateLimit(`track-utm:${ip}`, 12, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ success: true, throttled: true });
    }

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
    }

    const bucket = normalizeUtmBucket(
      typeof body?.utmSource === "string" ? body.utmSource : null,
      req.headers.get("referer")
    );
    const label = typeof body?.path === "string" ? body.path.slice(0, 80) : "/";

    await recordUtmEvent({
      source: bucket,
      type: "visit",
      label,
    });

    return NextResponse.json({ success: true, source: bucket });
  } catch (err: any) {
    console.warn("[api/track/utm] error:", err?.message);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
