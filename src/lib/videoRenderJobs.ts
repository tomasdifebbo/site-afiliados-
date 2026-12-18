import crypto from "crypto";
import type { VideoChapter } from "./youtubeVideoConfig";

export type RenderJobStatus = "running" | "done" | "error" | "cancelled";

export interface RenderJobResult {
  success: boolean;
  videoUrl: string;
  filename: string;
  thumbnailUrl?: string | null;
  thumbnailFilename?: string | null;
  chapters?: VideoChapter[];
  totalDurationFormatted?: string | null;
  voiceEngine?: string | null;
  productCount: number;
  categoria: string;
  cloudPublished?: boolean;
  cloudDownloadUrl?: string | null;
}

export interface RenderJobState {
  jobId: string;
  status: RenderJobStatus;
  percent: number;
  stage: string;
  categoria: string;
  productCount: number;
  logs: string[];
  startedAt: string;
  finishedAt?: string;
  result?: RenderJobResult;
  error?: string;
}

interface InternalJobEntry {
  state: RenderJobState;
  onCancel?: () => void;
}

const MAX_STORED_JOBS = 25;
const MAX_LOGS_PER_JOB = 60;

const globalStore = globalThis as unknown as {
  __achadinhosRenderJobs?: Map<string, InternalJobEntry>;
};

function getJobMap(): Map<string, InternalJobEntry> {
  if (!globalStore.__achadinhosRenderJobs) {
    globalStore.__achadinhosRenderJobs = new Map();
  }
  return globalStore.__achadinhosRenderJobs;
}

function pruneOldJobs(map: Map<string, InternalJobEntry>): void {
  if (map.size <= MAX_STORED_JOBS) return;
  const entries = [...map.entries()];
  for (const [id, entry] of entries) {
    if (map.size <= MAX_STORED_JOBS) break;
    if (entry.state.status !== "running") {
      map.delete(id);
    }
  }
}

export function parseProgressMarker(line: string): { percent: number; stage: string } | null {
  const m = line.match(/\[PROGRESS\]\s*(\d{1,3})\s*\|\s*(.+)$/);
  if (!m) return null;
  const percent = Math.min(100, Math.max(0, parseInt(m[1], 10)));
  const stage = m[2].trim();
  if (!stage) return null;
  return { percent, stage };
}

export function createRenderJob(params: {
  categoria: string;
  productCount: number;
  onCancel?: () => void;
}): RenderJobState {
  const map = getJobMap();
  pruneOldJobs(map);

  const jobId = `job_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const state: RenderJobState = {
    jobId,
    status: "running",
    percent: 2,
    stage: "Preparando mídias e pipeline de renderização...",
    categoria: params.categoria,
    productCount: params.productCount,
    logs: [],
    startedAt: new Date().toISOString(),
  };

  map.set(jobId, { state, onCancel: params.onCancel });
  return { ...state, logs: [...state.logs] };
}

export function attachCancelHandler(jobId: string, onCancel: () => void): void {
  const entry = getJobMap().get(jobId);
  if (entry) {
    entry.onCancel = onCancel;
  }
}

export function getRenderJob(jobId: string): RenderJobState | null {
  const entry = getJobMap().get(jobId);
  if (!entry) return null;
  return { ...entry.state, logs: [...entry.state.logs] };
}

export function updateRenderJobFromLogLine(jobId: string, rawLine: string): RenderJobState | null {
  const entry = getJobMap().get(jobId);
  if (!entry || entry.state.status !== "running") return null;

  const clean = rawLine.trim();
  if (!clean) return null;

  const parsed = parseProgressMarker(clean);
  const nextLogs = [...entry.state.logs, parsed ? parsed.stage : clean].slice(-MAX_LOGS_PER_JOB);

  entry.state = {
    ...entry.state,
    percent: parsed ? Math.max(entry.state.percent, parsed.percent) : entry.state.percent,
    stage: parsed ? parsed.stage : entry.state.stage,
    logs: nextLogs,
  };
  return { ...entry.state, logs: [...entry.state.logs] };
}

export function completeRenderJob(jobId: string, result: RenderJobResult): RenderJobState | null {
  const entry = getJobMap().get(jobId);
  if (!entry || entry.state.status === "cancelled") return null;

  entry.state = {
    ...entry.state,
    status: "done",
    percent: 100,
    stage: "Vídeo finalizado com sucesso!",
    finishedAt: new Date().toISOString(),
    result,
  };
  entry.onCancel = undefined;
  return { ...entry.state, logs: [...entry.state.logs] };
}

export function failRenderJob(jobId: string, errorMessage: string): RenderJobState | null {
  const entry = getJobMap().get(jobId);
  if (!entry || entry.state.status === "cancelled") return null;

  entry.state = {
    ...entry.state,
    status: "error",
    stage: "Falha durante a renderização",
    finishedAt: new Date().toISOString(),
    error: errorMessage,
  };
  entry.onCancel = undefined;
  return { ...entry.state, logs: [...entry.state.logs] };
}

export function cancelRenderJob(jobId: string): boolean {
  const entry = getJobMap().get(jobId);
  if (!entry || entry.state.status !== "running") return false;

  entry.state = {
    ...entry.state,
    status: "cancelled",
    stage: "Renderização cancelada pelo operador.",
    finishedAt: new Date().toISOString(),
  };
  try {
    entry.onCancel?.();
  } catch {}
  entry.onCancel = undefined;
  return true;
}
