/**
 * 📹 EXTRATOR DE VÍDEO DA MODAL SHOPEE (Modo Desktop PC + Perfil Persistente Local)
 * Usa puppeteer-core padrão (sem stealth/bypass) com perfil persistente `.shopee-browser-profile`
 * autenticado pelo próprio usuário via `--login`.
 *
 * Fluxo:
 * 1. Abre a página do produto em modo Desktop PC usando a sessão logada do usuário.
 * 2. Se a Shopee pedir login ou verificação, para imediatamente e solicita login manual.
 * 3. Clica na galeria do produto para abrir a modal (`#modal div[role="dialog"]`).
 * 4. Verifica se há `<video>` dentro da modal (ex.: `down-ws-br.vod.susercontent.com/...mp4`).
 * 5. Baixa automaticamente o `.mp4` para `public/uploads/videos/`.
 */

import puppeteer from 'puppeteer-core';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import path from 'path';

const PROFILE_DIR = path.join(process.cwd(), '.shopee-browser-profile');
const UPLOAD_DIR = path.join(process.cwd(), 'public', 'uploads', 'videos');
const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
const MIN_VIDEO_BYTES = 10_000;

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_VIDEO_HOSTS = new Set([
  'vod.susercontent.com',
  'cv.shopee.com.br',
  'cvf.shopee.com.br',
  'mms.vod.susercontent.com',
  'down-ws-br.vod.susercontent.com',
]);

function resolveChromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return candidates[0];
}

export function isAllowedShopeeVideoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  if (ALLOWED_VIDEO_HOSTS.has(host)) return true;
  return host.endsWith('.vod.susercontent.com');
}

