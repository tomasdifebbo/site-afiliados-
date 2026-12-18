import { spawn, ChildProcess } from "child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join, resolve, sep } from "path";
import sharp from "sharp";

export type InvideoAspectRatio = "9:16" | "16:9";
export type InvideoTransitionPreset = "fade" | "cross_zoom" | "slide_settle" | "light_leak";

export interface InvideoAuthStatus {
  authenticated: boolean;
  user?: {
    email?: string;
    first_name?: string;
    name?: string;
    workspace_id?: string;
    [key: string]: unknown;
  } | null;
  pendingLogin?: {
    url: string;
    code: string;
    startedAt: number;
  } | null;
  error?: string;
}

export interface GenerateInvideoSlidesParams {
  productName: string;
  imageUrls: string[];
  aspectRatio?: InvideoAspectRatio;
  slideDuration?: number;
  transitionType?: InvideoTransitionPreset;
  minSlides?: number;
}

export interface GenerateInvideoSlidesResult {
  videoUrl: string;
  fileName: string;
  aspectRatio: InvideoAspectRatio;
  slideCount: number;
  durationSeconds: number;
  sizeBytes: number;
  projectUrl: string;
  editUrl: string;
  exportCardUrl: string;
}

export class InvideoCliError extends Error {
  code?: string;
  requiresInvideoAuth: boolean;
  raw?: unknown;

  constructor(
    message: string,
    opts?: { code?: string; requiresInvideoAuth?: boolean; raw?: unknown }
  ) {
    super(message);
    this.name = "InvideoCliError";
    this.code = opts?.code;
    this.requiresInvideoAuth = Boolean(opts?.requiresInvideoAuth);
    this.raw = opts?.raw;
  }
}

interface PendingLoginState {
  url: string;
  code: string;
  startedAt: number;
  proc: ChildProcess | null;
}

const g = globalThis as unknown as { __invideoLoginState?: PendingLoginState | null };

const ALLOWED_TRANSITIONS = new Set<InvideoTransitionPreset>([
  "fade",
  "cross_zoom",
  "slide_settle",
  "light_leak",
]);

export function resolveInvideoBinary(): { command: string; prefixArgs: string[] } {
  const platformPkg =
    process.platform === "win32"
      ? "@invideo-ai/cli-win32-x64/bin/invideo.exe"
      : process.platform === "darwin"
        ? "@invideo-ai/cli-darwin-universal/bin/invideo"
        : process.arch === "arm64"
          ? "@invideo-ai/cli-linux-arm64/bin/invideo"
          : "@invideo-ai/cli-linux-x64/bin/invideo";

  const localBin = join(process.cwd(), "node_modules", ...platformPkg.split("/"));
  if (existsSync(localBin)) {
    return { command: localBin, prefixArgs: [] };
  }

  const wrapperJs = join(process.cwd(), "node_modules", "invideo", "bin", "invideo.js");
  if (existsSync(wrapperJs)) {
    return { command: process.execPath, prefixArgs: [wrapperJs] };
  }

  return { command: process.platform === "win32" ? "invideo.cmd" : "invideo", prefixArgs: [] };
}

export function extractFirstJsonObject(rawText: string): Record<string, any> | null {
  const text = (rawText || "").trim();
  if (!text) return null;

  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") return parsed as Record<string, any>;
  } catch {}

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line.startsWith("{") && !line.startsWith("[")) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === "object") return parsed as Record<string, any>;
    } catch {}
  }

  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(text.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === "object") return parsed as Record<string, any>;
    } catch {}
  }

  return null;
}

export function parseInvideoDeviceLoginPrompt(text: string): { url: string; code: string } | null {
  if (!text) return null;
  const urlMatch = text.match(/https:\/\/[^\s]+/i);
  const codeMatch = text.match(/code\s+([A-Z0-9]{3,}(?:-[A-Z0-9]{2,})*)/i);
  if (!urlMatch || !codeMatch) return null;
  return {
    url: urlMatch[0].replace(/[.,;)]+$/, ""),
    code: codeMatch[1].replace(/[.,;)]+$/, ""),
  };
}

