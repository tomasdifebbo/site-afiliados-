import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "fs";
import os from "os";
import path from "path";

export const ALLOWED_VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv"]);
export const MAX_VIDEO_SIZE_BYTES = 300 * 1024 * 1024;

export interface DownloadVideoEntry {
  fileName: string;
  fullPath: string;
  sizeBytes: number;
  modifiedAt: string;
  mtimeMs: number;
}

export interface ImportedDownloadVideo {
  videoUrl: string;
  fileName: string;
  sizeBytes: number;
  modifiedAt: string;
}

export function resolveDownloadsDir(): string {
  const custom = process.env.VIDEO_DOWNLOADS_DIR?.trim();
  return custom ? path.resolve(custom) : path.join(os.homedir(), "Downloads");
}

function sanitizeFileName(rawName: string): string {
  const clean = rawName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "video.mp4";
}

function hasAllowedVideoExtension(fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase();
  return ALLOWED_VIDEO_EXTENSIONS.has(ext);
}

export function listRecentDownloadVideos(
  downloadsDir: string,
  options?: { maxAgeMinutes?: number; limit?: number; nowMs?: number }
): DownloadVideoEntry[] {
  if (!existsSync(downloadsDir)) {
    return [];
  }

  const maxAgeMinutes = Math.min(1440, Math.max(1, options?.maxAgeMinutes ?? 120));
  const limit = Math.min(20, Math.max(1, options?.limit ?? 5));
  const nowMs = options?.nowMs ?? Date.now();
  const cutoffMs = nowMs - maxAgeMinutes * 60_000;

  const entries = readdirSync(downloadsDir, { withFileTypes: true });
  const results: DownloadVideoEntry[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!hasAllowedVideoExtension(entry.name)) continue;

    const fullPath = path.join(downloadsDir, entry.name);
    let stats;
    try {
      stats = statSync(fullPath);
    } catch {
      continue;
    }

    if (!stats.isFile()) continue;
    if (stats.size <= 0 || stats.size > MAX_VIDEO_SIZE_BYTES) continue;
    if (stats.mtimeMs < cutoffMs) continue;

    results.push({
      fileName: entry.name,
      fullPath,
      sizeBytes: stats.size,
      modifiedAt: stats.mtime.toISOString(),
      mtimeMs: stats.mtimeMs,
    });
  }

  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return results.slice(0, limit);
}

export function importDownloadVideoToUploads(params: {
  downloadsDir: string;
  uploadDir: string;
  fileName?: string | null;
  maxAgeMinutes?: number;
  nowMs?: number;
}): ImportedDownloadVideo {
  const { downloadsDir, uploadDir, fileName, maxAgeMinutes = 120, nowMs = Date.now() } = params;

  let chosen: DownloadVideoEntry | null = null;

  if (fileName && fileName.trim()) {
    const requested = fileName.trim();
    if (
      path.basename(requested) !== requested ||
      requested.includes("/") ||
      requested.includes("\\") ||
      requested.includes("..")
    ) {
      throw new Error("Nome de arquivo inválido.");
    }
    if (!hasAllowedVideoExtension(requested)) {
      throw new Error("Extensão de vídeo não permitida. Use MP4, WebM, MOV ou MKV.");
    }
    const candidatePath = path.resolve(downloadsDir, requested);
    const resolvedDir = path.resolve(downloadsDir);
    if (!candidatePath.startsWith(resolvedDir + path.sep) || !existsSync(candidatePath)) {
      throw new Error("Arquivo de vídeo não encontrado na pasta Downloads.");
    }
    const stats = statSync(candidatePath);
    if (!stats.isFile() || stats.size <= 0 || stats.size > MAX_VIDEO_SIZE_BYTES) {
      throw new Error("Arquivo de vídeo inválido ou acima do limite permitido (300 MB).");
    }
    chosen = {
      fileName: requested,
      fullPath: candidatePath,
      sizeBytes: stats.size,
      modifiedAt: stats.mtime.toISOString(),
      mtimeMs: stats.mtimeMs,
    };
  } else {
    const recent = listRecentDownloadVideos(downloadsDir, { maxAgeMinutes, limit: 1, nowMs });
    chosen = recent[0] ?? null;
  }

  if (!chosen) {
    throw new Error(
      `Nenhum vídeo recente (.mp4, .webm, .mov ou .mkv) encontrado nos Downloads nos últimos ${Math.min(1440, Math.max(1, maxAgeMinutes))} minutos. Clique em "Transferir" no player da Shopee e tente novamente.`
    );
  }

  if (!existsSync(uploadDir)) {
    mkdirSync(uploadDir, { recursive: true });
  }

  const cleanName = sanitizeFileName(chosen.fileName);
  const uniqueFileName = `download-${nowMs}-${cleanName}`;
  const destPath = path.join(uploadDir, uniqueFileName);

  copyFileSync(chosen.fullPath, destPath);

  return {
    videoUrl: `/uploads/videos/${uniqueFileName}`,
    fileName: chosen.fileName,
    sizeBytes: chosen.sizeBytes,
    modifiedAt: chosen.modifiedAt,
  };
}
