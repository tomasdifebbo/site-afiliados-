import { describe, it, expect } from "vitest";
import {
  parseCropDetectOutput,
  buildShortsCutPlan,
  buildFullScreenSegmentFilter,
  buildOriginalMetadataArgs,
} from "../../../scripts/shorts_editor.mjs";

describe("shorts_editor", () => {
  it("parseCropDetectOutput removes black pillarbox/letterbox bars using safe union bounds", () => {
    const stderr = [
      "[Parsed_cropdetect_0] x1:320 x2:959 y1:40 y2:679 w:640 h:640 x:320 y:40 pts:100 t:1.0 crop=640:640:320:40",
      "[Parsed_cropdetect_0] x1:300 x2:979 y1:20 y2:699 w:680 h:680 x:300 y:20 pts:200 t:2.0 crop=680:680:300:20",
    ].join("\n");

    expect(parseCropDetectOutput(stderr, 1280, 720)).toEqual({
      w: 680,
      h: 680,
      x: 300,
      y: 20,
    });

    // Returns null when video already fills the frame cleanly
    expect(
      parseCropDetectOutput("crop=1078:1918:0:0", 1080, 1920)
    ).toBeNull();
  });

  it("buildShortsCutPlan creates multiple non-linear jump cuts staying inside source bounds", () => {
    const longCuts = buildShortsCutPlan({ sourceDuration: 54, targetDuration: 19 });
    expect(longCuts).not.toBeNull();
    expect(longCuts!.length).toBeGreaterThanOrEqual(6);

    // Primeiro corte pula a capa estática, começa na ação (~28%) e é ágil (<= 1.8s) para retenção imediata
    expect(longCuts![0].sourceStart).toBeGreaterThan(5);
    expect(longCuts![0].zoom).toBeGreaterThan(1.05);
    expect(longCuts![0].outDuration).toBeLessThanOrEqual(1.8);

    for (const seg of longCuts!) {
      expect(seg.sourceStart).toBeGreaterThanOrEqual(0);
      expect(seg.sourceStart + seg.readDuration).toBeLessThanOrEqual(54);
    }

    const totalOut = longCuts!.reduce((acc: number, s: any) => acc + s.outDuration, 0);
    expect(totalOut).toBeGreaterThanOrEqual(19);
  });

  it("buildShortsCutPlan expands cut count cleanly for short source clips", () => {
    const shortCuts = buildShortsCutPlan({ sourceDuration: 3.0, targetDuration: 18 });
    expect(shortCuts).not.toBeNull();
    expect(shortCuts!.length).toBeGreaterThanOrEqual(7);
    for (const seg of shortCuts!) {
      expect(seg.sourceStart + seg.readDuration).toBeLessThanOrEqual(3.0);
    }
    const totalOut = shortCuts!.reduce((acc: number, s: any) => acc + s.outDuration, 0);
    expect(totalOut).toBeGreaterThanOrEqual(18);
  });

  it("buildFullScreenSegmentFilter produces 1080x1920 cover crop filter without blurred bars", () => {
    const filter = buildFullScreenSegmentFilter({
      inputIndex: 2,
      outLabel: "seg2",
      zoom: 1.24,
      cx: 0.5,
      cy: 0.58,
      speed: 0.97,
      preCrop: { w: 720, h: 720, x: 280, y: 0 },
    });

    expect(filter).toContain("[2:v]crop=720:720:280:0");
    expect(filter).toContain("force_original_aspect_ratio=increase");
    expect(filter).toContain("crop=1080:1920:(iw-1080)*0.50:(ih-1920)*0.58");
    expect(filter).toContain("setpts=(PTS-STARTPTS)/0.970");
    expect(filter).toContain("eq=contrast=1.05:saturation=1.10");
    expect(filter).not.toContain("boxblur");
    expect(filter).not.toContain("pad=");
    expect(filter.endsWith("[seg2]")).toBe(true);
  });

  it("buildOriginalMetadataArgs strips source metadata and writes fresh channel tags", () => {
    const args = buildOriginalMetadataArgs({
      title: "Carrinhos de Fricção",
      artist: "Achadinhos do Dia",
      nowIso: "2026-12-14T00:00:00.000Z",
      hasAudio: true,
    });

    expect(args).toContain("-map_metadata");
    expect(args).toContain("-1");
    expect(args).toContain("-map_chapters");
    expect(args).toContain("creation_time=2026-12-14T00:00:00.000Z");
    expect(args).toContain("artist=Achadinhos do Dia");
    expect(args).toContain("handler_name=SoundHandler");

    const silentArgs = buildOriginalMetadataArgs({ hasAudio: false });
    expect(silentArgs).not.toContain("handler_name=SoundHandler");
  });
});