export async function runInvideoCommand(
  args: string[],
  timeoutMs = 120_000
): Promise<Record<string, any>> {
  const { command, prefixArgs } = resolveInvideoBinary();
  const fullArgs = [...prefixArgs, ...args];
  if (!fullArgs.includes("--json")) {
    fullArgs.push("--json");
  }

  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(command, fullArgs, {
      cwd: process.cwd(),
      env: { ...process.env, INVIDEO_JSON: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill();
      } catch {}
      rejectPromise(new InvideoCliError(`Tempo limite excedido ao executar invideo (${args.slice(0, 2).join(" ")}).`));
    }, timeoutMs);

    proc.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });

    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      rejectPromise(new InvideoCliError(`Erro ao executar invideo CLI: ${err.message}`));
    });

    proc.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      const json = extractFirstJsonObject(stdout) || extractFirstJsonObject(stderr);
      const errCode = typeof json?.code === "string" ? json.code : undefined;
      const isNotSignedIn =
        errCode === "not_signed_in" ||
        /not_signed_in|aren't signed in|invideo auth login/i.test(`${stdout}\n${stderr}`);

      if (code === 0 && json && json.status !== "refused") {
        resolvePromise(json);
        return;
      }

      if (isNotSignedIn) {
        rejectPromise(
          new InvideoCliError(
            "Conta invideo ainda não conectada no CLI local. Clique em \"Conectar Conta invideo\" para autorizar.",
            { code: "not_signed_in", requiresInvideoAuth: true, raw: json || stdout || stderr }
          )
        );
        return;
      }

      const msg =
        (typeof json?.message === "string" && json.message) ||
        stderr.trim() ||
        stdout.trim() ||
        `Comando invideo falhou com código ${code}`;

      rejectPromise(
        new InvideoCliError(msg, {
          code: errCode,
          requiresInvideoAuth: false,
          raw: json || { stdout, stderr, exitCode: code },
        })
      );
    });
  });
}

export async function getInvideoAuthStatus(): Promise<InvideoAuthStatus> {
  try {
    const res = await runInvideoCommand(["auth", "status"], 15_000);
    g.__invideoLoginState = null;
    return {
      authenticated: true,
      user: res,
      pendingLogin: null,
    };
  } catch (err: any) {
    const pending = g.__invideoLoginState;
    const isFreshPending =
      pending && Date.now() - pending.startedAt < 10 * 60 * 1000
        ? { url: pending.url, code: pending.code, startedAt: pending.startedAt }
        : null;

    if (!isFreshPending) {
      g.__invideoLoginState = null;
    }

    return {
      authenticated: false,
      user: null,
      pendingLogin: isFreshPending,
      error: err?.message,
    };
  }
}

export async function startInvideoDeviceLogin(): Promise<{
  authenticated: boolean;
  url?: string;
  code?: string;
}> {
  const current = await getInvideoAuthStatus();
  if (current.authenticated) {
    return { authenticated: true };
  }

  if (current.pendingLogin) {
    return {
      authenticated: false,
      url: current.pendingLogin.url,
      code: current.pendingLogin.code,
    };
  }

  if (g.__invideoLoginState?.proc) {
    try {
      g.__invideoLoginState.proc.kill();
    } catch {}
    g.__invideoLoginState = null;
  }

  const { command, prefixArgs } = resolveInvideoBinary();
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(command, [...prefixArgs, "auth", "login"], {
      cwd: process.cwd(),
      env: { ...process.env, INVIDEO_NO_BROWSER: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let buffer = "";
    let resolved = false;

    const onChunk = (chunk: Buffer) => {
      buffer += chunk.toString();
      if (resolved) return;
      const parsed = parseInvideoDeviceLoginPrompt(buffer);
      if (parsed) {
        resolved = true;
        g.__invideoLoginState = {
          url: parsed.url,
          code: parsed.code,
          startedAt: Date.now(),
          proc,
        };
        resolvePromise({
          authenticated: false,
          url: parsed.url,
          code: parsed.code,
        });
      }
    };

    proc.stdout.on("data", onChunk);
    proc.stderr.on("data", onChunk);

    proc.on("close", () => {
      if (g.__invideoLoginState?.proc === proc) {
        g.__invideoLoginState = null;
      }
      if (!resolved) {
        resolved = true;
        rejectPromise(new InvideoCliError(buffer.trim() || "Não foi possível iniciar login do invideo."));
      }
    });

    proc.on("error", (err) => {
      if (!resolved) {
        resolved = true;
        rejectPromise(new InvideoCliError(`Falha ao iniciar invideo auth login: ${err.message}`));
      }
    });

    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        try {
          proc.kill();
        } catch {}
        rejectPromise(new InvideoCliError("Tempo limite aguardando link de login do invideo."));
      }
    }, 15_000);
  });
}

