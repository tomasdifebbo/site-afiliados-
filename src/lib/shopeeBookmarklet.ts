export function getShopeeBookmarkletCode(siteUrl = "https://achadinhos-do-dia-seven.vercel.app") {
  const code = `(async function() {
  if (!window.location.hostname.includes('shopee')) {
    alert('⚠️ Por favor, use este botão enquanto estiver navegando em um produto no site da Shopee!');
    return;
  }

  const existing = document.getElementById('shopee-video-harvester-modal');
  if (existing) {
    if (typeof existing._cleanup === 'function') existing._cleanup();
    existing.remove();
  }

  const url = window.location.href;
  const m1 = url.match(/product\\/(\\d+)\\/(\\d+)/);
  const m2 = url.match(/opaanlp\\/(\\d+)\\/(\\d+)/);
  const m3 = url.match(/-i\\.(\\d+)\\.(\\d+)/);
  const m4 = url.match(/shopee\\.com\\.br\\/[^/?#]+\\/(\\d{4,})\\/(\\d{6,})/);
  const match = m1 || m2 || m3 || m4;
  const shopId = match ? match[1] : null;
  const itemId = match ? match[2] : null;

  const titleEl = document.querySelector('h1, div.vR6Kpt, .product-briefing span');
  const title = (titleEl ? titleEl.innerText : document.title).split('|')[0].trim();

  const priceEl = document.querySelector('.pqTWkA, .G27UVz');
  const price = priceEl ? priceEl.innerText.replace(/[^\\d,]/g, '').replace(',', '.') : '0';

  const imgEl = document.querySelector('div._1No_hL img, ._2-P4k9 img, .CXdr1J img, img');
  const imageUrl = imgEl ? imgEl.src : '';

  const modal = document.createElement('div');
  modal.id = 'shopee-video-harvester-modal';
  modal.style.cssText = 'position:fixed;bottom:24px;right:24px;width:410px;max-height:85vh;overflow-y:auto;background:#0f172a;color:#fff;border-radius:18px;padding:18px;box-shadow:0 12px 40px rgba(0,0,0,0.65);z-index:2147483647;font-family:sans-serif;font-size:13px;line-height:1.4;border:2px solid #FF5722;';

  modal.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
    '<strong style="font-size:15px;color:#FF5722;display:flex;align-items:center;gap:6px;">🎬 Extrator de Vídeos Shopee (PC)</strong>' +
    '<div style="display:flex;gap:6px;align-items:center;">' +
      '<button id="rescan-harvester-btn" style="background:#1e293b;border:1px solid #475569;color:#f8fafc;border-radius:8px;padding:4px 9px;cursor:pointer;font-size:11px;font-weight:bold;">🔄 Re-escanear</button>' +
      '<button id="close-harvester-btn" style="background:#334155;border:none;color:#fff;border-radius:50%;width:24px;height:24px;cursor:pointer;font-weight:bold;">&times;</button>' +
    '</div>' +
    '</div>' +
    '<div id="harvester-status" style="color:#94a3b8;font-size:12px;margin-bottom:12px;">🔍 Varrendo modal aberta, player PC, galeria e comentários...</div>' +
    '<div id="harvester-video-list" style="display:flex;flex-direction:column;gap:12px;"></div>';

  document.body.appendChild(modal);

  const videos = [];
  const isImageOrChunk = (u) => /\\.(jpe?g|png|webp|gif|svg|ico|woff2?|css|js|ts|m4s)(\\?|#|$)/i.test(u);
  const isVideoCandidate = (u) => {
    if (!u || typeof u !== 'string') return false;
    const clean = u.replace(/\\\\\\//g, '/').trim();
    if (!/^https?:\\/\\//i.test(clean)) return false;
    if (isImageOrChunk(clean)) return false;
    return (
      clean.includes('vod.susercontent.com') ||
      clean.includes('cv.shopee') ||
      clean.includes('cvf.shopee') ||
      clean.includes('mms.vod') ||
      /\\.mp4(\\?|#|$)/i.test(clean) ||
      /\\.m3u8(\\?|#|$)/i.test(clean)
    );
  };

  const addVid = (rawUrl, vTitle, vType) => {
    if (!isVideoCandidate(rawUrl)) return false;
    const vUrl = rawUrl.replace(/\\\\\\//g, '/').trim();
    if (videos.some((item) => item.url === vUrl)) return false;
    const isMp4 = /\\.mp4(\\?|#|$)/i.test(vUrl) || (vUrl.includes('vod.susercontent.com') && !/\\.m3u8/i.test(vUrl));
    const entry = { url: vUrl, title: vTitle, type: vType, isMp4 };
    if (isMp4) {
      const firstNonMp4 = videos.findIndex((x) => !x.isMp4);
      if (firstNonMp4 === -1) videos.push(entry);
      else videos.splice(firstNonMp4, 0, entry);
    } else {
      videos.push(entry);
    }
    return true;
  };

  const collectVideoUrlsFromObject = (obj, label, vType, depth, seen) => {
    if (!obj || depth > 7) return;
    if (typeof obj === 'string') {
      if (isVideoCandidate(obj)) addVid(obj, label, vType);
      return;
    }
    if (typeof obj !== 'object') return;
    if (seen.has(obj)) return;
    seen.add(obj);
    if (Array.isArray(obj)) {
      for (let i = 0; i < Math.min(obj.length, 60); i++) {
        collectVideoUrlsFromObject(obj[i], label, vType, depth + 1, seen);
      }
      return;
    }
    const keys = Object.keys(obj);
    for (let i = 0; i < Math.min(keys.length, 60); i++) {
      const k = keys[i];
      if (k === 'children' || k === 'stateNode' || k === 'alternate' || k === 'sibling' || k === 'child') continue;
      let val;
      try { val = obj[k]; } catch (e) { continue; }
      if (typeof val === 'string') {
        if (k === 'video_id' && /^[a-zA-Z0-9_-]{8,}$/.test(val)) {
          addVid('https://cv.shopee.com.br/video/' + val + '.mp4', label, vType);
        } else if (isVideoCandidate(val)) {
          addVid(val, label, vType);
        }
      } else if (val && typeof val === 'object') {
        collectVideoUrlsFromObject(val, label, vType, depth + 1, seen);
      }
    }
  };

  const inspectReactProps = (el, label, vType) => {
    if (!el) return;
    const keys = Object.keys(el);
    const seen = new Set();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k.startsWith('__reactProps$')) {
        try { collectVideoUrlsFromObject(el[k], label, vType, 0, seen); } catch (e) {}
      } else if (k.startsWith('__reactFiber$')) {
        try {
          let fiber = el[k];
          for (let step = 0; fiber && step < 8; step++) {
            if (fiber.memoizedProps) collectVideoUrlsFromObject(fiber.memoizedProps, label, vType, 0, seen);
            if (fiber.memoizedState) collectVideoUrlsFromObject(fiber.memoizedState, label, vType, 0, seen);
            fiber = fiber.return;
          }
        } catch (e) {}
      }
    }
  };

  const scanNodeTree = (root) => {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('video').forEach((v) => {
      if (v.closest && v.closest('#shopee-video-harvester-modal')) return;
      const inModal = Boolean(v.closest && v.closest('[role="dialog"], .shopee-modal__container, [class*="modal"], [class*="Modal"]'));
      const label = inModal ? 'Vídeo da Modal / Galeria' : 'Vídeo da Galeria (Player PC)';
      const candidates = [v.currentSrc, v.src, v.getAttribute('src'), v.dataset ? v.dataset.src : null];
      v.querySelectorAll('source').forEach((s) => {
        candidates.push(s.src, s.getAttribute('src'));
      });
      candidates.forEach((c) => {
        if (c) addVid(c, label, 'galeria');
      });
      inspectReactProps(v, label, 'galeria');
      if (v.parentElement) inspectReactProps(v.parentElement, label, 'galeria');
    });

    root.querySelectorAll('[role="dialog"], .shopee-modal__container, [class*="modal"], [class*="Modal"], [class*="video-player"]').forEach((box) => {
      if (box.id === 'shopee-video-harvester-modal') return;
      inspectReactProps(box, 'Vídeo da Modal Shopee', 'galeria');
    });

    root.querySelectorAll('*').forEach((el) => {
      if (el.id === 'shopee-video-harvester-modal') return;
      if (el.shadowRoot) scanNodeTree(el.shadowRoot);
    });

    root.querySelectorAll('iframe').forEach((frame) => {
      try {
        if (frame.contentDocument) scanNodeTree(frame.contentDocument);
      } catch (e) {}
    });
  };

  const scanPerformanceResources = () => {
    try {
      performance.getEntriesByType('resource').forEach((entry) => {
        const u = entry.name || '';
        if (isVideoCandidate(u)) {
          const isRev = u.includes('review');
          addVid(u, isRev ? 'Vídeo de Comentário (Carregado)' : 'Vídeo da Galeria / Modal (Rede)', isRev ? 'comentario' : 'galeria');
        }
      });
    } catch (e) {}
  };

  const statusEl = document.getElementById('harvester-status');
  const listEl = document.getElementById('harvester-video-list');

  const renderList = () => {
    listEl.innerHTML = '';
    if (videos.length === 0) {
      statusEl.innerHTML = '<span style="color:#fbbf24;">⚠️ Nenhum vídeo detectado ainda. Abra a modal do vídeo na galeria ou dê Play em um vídeo de avaliação — a lista atualiza automaticamente ou clique em Re-escanear.</span>';
      return;
    }

    statusEl.innerHTML = '<span style="color:#22c55e;">✅ ' + videos.length + ' vídeo(s) encontrado(s)!</span> Copie ou envie direto pro Estúdio:';

    videos.forEach((vid, i) => {
      const card = document.createElement('div');
      card.style.cssText = 'background:#1e293b;border-radius:12px;padding:10px;border:1px solid #334155;';

      const isReview = vid.type === 'comentario';
      const tag = isReview
        ? '<span style="background:#0284c7;color:#fff;font-size:10px;font-weight:bold;padding:2px 6px;border-radius:4px;">💬 COMENTÁRIO / CLIENTE</span>'
        : '<span style="background:#ea580c;color:#fff;font-size:10px;font-weight:bold;padding:2px 6px;border-radius:4px;">🌟 GALERIA / MODAL</span>';

      card.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
        tag +
        '<span style="font-size:10px;color:#94a3b8;font-weight:bold;">' + (vid.isMp4 ? 'MP4' : 'STREAM') + '</span>' +
        '</div>' +
        '<div style="font-weight:bold;font-size:12px;margin-bottom:8px;color:#f8fafc;">' + vid.title + '</div>' +
        '<div style="margin-bottom:8px;border-radius:8px;overflow:hidden;background:#000;">' +
          '<video src="' + vid.url + '" controls referrerpolicy="no-referrer" style="width:100%;max-height:160px;object-fit:contain;"></video>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button class="send-local-btn-' + i + '" style="flex:1;min-width:120px;background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;border:none;padding:8px;border-radius:8px;font-weight:bold;cursor:pointer;font-size:11px;">🚀 Enviar Local</button>' +
          '<button class="download-btn-' + i + '" style="background:#0284c7;color:#fff;border:none;padding:8px 10px;border-radius:8px;font-weight:bold;cursor:pointer;font-size:11px;">⬇️ Baixar MP4</button>' +
          '<button class="copy-btn-' + i + '" style="background:linear-gradient(135deg,#FF5722,#FF7A00);color:#fff;border:none;padding:8px 10px;border-radius:8px;font-weight:bold;cursor:pointer;font-size:11px;">📋 Copiar Link</button>' +
          '<button class="local-btn-' + i + '" style="background:#1e40af;color:#fff;border:none;padding:8px 10px;border-radius:8px;font-weight:bold;cursor:pointer;font-size:11px;">💻 Abrir Local</button>' +
          '<button class="site-btn-' + i + '" style="background:#334155;color:#fff;border:none;padding:8px 10px;border-radius:8px;font-size:11px;cursor:pointer;">🌐 Site</button>' +
        '</div>';

      listEl.appendChild(card);

      const qs = '/admin/youtube?videoUrl=' + encodeURIComponent(vid.url) +
        '&productName=' + encodeURIComponent(title) +
        (shopId ? '&shopId=' + encodeURIComponent(shopId) : '') +
        (itemId ? '&itemId=' + encodeURIComponent(itemId) : '') +
        '&price=' + encodeURIComponent(price) +
        '&imageUrl=' + encodeURIComponent(imageUrl) +
        '&affiliateLink=' + encodeURIComponent(url);

      const dlBtn = card.querySelector('.download-btn-' + i);
      dlBtn.onclick = async () => {
        const orig = dlBtn.innerText;
        dlBtn.innerText = '⏳ Baixando...';
        dlBtn.disabled = true;
        const safeBase = ('shopee-video-' + (itemId || (i + 1))).replace(/[^a-z0-9_-]/gi, '-') + '.mp4';
        try {
          const resp = await fetch(vid.url, { mode: 'cors', credentials: 'omit' });
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          const blob = await resp.blob();
          const objUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = objUrl;
          a.download = safeBase;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
          dlBtn.innerText = '✅ Baixado!';
        } catch (err) {
          const a = document.createElement('a');
          a.href = vid.url;
          a.download = safeBase;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          document.body.appendChild(a);
          a.click();
          a.remove();
          dlBtn.innerText = '⬇️ Aberto p/ baixar';
        } finally {
          setTimeout(() => { dlBtn.innerText = orig; dlBtn.disabled = false; }, 2500);
        }
      };

      const sendBtn = card.querySelector('.send-local-btn-' + i);
      sendBtn.onclick = async () => {
        const orig = sendBtn.innerText;
        sendBtn.innerText = '⏳ Enviando...';
        sendBtn.disabled = true;
        try {
          const resp = await fetch('http://localhost:3000/api/admin/video/from-bookmarklet', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoUrl: vid.url, shopId, itemId, productName: title })
          });
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          const data = await resp.json();
          if (data && data.success) {
            sendBtn.innerText = '✅ Salvo no Site!';
          } else {
            throw new Error('fail');
          }
        } catch (err) {
          sendBtn.innerText = '💻 Abrindo Local...';
          window.open('http://localhost:3000' + qs, '_blank');
        } finally {
          setTimeout(() => { sendBtn.innerText = orig; sendBtn.disabled = false; }, 2500);
        }
      };

      card.querySelector('.copy-btn-' + i).onclick = (e) => {
        navigator.clipboard.writeText(vid.url);
        e.target.innerText = '✅ Link Copiado!';
        setTimeout(() => { e.target.innerText = '📋 Copiar Link'; }, 2000);
      };
      card.querySelector('.local-btn-' + i).onclick = () => { window.open('http://localhost:3000' + qs, '_blank'); };
      card.querySelector('.site-btn-' + i).onclick = () => { window.open('${siteUrl}' + qs, '_blank'); };
    });
  };

  const scanApi = async () => {
    if (!shopId || !itemId) return;
    try {
      const resPc = await fetch('/api/v4/pdp/get_pc?item_id=' + itemId + '&shop_id=' + shopId + '&detail_level=0', { credentials: 'include' });
      if (resPc.ok) {
        const pcJson = await resPc.json();
        const item = pcJson.data?.item || {};
        const vList = [
          ...(item.video_info_list || []),
          ...(pcJson.data?.product_images?.video_info_list || [])
        ];
        if (pcJson.data?.product_images?.video) vList.push(pcJson.data.product_images.video);
        vList.forEach((v, idx) => {
          const vUrl = v?.default_format?.url || v?.formats?.[0]?.url || v?.url || (v?.video_id ? 'https://cv.shopee.com.br/video/' + v.video_id + '.mp4' : null);
          if (vUrl) addVid(vUrl, 'Vídeo Oficial da Galeria #' + (idx + 1), 'galeria');
        });
        collectVideoUrlsFromObject(pcJson, 'Vídeo Oficial da Galeria (API PC)', 'galeria', 0, new Set());
      }
    } catch (e) {}

    try {
      const resItem = await fetch('/api/v4/item/get?itemid=' + itemId + '&shopid=' + shopId, { credentials: 'include' });
      if (resItem.ok) {
        const itemJson = await resItem.json();
        const vList = itemJson.data?.video_info_list || [];
        vList.forEach((v, idx) => {
          const vUrl = v.default_format?.url || v.formats?.[0]?.url || (v.video_id ? 'https://cv.shopee.com.br/video/' + v.video_id + '.mp4' : null);
          if (vUrl) addVid(vUrl, 'Vídeo da Galeria #' + (idx + 1), 'galeria');
        });
        collectVideoUrlsFromObject(itemJson, 'Vídeo da Galeria (API Item)', 'galeria', 0, new Set());
      }
    } catch (e) {}

    try {
      const resRatings = await fetch('/api/v2/item/get_ratings?filter=3&flag=1&itemid=' + itemId + '&limit=30&offset=0&shopid=' + shopId + '&type=0', { credentials: 'include' });
      if (resRatings.ok) {
        const ratingsJson = await resRatings.json();
        const ratings = ratingsJson.data?.ratings || [];
        ratings.forEach((r) => {
          const vids = r.videos || r.item_rating?.videos || [];
          vids.forEach((v) => {
            const vUrl = v.url || (v.video_id ? 'https://cv.shopee.com.br/video/' + v.video_id + '.mp4' : null);
            if (vUrl) {
              addVid(vUrl, 'Comentário ' + (r.rating_star ? '★ ' + r.rating_star : 'Cliente') + ': ' + (r.comment ? r.comment.slice(0, 32) + '...' : 'Teste real'), 'comentario');
            }
          });
        });
        collectVideoUrlsFromObject(ratingsJson, 'Vídeo de Avaliação (API)', 'comentario', 0, new Set());
      }
    } catch (e) {}
  };

  const runFullScan = async () => {
    const before = videos.length;
    scanNodeTree(document);
    scanPerformanceResources();
    await scanApi();
    if (videos.length !== before || listEl.children.length === 0) renderList();
  };

  let mutTimer = null;
  const mutObs = new MutationObserver(() => {
    if (mutTimer) return;
    mutTimer = setTimeout(() => {
      mutTimer = null;
      const before = videos.length;
      scanNodeTree(document);
      scanPerformanceResources();
      if (videos.length !== before) renderList();
    }, 350);
  });
  try { mutObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] }); } catch (e) {}

  let perfObs = null;
  try {
    if (typeof PerformanceObserver !== 'undefined') {
      perfObs = new PerformanceObserver((list) => {
        let added = false;
        list.getEntries().forEach((entry) => {
          const u = entry.name || '';
          if (isVideoCandidate(u)) {
            const isRev = u.includes('review');
            if (addVid(u, isRev ? 'Vídeo de Comentário (Ao Vivo)' : 'Vídeo da Modal (Ao Vivo)', isRev ? 'comentario' : 'galeria')) {
              added = true;
            }
          }
        });
        if (added) renderList();
      });
      perfObs.observe({ entryTypes: ['resource'] });
    }
  } catch (e) {}

  const cleanup = () => {
    try { mutObs.disconnect(); } catch (e) {}
    try { if (perfObs) perfObs.disconnect(); } catch (e) {}
    if (mutTimer) clearTimeout(mutTimer);
  };
  modal._cleanup = cleanup;

  document.getElementById('close-harvester-btn').onclick = () => {
    cleanup();
    modal.remove();
  };
  document.getElementById('rescan-harvester-btn').onclick = () => {
    statusEl.innerHTML = '<span style="color:#38bdf8;">🔄 Re-escaneando modal e player...</span>';
    runFullScan();
  };

  await runFullScan();
})();`;

  return 'javascript:' + encodeURIComponent(code.replace(/\s+/g, ' ').trim());
}