function parseShopeeIds(rawUrl) {
  const m =
    rawUrl.match(/product\/(\d+)\/(\d+)/) ||
    rawUrl.match(/opaanlp\/(\d+)\/(\d+)/) ||
    rawUrl.match(/-i\.(\d+)\.(\d+)/) ||
    rawUrl.match(/shopee\.com\.br\/[^/?#]+\/(\d{4,})\/(\d{6,})/);
  return m ? { shopId: m[1], itemId: m[2] } : null;
}

export async function resolveToDesktopShopeeUrl(rawUrl) {
  let current = (rawUrl || '').trim().replace(/^["']|["']$/g, '');
  if (!current.startsWith('http://') && !current.startsWith('https://')) {
    current = `https://shopee.com.br/product/${current}`;
  }

  let ids = parseShopeeIds(current);
  for (let hop = 0; !ids && hop < 4; hop++) {
    try {
      const res = await fetch(current, {
        redirect: 'manual',
        headers: { 'User-Agent': DESKTOP_UA },
        signal: AbortSignal.timeout(8000),
      });
      const loc = res.headers.get('location');
      if (!loc) break;
      current = new URL(loc, current).toString();
      ids = parseShopeeIds(current);
    } catch {
      break;
    }
  }

  if (ids) {
    return {
      desktopUrl: `https://shopee.com.br/product/${ids.shopId}/${ids.itemId}`,
      shopId: ids.shopId,
      itemId: ids.itemId,
    };
  }

  try {
    const parsed = new URL(current);
    parsed.searchParams.delete('__mobile__');
    parsed.searchParams.delete('sp_atk');
    return { desktopUrl: parsed.toString(), shopId: undefined, itemId: undefined };
  } catch {
    return { desktopUrl: current, shopId: undefined, itemId: undefined };
  }
}

async function downloadVideoLocally(videoUrl, itemId) {
  if (!isAllowedShopeeVideoUrl(videoUrl)) return null;
  try {
    const res = await fetch(videoUrl, {
      headers: {
        'User-Agent': DESKTOP_UA,
        Referer: 'https://shopee.com.br/',
      },
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return null;

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length <= MIN_VIDEO_BYTES || buffer.length > MAX_VIDEO_BYTES) {
      return null;
    }

    if (!existsSync(UPLOAD_DIR)) {
      mkdirSync(UPLOAD_DIR, { recursive: true });
    }

    const safeItem = String(itemId || 'vid').replace(/[^a-zA-Z0-9_-]/g, '');
    const fileName = `shopee-${safeItem}-${Date.now()}.mp4`;
    const localFilePath = path.join(UPLOAD_DIR, fileName);
    writeFileSync(localFilePath, buffer);

    return {
      publicUrl: `/uploads/videos/${fileName}`,
      localFilePath,
      sizeBytes: buffer.length,
    };
  } catch {
    return null;
  }
}

function isAntiBotUrl(url) {
  return /verify\/traffic|verify\/captcha|captcha/i.test(url || '');
}

function isLoginUrl(url) {
  return /buyer\/login/i.test(url || '');
}

function buildGateBlockedError(url, hasLoginInput) {
  if (isAntiBotUrl(url)) {
    return "A Shopee bloqueou o navegador automatizado com verificação anti-bot/CAPTCHA mesmo com login ativo. Abra o anúncio no seu Chrome normal, clique em Transferir na modal do vídeo e use '📥 Puxar Último dos Downloads' no painel (ou o favorito '🎬 Puxar Vídeos Shopee').";
  }
  if (isLoginUrl(url) || hasLoginInput) {
    return "Sessão da Shopee não conectada. Execute login-shopee-extrator.bat (ou clique em '🔑 Login Shopee (Extrator)') para entrar na sua conta e tente novamente.";
  }
  return null;
}

function releaseStaleProfileLock() {
  if (process.platform !== 'win32') return;
  const psScript = [
    "$procs = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -in 'chrome.exe','msedge.exe' -and $_.CommandLine -match '\\.shopee-browser-profile' })",
    "if ($procs.Count -eq 0) { exit 0 }",
    "$hasVisible = $false",
    "foreach ($p in $procs) { $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue; if ($gp -and $gp.MainWindowHandle -ne 0) { $hasVisible = $true; break } }",
    "if (-not $hasVisible) { foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 500 }",
  ].join('; ');
  try {
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      { timeout: 6000, stdio: 'ignore', windowsHide: true }
    );
  } catch {}
}

async function openLoginBrowser() {
  const executablePath = resolveChromePath();
  if (!existsSync(PROFILE_DIR)) {
    mkdirSync(PROFILE_DIR, { recursive: true });
  }
  const browser = await puppeteer.launch({
    executablePath,
    userDataDir: PROFILE_DIR,
    headless: false,
    defaultViewport: null,
    args: ['--start-maximized'],
  });
  const pages = await browser.pages();
  const page = pages[0] || (await browser.newPage());
  await page.goto('https://shopee.com.br/buyer/login', { waitUntil: 'domcontentloaded' }).catch(() => null);
  await new Promise((resolve) => browser.once('disconnected', resolve));
}

export async function extractShopeeVideo(targetUrl) {
  const raw = (targetUrl || '').trim().replace(/^["']|["']$/g, '');

  // Se já for link direto de vídeo da Shopee, baixa localmente se permitido
  if (isAllowedShopeeVideoUrl(raw) || /\.(mp4|webm|mov)(\?.*)?$/i.test(raw)) {
    const downloaded = await downloadVideoLocally(raw, 'direct');
    if (downloaded) {
      return {
        success: true,
        hasVideo: true,
        downloadedLocally: true,
        videoUrl: downloaded.publicUrl,
        remoteVideoUrl: raw,
        sizeBytes: downloaded.sizeBytes,
        allVideos: [{ url: downloaded.publicUrl, title: 'Vídeo Baixado da Shopee', type: 'gallery' }],
        source: 'modal_download',
      };
    }
    return {
      success: true,
      hasVideo: true,
      downloadedLocally: false,
      videoUrl: raw,
      allVideos: [{ url: raw, title: 'Vídeo Direto Shopee', type: 'direct' }],
      source: 'direct_vod',
    };
  }

  const { desktopUrl, shopId, itemId } = await resolveToDesktopShopeeUrl(raw);
  const executablePath = resolveChromePath();

  if (!existsSync(PROFILE_DIR)) {
    mkdirSync(PROFILE_DIR, { recursive: true });
  }

  releaseStaleProfileLock();

  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath,
      userDataDir: PROFILE_DIR,
      headless: process.env.SHOPEE_EXTRACTOR_HEADFUL === '1' ? false : 'new',
      args: ['--window-size=1366,900', '--disable-background-mode'],
    });
  } catch (err) {
    const msg = String(err?.message || err);
    if (/already running|SingletonLock/i.test(msg)) {
      return {
        success: false,
        requiresLogin: true,
        desktopUrl,
        error:
          'A janela de login da Shopee ainda está aberta. Conclua o login, feche essa janela do Chrome e tente extrair novamente.',
      };
    }
    return {
      success: false,
      desktopUrl,
      error: `Não foi possível abrir o navegador local: ${msg}`,
    };
  }

  try {
    const page = await browser.newPage();
    await page.setUserAgent(DESKTOP_UA);
    await page.setViewport({ width: 1366, height: 900, isMobile: false, hasTouch: false });
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    });

    const networkVideos = [];
    const isMp4Candidate = (u) => {
      if (!u || typeof u !== 'string') return false;
      const clean = u.replace(/\\\//g, '/').trim();
      if (!/^https?:\/\//i.test(clean)) return false;
      if (/\.(jpe?g|png|webp|gif|svg|ico|woff2?|css|js|ts|m4s|m3u8)(\?|#|$)/i.test(clean)) return false;
      return isAllowedShopeeVideoUrl(clean) || /\.mp4(\?|#|$)/i.test(clean);
    };

    const pushNetworkVideo = (u) => {
      const clean = u.replace(/\\\//g, '/').trim();
      if (isMp4Candidate(clean) && !networkVideos.includes(clean)) {
        networkVideos.push(clean);
      }
    };

    page.on('response', (res) => {
      const u = res.url();
      if (isMp4Candidate(u)) {
        pushNetworkVideo(u);
      }
    });

    await page.goto(desktopUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
    await new Promise((r) => setTimeout(r, 2200));

    // Verifica imediatamente se a Shopee pediu login ou verificação (sem contornar)
    const initialCheck = await page
      .evaluate(() => ({
        url: location.href,
        hasLoginInput: Boolean(document.querySelector('input[name="loginKey"], input[type="password"]')),
        hasModal: Boolean(document.querySelector('#modal div[role="dialog"]')),
      }))
      .catch(() => ({ url: desktopUrl, hasLoginInput: false, hasModal: false }));

    const initialGateError = buildGateBlockedError(initialCheck.url, initialCheck.hasLoginInput);
    if (initialGateError) {
      return {
        success: false,
        requiresLogin: true,
        shopId,
        itemId,
        desktopUrl,
        error: initialGateError,
      };
    }

    // Abre a modal da galeria (#modal div[role="dialog"]) clicando no vídeo/imagem principal
    if (!initialCheck.hasModal) {
      const clickTarget = await page
        .evaluate(() => {
          const preferredSelectors = [
            '[class*="video-icon"]',
            '[class*="play-icon"]',
            '[class*="VideoIcon"]',
            '[class*="PlayIcon"]',
            '.product-briefing video',
            '.product-briefing img[src*="susercontent.com/file/"]',
          ];
          for (const sel of preferredSelectors) {
            const el = document.querySelector(sel);
            if (!el) continue;
            const rect = el.getBoundingClientRect();
            if (rect.width > 12 && rect.height > 12) {
              return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            }
          }
          // Fallback: maior imagem de produto na metade superior da tela
          let best = null;
          let bestArea = 0;
          document.querySelectorAll('img[src*="susercontent.com/file/"]').forEach((img) => {
            const rect = img.getBoundingClientRect();
            const area = rect.width * rect.height;
            if (rect.top >= 0 && rect.top < 700 && rect.width >= 200 && area > bestArea) {
              bestArea = area;
              best = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            }
          });
          return best;
        })
        .catch(() => null);

      if (clickTarget) {
        await page.mouse.click(clickTarget.x, clickTarget.y).catch(() => null);
      }

      await page.waitForSelector('#modal div[role="dialog"]', { timeout: 4000 }).catch(() => null);
    }

    // Revalida se o clique disparou redirecionamento para login/verificação
    const afterClickGateError = buildGateBlockedError(page.url(), false);
    if (afterClickGateError) {
      return {
        success: false,
        requiresLogin: true,
        shopId,
        itemId,
        desktopUrl,
        error: afterClickGateError,
      };
    }

    const readModalVideos = async () =>
      page
        .evaluate(() => {
          const dialog = document.querySelector('#modal div[role="dialog"]') || document.querySelector('[role="dialog"]');
          const found = [];
          const push = (u) => {
            if (!u || typeof u !== 'string') return;
            const clean = u.replace(/\\\//g, '/').trim();
            if (/^https?:\/\//i.test(clean) && !found.includes(clean)) found.push(clean);
          };
          if (dialog) {
            dialog.querySelectorAll('video').forEach((v) => {
              push(v.currentSrc);
              push(v.src);
              push(v.getAttribute('src'));
              v.querySelectorAll('source').forEach((s) => {
                push(s.src);
                push(s.getAttribute('src'));
              });
            });
          }
          return {
            hasDialog: Boolean(dialog),
            videos: found,
          };
        })
        .catch(() => ({ hasDialog: false, videos: [] }));

    await new Promise((r) => setTimeout(r, 1200));
    let modalState = await readModalVideos();

    // Se a modal abriu sem <video> ativo, clica na primeira miniatura à direita (onde fica o vídeo com duração)
    if (modalState.hasDialog && modalState.videos.length === 0) {
      const thumbPoint = await page
        .evaluate(() => {
          const dialog = document.querySelector('#modal div[role="dialog"]') || document.querySelector('[role="dialog"]');
          if (!dialog) return null;
          const imgs = Array.from(dialog.querySelectorAll('img')).filter((img) => {
            const r = img.getBoundingClientRect();
            return r.width >= 40 && r.width <= 160 && r.height >= 40 && r.height <= 160;
          });
          if (!imgs.length) return null;
          const first = imgs[0].getBoundingClientRect();
          return { x: first.left + first.width / 2, y: first.top + first.height / 2 };
        })
        .catch(() => null);

      if (thumbPoint) {
        await page.mouse.click(thumbPoint.x, thumbPoint.y).catch(() => null);
        await page
          .waitForSelector('#modal div[role="dialog"] video[src], [role="dialog"] video[src]', { timeout: 2500 })
          .catch(() => null);
        await new Promise((r) => setTimeout(r, 600));
        modalState = await readModalVideos();
      }
    }

    const pageMeta = await page
      .evaluate(() => {
        const imgs = [];
        document.querySelectorAll('img[src*="susercontent.com/file/"]').forEach((img) => {
          const s = (img.getAttribute('src') || '').replace(/_tn$/i, '').trim();
          if (s && !/favicon|sprite|logo|badge|emoji|avatar/i.test(s) && !imgs.includes(s)) {
            imgs.push(s);
          }
        });
        return { title: document.title, imgs };
      })
      .catch(() => ({ title: null, imgs: [] }));

    const allRemoteCandidates = [...modalState.videos, ...networkVideos].filter(isMp4Candidate);
    const uniqueRemotes = Array.from(new Set(allRemoteCandidates));

    if (uniqueRemotes.length === 0) {
      return {
        success: false,
        hasVideo: false,
        allImages: pageMeta.imgs,
        shopId,
        itemId,
        desktopUrl,
        error: modalState.hasDialog
          ? 'A modal da galeria foi aberta, mas este produto não possui vídeo disponível.'
          : 'Não foi possível abrir a modal de vídeo do produto. Verifique se o anúncio possui vídeo ou se a sessão está logada.',
      };
    }

    const primaryRemote = uniqueRemotes[0];
    const downloaded = await downloadVideoLocally(primaryRemote, itemId);

    if (downloaded) {
      const allVideos = [
        { url: downloaded.publicUrl, title: 'Vídeo da Galeria (Baixado)', type: 'gallery' },
        ...uniqueRemotes.slice(1).map((u, idx) => ({
          url: u,
          title: `Vídeo da Galeria #${idx + 2}`,
          type: 'gallery',
        })),
      ];
      return {
        success: true,
        hasVideo: true,
        downloadedLocally: true,
        videoUrl: downloaded.publicUrl,
        remoteVideoUrl: primaryRemote,
        localFilePath: downloaded.localFilePath,
        sizeBytes: downloaded.sizeBytes,
        allVideos,
        allImages: pageMeta.imgs,
        title: pageMeta.title,
        shopId,
        itemId,
        desktopUrl,
        source: 'modal_download',
      };
    }

    return {
      success: true,
      hasVideo: true,
      downloadedLocally: false,
      videoUrl: primaryRemote,
      remoteVideoUrl: primaryRemote,
      allVideos: uniqueRemotes.map((u, idx) => ({
        url: u,
        title: `Vídeo da Modal Shopee #${idx + 1}`,
        type: 'gallery',
      })),
      allImages: pageMeta.imgs,
      title: pageMeta.title,
      shopId,
      itemId,
      desktopUrl,
      source: 'modal',
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

// Execução CLI
if (process.argv[2] === '--login') {
  openLoginBrowser()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(JSON.stringify({ success: false, error: err?.message || String(err) }));
      process.exit(1);
    });
} else if (process.argv[2]) {
  const target = process.argv.slice(2).join(' ');
  extractShopeeVideo(target)
    .then((result) => {
      console.log(JSON.stringify(result));
      process.exit(result.success ? 0 : 1);
    })
    .catch((err) => {
      console.error(JSON.stringify({ success: false, error: err?.message || String(err) }));
      process.exit(1);
    });
}