/**
 * Gera o script TypeScript (@iv/edit) que monta o slideshow animado com as fotos do anúncio no invideo.
 */
export function buildInvideoSlideshowScriptSource(): string {
  return `import edit, { seconds } from "@iv/edit";

type SlideshowInput = {
  slideDuration?: number;
  transition?: string;
  minSlides?: number;
};

const ZOOM_PATTERNS: Array<[number, number]> = [
  [1.04, 1.18],
  [1.18, 1.05],
  [1.06, 1.22],
  [1.20, 1.04],
];

const ALLOWED_TRANSITIONS = new Set(["fade", "cross_zoom", "slide_settle", "light_leak"]);

export default (input: SlideshowInput = {}) => {
  const tl = edit.timeline();
  tl.setBackground("#0b0c10");

  const images = edit.bin.items().filter((item) => item.kind === "image");
  if (images.length === 0) {
    throw new Error("Nenhuma imagem encontrada no projeto invideo.");
  }

  const slideDuration = Math.max(1.5, Math.min(6.0, Number(input.slideDuration) || 2.5));
  const transition = ALLOWED_TRANSITIONS.has(String(input.transition))
    ? (String(input.transition) as "fade" | "cross_zoom" | "slide_settle" | "light_leak")
    : "fade";
  const minSlides = Math.max(images.length, Math.min(10, Number(input.minSlides) || 3));

  tl.track("Slides", "video");

  const dur = seconds(slideDuration);
  const transDur = seconds(Math.min(0.45, slideDuration * 0.22));
  const clips = [];
  let cursor = seconds(0);

  for (let i = 0; i < minSlides; i++) {
    const asset = images[i % images.length];
    const clip = tl.placeMedia(asset, {
      track: "Slides",
      at: cursor,
      length: dur,
      fit: "cover",
    });
    const [zFrom, zTo] = ZOOM_PATTERNS[i % ZOOM_PATTERNS.length];
    clip.animate({ zoom: [zFrom, zTo] }, { at: seconds(0), over: dur, ease: "cubic_in_out" });
    clips.push(clip);
    cursor = clip.end;
  }

  for (let i = 1; i < clips.length; i++) {
    tl.addTransition(clips[i - 1], clips[i], transition, { length: transDur });
  }

  return { slides: clips.length, slideDuration, transition };
};
`;
}

/**
 * Extrai recursivamente a primeira URL de um objeto JSON que case com um padrão opcional.
 */
export function findUrlInJson(
  obj: unknown,
  preferredKeys: string[] = ["url"],
  urlPattern?: RegExp
): string | null {
  if (!obj || typeof obj !== "object") return null;

  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = findUrlInJson(item, preferredKeys, urlPattern);
      if (found) return found;
    }
    return null;
  }

  const rec = obj as Record<string, unknown>;
  for (const key of preferredKeys) {
    const val = rec[key];
    if (typeof val === "string" && /^https?:\/\//i.test(val)) {
      if (!urlPattern || urlPattern.test(val)) return val;
    }
  }

  for (const val of Object.values(rec)) {
    if (val && typeof val === "object") {
      const found = findUrlInJson(val, preferredKeys, urlPattern);
      if (found) return found;
    }
  }

  return null;
}

