import { existsSync, readFileSync, writeFileSync, unlinkSync } from "fs";
import { join } from "path";
import { isSafeVideoFilename } from "./youtubeVideoConfig";
import type { CloudPublicationInfo, StoredVideoSidecar, VideoPostingKit } from "./videoPostingKit";

export function resolveLocalVideoDir(scope: "root" | "dark"): string {
  return scope === "dark"
    ? join(process.cwd(), "public", "videos", "dark")
    : join(process.cwd(), "public", "videos");
}

export function resolveSidecarPath(videoFilePath: string): string {
  return videoFilePath.replace(/\.(mp4|webm|mov)$/i, ".kit.json");
}

export function readVideoSidecar(videoFilePath: string): StoredVideoSidecar | null {
  const sidecarPath = resolveSidecarPath(videoFilePath);
  if (!existsSync(sidecarPath)) return null;
  try {
    const raw = readFileSync(sidecarPath, "utf-8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.postingKit) {
      return parsed as StoredVideoSidecar;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeVideoSidecar(videoFilePath: string, data: StoredVideoSidecar): boolean {
  if (process.env.VERCEL) return false;
  try {
    const sidecarPath = resolveSidecarPath(videoFilePath);
    writeFileSync(sidecarPath, JSON.stringify(data, null, 2), "utf-8");
    return true;
  } catch {
    return false;
  }
}

export function deleteVideoSidecar(videoFilePath: string): void {
  if (process.env.VERCEL) return;
  try {
    const sidecarPath = resolveSidecarPath(videoFilePath);
    if (existsSync(sidecarPath)) unlinkSync(sidecarPath);
  } catch {}
}

export function parseLibraryItemId(id: string): { scope: "root" | "dark" | "cloud"; filename: string } | null {
  const parts = String(id || "").split(":");
  if (parts.length !== 2) return null;
  const [scope, filename] = parts;
  if (scope === "cloud") {
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
    return { scope: "cloud", filename };
  }
  if ((scope !== "root" && scope !== "dark") || !isSafeVideoFilename(filename)) {
    return null;
  }
  return { scope, filename };
}

export function parseQualityAuditMeta(
  qualityAudit?: string | null
): { postingKit?: Partial<VideoPostingKit>; cloud?: CloudPublicationInfo | null } {
  if (!qualityAudit) return {};
  try {
    const parsed = JSON.parse(qualityAudit);
    if (parsed && typeof parsed === "object") {
      return {
        postingKit: parsed.postingKit,
        cloud: parsed.cloud || null,
      };
    }
  } catch {}
  return {};
}
