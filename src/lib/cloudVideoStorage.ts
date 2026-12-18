import { put, list, del, getDownloadUrl } from "@vercel/blob";
import { createReadStream, existsSync, readFileSync, statSync } from "fs";
import type { CloudPublicationInfo, VideoPostingKit } from "./videoPostingKit";

const BLOB_PREFIX = "achadinhos-videos/";

export interface CloudLibraryManifest {
  cloudKey: string;
  id: string;
  format: "16:9" | "9:16";
  filename: string;
  title: string;
  sizeMB: number;
  createdAt: string;
  publishedAt: string;
  videoUrl: string;
  downloadUrl: string;
  thumbnailUrl: string | null;
  thumbnailDownloadUrl: string | null;
  kitUrl?: string;
  postingKit: VideoPostingKit;
}

export function isCloudVideoStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

/**
 * Faz upload do MP4, thumbnail (se existir) e manifesto kit.json para o Vercel Blob.
 * Usa multipart upload via stream para suportar vídeos de 100+ MB com baixo uso de RAM.
 */
export async function publishVideoToCloud(params: {
  cloudKey: string;
  id: string;
  format: "16:9" | "9:16";
  filename: string;
  title: string;
  createdAt: string;
  videoFilePath: string;
  thumbnailFilePath?: string | null;
  thumbnailExternalUrl?: string | null;
  postingKit: VideoPostingKit;
}): Promise<CloudPublicationInfo> {
  if (!isCloudVideoStorageConfigured()) {
    throw new Error(
      "Armazenamento na nuvem (Vercel Blob) ainda não configurado. Crie um Blob Store gratuito no painel da Vercel (Storage → Blob → Connect) e puxe a variável BLOB_READ_WRITE_TOKEN para o .env.local."
    );
  }

  if (!existsSync(params.videoFilePath)) {
    throw new Error("Arquivo de vídeo local não encontrado para envio à nuvem.");
  }

  const stat = statSync(params.videoFilePath);
  const sizeMB = Number((stat.size / (1024 * 1024)).toFixed(2));
  const folder = `${BLOB_PREFIX}${params.cloudKey}`;

  // 1. Upload do vídeo MP4 (multipart stream)
  const videoStream = createReadStream(params.videoFilePath);
  const videoBlob = await put(`${folder}/${params.filename}`, videoStream, {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    multipart: true,
    contentType: "video/mp4",
  });

  const downloadUrl = getDownloadUrl(videoBlob.url);

  // 2. Upload da thumbnail local se existir
  let thumbnailUrl: string | null = params.thumbnailExternalUrl || null;
  let thumbnailDownloadUrl: string | null = null;
  if (params.thumbnailFilePath && existsSync(params.thumbnailFilePath)) {
    const thumbBuf = readFileSync(params.thumbnailFilePath);
    const thumbBlob = await put(`${folder}/thumb.png`, thumbBuf, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "image/png",
    });
    thumbnailUrl = thumbBlob.url;
    thumbnailDownloadUrl = getDownloadUrl(thumbBlob.url);
  }

  const publishedAt = new Date().toISOString();

  // 3. Upload do manifesto kit.json com todos os gabaritos de postagem
  const manifest: CloudLibraryManifest = {
    cloudKey: params.cloudKey,
    id: params.id,
    format: params.format,
    filename: params.filename,
    title: params.postingKit.title || params.title,
    sizeMB,
    createdAt: params.createdAt,
    publishedAt,
    videoUrl: videoBlob.url,
    downloadUrl,
    thumbnailUrl,
    thumbnailDownloadUrl,
    postingKit: {
      ...params.postingKit,
      updatedAt: publishedAt,
    },
  };

  const kitBlob = await put(`${folder}/kit.json`, JSON.stringify(manifest, null, 2), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });

  return {
    cloudKey: params.cloudKey,
    videoUrl: videoBlob.url,
    downloadUrl,
    thumbnailUrl,
    thumbnailDownloadUrl,
    kitUrl: kitBlob.url,
    publishedAt,
    sizeMB,
  };
}

/** Atualiza apenas o kit.json na nuvem (edição rápida de Título/Descrição/Tags/Comentário Fixado). */
export async function updateCloudVideoKit(
  cloudKey: string,
  postingKit: VideoPostingKit
): Promise<CloudLibraryManifest | null> {
  if (!isCloudVideoStorageConfigured()) return null;

  const kitPath = `${BLOB_PREFIX}${cloudKey}/kit.json`;
  const listed = await list({ prefix: kitPath, limit: 5 });
  const existingBlob = listed.blobs.find((b) => b.pathname === kitPath);
  if (!existingBlob) return null;

  const res = await fetch(existingBlob.url, { cache: "no-store" });
  if (!res.ok) return null;
  const current = (await res.json()) as CloudLibraryManifest;

  const updated: CloudLibraryManifest = {
    ...current,
    title: postingKit.title || current.title,
    postingKit: {
      ...postingKit,
      updatedAt: new Date().toISOString(),
    },
  };

  await put(kitPath, JSON.stringify(updated, null, 2), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });

  return updated;
}

/** Lista todos os vídeos publicados no Vercel Blob com seus respectivos gabaritos de postagem. */
export async function listCloudLibraryVideos(): Promise<CloudLibraryManifest[]> {
  if (!isCloudVideoStorageConfigured()) return [];

  try {
    const kitBlobs: Array<{ url: string; pathname: string }> = [];
    let cursor: string | undefined = undefined;

    do {
      const page: { blobs: Array<{ url: string; pathname: string }>; cursor?: string; hasMore: boolean } =
        await list({
          prefix: BLOB_PREFIX,
          limit: 200,
          cursor,
        });
      for (const b of page.blobs) {
        if (b.pathname.endsWith("/kit.json")) {
          kitBlobs.push({ url: b.url, pathname: b.pathname });
        }
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    const manifests: CloudLibraryManifest[] = [];
    // Busca manifestos em lotes de 8
    for (let i = 0; i < kitBlobs.length; i += 8) {
      const batch = kitBlobs.slice(i, i + 8);
      const loaded = await Promise.all(
        batch.map(async (b) => {
          try {
            const res = await fetch(b.url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
            if (!res.ok) return null;
            const json = (await res.json()) as CloudLibraryManifest;
            if (!json?.videoUrl || !json?.cloudKey) return null;
            return {
              ...json,
              downloadUrl: json.downloadUrl || getDownloadUrl(json.videoUrl),
              kitUrl: b.url,
            };
          } catch {
            return null;
          }
        })
      );
      for (const item of loaded) {
        if (item) manifests.push(item);
      }
    }

    return manifests;
  } catch (err: any) {
    console.warn("[cloudVideoStorage] Falha ao listar Vercel Blob:", err?.message);
    return [];
  }
}

/** Exclui o vídeo, thumbnail e kit.json de um item publicado no Vercel Blob. */
export async function deleteCloudVideo(cloudKey: string): Promise<boolean> {
  if (!isCloudVideoStorageConfigured() || !cloudKey) return false;
  try {
    const listed = await list({ prefix: `${BLOB_PREFIX}${cloudKey}/`, limit: 20 });
    const urls = listed.blobs.map((b) => b.url);
    if (urls.length > 0) {
      await del(urls);
    }
    return true;
  } catch (err: any) {
    console.warn("[cloudVideoStorage] Falha ao excluir do Blob:", err?.message);
    return false;
  }
}