export function extractExportDownloadUrl(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const fromPreferred = findUrlInJson(
    json,
    ["download_url", "file", "mp4_url", "video_url", "url"],
    /\.(mp4|mov|webm)(\?|$)|download|storage|cloudfront|r2\.cloudflare|amazonaws/i
  );
  if (fromPreferred) return fromPreferred;

  const rec = json as Record<string, any>;
  if (Array.isArray(rec.files) && rec.files.length > 0) {
    const u = findUrlInJson(rec.files[0], ["url", "file", "download_url"]);
    if (u) return u;
  }
  if (Array.isArray(rec.downloads) && rec.downloads.length > 0) {
    const u = findUrlInJson(rec.downloads[0], ["url", "file", "download_url"]);
    if (u) return u;
  }
  return findUrlInJson(rec.media, ["file", "url", "download_url"]);
}

function isAllowedRemoteUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function prepareLocalSlideImages(imageUrls: string[], tmpDir: string): Promise<string[]> {
  const uniqueUrls = Array.from(
    new Set(
      (imageUrls || [])
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean)
    )
  ).slice(0, 10);

  const localFiles: string[] = [];
  const publicDir = resolve(process.cwd(), "public");

  for (let i = 0; i < uniqueUrls.length; i++) {
    const src = uniqueUrls[i];
    let rawBuf: Buffer | null = null;

    try {
      if (src.startsWith("/")) {
        const cleanRel = src.split(/[?#]/)[0].replace(/^\/+/, "");
        const candidate = resolve(publicDir, cleanRel);
        if (candidate.startsWith(publicDir + sep) && existsSync(candidate)) {
          rawBuf = readFileSync(candidate);
        }
      } else if (isAllowedRemoteUrl(src)) {
        const res = await fetch(src, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            Referer: "https://shopee.com.br/",
          },
          redirect: "follow",
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          rawBuf = Buffer.from(await res.arrayBuffer());
        }
      }

      if (!rawBuf || rawBuf.length < 512) continue;

      const jpgBuf = await sharp(rawBuf)
        .rotate()
        .resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 92 })
        .toBuffer();

      const outPath = join(tmpDir, `slide-${String(i + 1).padStart(2, "0")}.jpg`);
      writeFileSync(outPath, jpgBuf);
      localFiles.push(outPath);
    } catch {}
  }

  return localFiles;
}

