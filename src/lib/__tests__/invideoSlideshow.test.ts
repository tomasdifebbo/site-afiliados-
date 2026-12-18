import { describe, it, expect } from "vitest";
import {
  buildInvideoSlideshowScriptSource,
  extractExportDownloadUrl,
  extractFirstJsonObject,
  findUrlInJson,
  parseInvideoDeviceLoginPrompt,
  resolveInvideoBinary,
} from "../invideoSlideshow";

describe("invideoSlideshow", () => {
  it("parseInvideoDeviceLoginPrompt extracts device URL and code cleanly", () => {
    const prompt = "Open https://invideo.io/device and enter the code RLGV-WZZB. It expires in 10 minutes.";
    expect(parseInvideoDeviceLoginPrompt(prompt)).toEqual({
      url: "https://invideo.io/device",
      code: "RLGV-WZZB",
    });
    expect(parseInvideoDeviceLoginPrompt("random text")).toBeNull();
  });

  it("extractFirstJsonObject extracts JSON from noisy CLI output", () => {
    const raw = `Notice: syncing...\n{"url":"https://invideo.io/@irene/proj-1","status":"ok"}\nDone`;
    expect(extractFirstJsonObject(raw)).toEqual({
      url: "https://invideo.io/@irene/proj-1",
      status: "ok",
    });
    expect(extractFirstJsonObject("not json")).toBeNull();
  });

  it("findUrlInJson and extractExportDownloadUrl find project and mp4 download URLs", () => {
    const exportRead = {
      url: "https://invideo.io/@irene/proj/notebook/seq-1",
      status: "completed",
      media: {
        file: "https://cdn.invideo.io/exports/slides-render.mp4?token=abc",
      },
    };
    expect(findUrlInJson(exportRead, ["url"], /invideo\.io\//i)).toBe(
      "https://invideo.io/@irene/proj/notebook/seq-1"
    );
    expect(extractExportDownloadUrl(exportRead)).toBe(
      "https://cdn.invideo.io/exports/slides-render.mp4?token=abc"
    );
  });

  it("buildInvideoSlideshowScriptSource outputs valid @iv/edit Ken Burns and transition script", () => {
    const source = buildInvideoSlideshowScriptSource();
    expect(source).toContain('import edit, { seconds } from "@iv/edit"');
    expect(source).toContain('edit.bin.items().filter((item) => item.kind === "image")');
    expect(source).toContain('fit: "cover"');
    expect(source).toContain("clip.animate({ zoom:");
    expect(source).toContain("tl.addTransition(");
  });

  it("resolveInvideoBinary finds installed invideo CLI binary", () => {
    const resolved = resolveInvideoBinary();
    expect(resolved.command).toBeTruthy();
    expect(resolved.command.toLowerCase()).toContain("invideo");
  });
});
