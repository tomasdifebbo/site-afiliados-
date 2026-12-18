import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { importDownloadVideoToUploads, listRecentDownloadVideos } from "../localDownloadsVideo";

describe("localDownloadsVideo", () => {
  let tmpRoot: string;
  let downloadsDir: string;
  let uploadDir: string;

  beforeEach(() => {
    tmpRoot = mkdtempSync(path.join(os.tmpdir(), "achadinhos-dl-test-"));
    downloadsDir = path.join(tmpRoot, "downloads");
    uploadDir = path.join(tmpRoot, "uploads");
    mkdirSync(downloadsDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("lists newest allowed video files and ignores non-videos or old files", () => {
    const now = Date.now();
    const olderVid = path.join(downloadsDir, "antigo.mp4");
    const newerVid = path.join(downloadsDir, "Pistola Bolhas.MP4");
    const expiredVid = path.join(downloadsDir, "expirado.mp4");
    const textFile = path.join(downloadsDir, "notas.txt");
    const imgFile = path.join(downloadsDir, "foto.png");
    const emptyVid = path.join(downloadsDir, "vazio.mp4");

    writeFileSync(olderVid, "old-video-bytes");
    writeFileSync(newerVid, "new-video-bytes");
    writeFileSync(expiredVid, "expired-video-bytes");
    writeFileSync(textFile, "hello");
    writeFileSync(imgFile, "png");
    writeFileSync(emptyVid, "");

    utimesSync(olderVid, new Date(now - 30 * 60_000), new Date(now - 30 * 60_000));
    utimesSync(newerVid, new Date(now - 2 * 60_000), new Date(now - 2 * 60_000));
    utimesSync(expiredVid, new Date(now - 300 * 60_000), new Date(now - 300 * 60_000));

    const list = listRecentDownloadVideos(downloadsDir, { maxAgeMinutes: 120, nowMs: now });
    expect(list.map((f) => f.fileName)).toEqual(["Pistola Bolhas.MP4", "antigo.mp4"]);
  });

  it("imports latest video into uploads without deleting original", () => {
    const now = 1_797_473_500_000;
    const src = path.join(downloadsDir, "video-produto.mp4");
    writeFileSync(src, "mp4-binary-payload");
    utimesSync(src, new Date(now - 10_000), new Date(now - 10_000));

    const imported = importDownloadVideoToUploads({
      downloadsDir,
      uploadDir,
      maxAgeMinutes: 120,
      nowMs: now,
    });

    expect(imported.fileName).toBe("video-produto.mp4");
    expect(imported.videoUrl).toBe(`/uploads/videos/download-${now}-video-produto.mp4`);
    expect(imported.sizeBytes).toBe("mp4-binary-payload".length);

    const dest = path.join(uploadDir, `download-${now}-video-produto.mp4`);
    expect(existsSync(dest)).toBe(true);
    expect(readFileSync(dest, "utf-8")).toBe("mp4-binary-payload");
    expect(existsSync(src)).toBe(true);
  });

  it("blocks path traversal and invalid extensions", () => {
    const exePath = path.join(downloadsDir, "malware.exe");
    writeFileSync(exePath, "nope");

    expect(() =>
      importDownloadVideoToUploads({ downloadsDir, uploadDir, fileName: "../secret.mp4" })
    ).toThrow(/inválid/i);

    expect(() =>
      importDownloadVideoToUploads({ downloadsDir, uploadDir, fileName: "sub\\video.mp4" })
    ).toThrow(/inválid/i);

    expect(() =>
      importDownloadVideoToUploads({ downloadsDir, uploadDir, fileName: "malware.exe" })
    ).toThrow(/Extensão/i);
  });
});