export async function generateSlideshowWithInvideo(
  params: GenerateInvideoSlidesParams
): Promise<GenerateInvideoSlidesResult> {
  const productName = (params.productName || "Produto Shopee").trim();
  const aspectRatio: InvideoAspectRatio = params.aspectRatio === "16:9" ? "16:9" : "9:16";
  const slideDuration = Math.max(1.5, Math.min(6.0, Number(params.slideDuration) || 2.5));
  const transitionType: InvideoTransitionPreset = ALLOWED_TRANSITIONS.has(params.transitionType as any)
    ? (params.transitionType as InvideoTransitionPreset)
    : "fade";

  // 1. Garante sessão ativa no CLI do invideo antes de baixar fotos/subir arquivos
  const authStatus = await getInvideoAuthStatus();
  if (!authStatus.authenticated) {
    throw new InvideoCliError(
      "Conecte sua conta invideo no botão acima antes de gerar o slideshow.",
      { code: "not_signed_in", requiresInvideoAuth: true }
    );
  }

  const tmpDir = join(process.cwd(), `.tmp_invideo_slides_${Date.now()}`);
  mkdirSync(tmpDir, { recursive: true });

  try {
    // 2. Baixa e normaliza as fotos do anúncio localmente
    const localFiles = await prepareLocalSlideImages(params.imageUrls, tmpDir);
    if (localFiles.length === 0) {
      throw new Error("Não foi possível carregar nenhuma foto válida do anúncio para o slideshow.");
    }

    const minSlides = Math.max(localFiles.length, Number(params.minSlides) || 3);
    const width = aspectRatio === "9:16" ? 1080 : 1920;
    const height = aspectRatio === "9:16" ? 1920 : 1080;

    // 3. Cria projeto e timeline no invideo
    const projectJson = await runInvideoCommand(
      ["project", "new", "--title", `Slides - ${productName.slice(0, 80)}`],
      30_000
    );
    const projectUrl =
      findUrlInJson(projectJson, ["url", "project_url"], /invideo\.io\//i) || "";
    if (!projectUrl) {
      throw new Error("invideo não retornou a URL do projeto criado.");
    }

    const editJson = await runInvideoCommand(
      [
        "edit",
        "new",
        projectUrl,
        "--name",
        `Slideshow ${aspectRatio}`,
        "--width",
        String(width),
        "--height",
        String(height),
        "--fps",
        "30",
      ],
      30_000
    );
    const editUrl = findUrlInJson(editJson, ["url", "edit_url"], /invideo\.io\//i) || "";
    if (!editUrl) {
      throw new Error("invideo não retornou a URL do editor criado.");
    }

    // 4. Sobe todas as fotos do anúncio diretamente para o bin desse edit no invideo
    await runInvideoCommand(["asset", "upload", editUrl, ...localFiles], 120_000);

    // 5. Escreve e aplica script @iv/edit com Ken Burns e transições entre slides
    const scriptPath = join(tmpDir, "slideshow_edit.ts");
    writeFileSync(scriptPath, buildInvideoSlideshowScriptSource(), "utf-8");

    const scriptInputs = JSON.stringify({
      slideDuration,
      transition: transitionType,
      minSlides,
    });

    await runInvideoCommand(
      ["edit", "script", editUrl, "--code", `@${scriptPath}`, "--inputs", scriptInputs, "--mode", "check"],
      60_000
    );
    await runInvideoCommand(
      [
        "edit",
        "script",
        editUrl,
        "--code",
        `@${scriptPath}`,
        "--inputs",
        scriptInputs,
        "--mode",
        "apply",
        "--idempotency-key",
        `slides-${Date.now()}`,
      ],
      90_000
    );

    // 6. Exporta MP4 1080p gratuito no invideo e aguarda renderização
    const exportJson = await runInvideoCommand(
      [
        "edit",
        "export",
        editUrl,
        "--format",
        "video",
        "--quality",
        "1080",
        "--encode-quality",
        "good",
        "--idempotency-key",
        `export-${Date.now()}`,
      ],
      60_000
    );

    const exportCardUrl =
      findUrlInJson(exportJson, ["card_url", "url", "thread_url"], /invideo\.io\//i) || "";
    if (!exportCardUrl) {
      throw new Error("invideo não retornou a URL de acompanhamento da exportação.");
    }

    await runInvideoCommand(["status", exportCardUrl, "--wait", "--timeout", "300"], 310_000);
    const readExportJson = await runInvideoCommand(["notebook", "read", exportCardUrl], 30_000);
    const downloadUrl = extractExportDownloadUrl(readExportJson);

    if (!downloadUrl) {
      throw new Error("Exportação concluída no invideo, mas o link do MP4 não foi encontrado.");
    }

    // 7. Salva o MP4 final localmente em public/videos/invideo
    const videoRes = await fetch(downloadUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(120_000),
    });
    if (!videoRes.ok) {
      throw new Error(`Falha ao baixar vídeo exportado do invideo (HTTP ${videoRes.status}).`);
    }

    const mp4Buffer = Buffer.from(await videoRes.arrayBuffer());
    if (mp4Buffer.length < 10_000) {
      throw new Error("Arquivo de vídeo retornado pelo invideo está vazio ou corrompido.");
    }

    const outDir = join(process.cwd(), "public", "videos", "invideo");
    if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

    const safeSlug =
      productName
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 42) || "produto";

    const fileName = `invideo-slides-${aspectRatio.replace(":", "x")}-${safeSlug}-${Date.now()}.mp4`;
    const filePath = join(outDir, fileName);
    writeFileSync(filePath, mp4Buffer);

    return {
      videoUrl: `/videos/invideo/${fileName}`,
      fileName,
      aspectRatio,
      slideCount: minSlides,
      durationSeconds: Number((minSlides * slideDuration).toFixed(1)),
      sizeBytes: mp4Buffer.length,
      projectUrl,
      editUrl,
      exportCardUrl,
    };
  } finally {
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}
