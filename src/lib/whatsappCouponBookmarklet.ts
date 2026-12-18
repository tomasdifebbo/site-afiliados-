import type { CouponStore } from "./coupons";

export interface WhatsAppImportPayload {
  store: CouponStore | "auto";
  channelName: string;
  rawText: string;
}

function toBase64UrlUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64UrlUtf8(encoded: string): string {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);

  if (typeof atob === "function") {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, "base64").toString("utf-8");
}

export function encodeWhatsAppImportPayload(payload: WhatsAppImportPayload): string {
  return toBase64UrlUtf8(JSON.stringify(payload));
}

export function decodeWhatsAppImportHash(hash: string): WhatsAppImportPayload | null {
  if (!hash) return null;
  const match = hash.match(/(?:^#|&)wa=([A-Za-z0-9\-_]+)/);
  if (!match?.[1]) return null;

  try {
    const jsonStr = fromBase64UrlUtf8(match[1]);
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed.rawText !== "string") return null;
    const store: CouponStore | "auto" =
      parsed.store === "shopee" || parsed.store === "mercadolivre" ? parsed.store : "auto";
    return {
      store,
      channelName: typeof parsed.channelName === "string" ? parsed.channelName : "",
      rawText: parsed.rawText,
    };
  } catch {
    return null;
  }
}

/**
 * Bookmarklet 1-Clique para extrair cupons e links diretamente de canais/grupos abertos no web.whatsapp.com
 * (ex.: "Criadores e Afiliados Shopee Brasil" e "Afiliados e Criadores Mercado Livre").
 * Usa URL fragment (#wa=...) para contornar CSP do WhatsApp Web sem precisar de extensões nem bots.
 */
export function getWhatsAppCouponBookmarkletCode(
  siteUrl = "https://achadinhos-do-dia-seven.vercel.app"
): string {
  const safeSiteUrl = siteUrl.replace(/\/+$/, "");

  const code = `(function(){
  if (!window.location.hostname.includes('whatsapp')) {
    alert('⚠️ Use este botão com o WhatsApp Web (web.whatsapp.com) aberto em um canal de cupons da Shopee ou Mercado Livre!');
    return;
  }

  var existing = document.getElementById('achadinhos-wa-coupon-modal');
  if (existing) existing.remove();

  var main = document.querySelector('#main') || document.body;
  var headerEl = main.querySelector('header span[dir="auto"], header h1, header span[title]');
  var channelName = headerEl ? (headerEl.getAttribute('title') || headerEl.innerText || '').replace(/[<>&"]/g, '').trim() : '';

  var lowerHeader = channelName.toLowerCase();
  var store = 'auto';
  if (lowerHeader.includes('mercado livre') || lowerHeader.includes('meli')) store = 'mercadolivre';
  else if (lowerHeader.includes('shopee')) store = 'shopee';

  function extractBubbleText(el) {
    var clone = el.cloneNode(true);
    clone.querySelectorAll('a[href]').forEach(function(a) {
      var href = a.getAttribute('href') || '';
      if (/^https?:\\/\\//i.test(href)) {
        a.textContent = ' ' + href + ' ';
      }
    });
    return (clone.innerText || clone.textContent || '').replace(/[ \\t]+/g, ' ').replace(/\\n{3,}/g, '\\n\\n').trim();
  }

  var nodes = Array.from(main.querySelectorAll('div.message-in, div.message-out, [data-pre-plain-text], div[role="row"]'));
  var seen = new Set();
  var messages = [];

  for (var i = 0; i < nodes.length; i++) {
    var el = nodes[i];
    if (el.closest('#achadinhos-wa-coupon-modal')) continue;
    var txt = extractBubbleText(el);
    if (!txt || txt.length < 8) continue;
    if (seen.has(txt)) continue;
    seen.add(txt);
    messages.push(txt);
  }

  if (messages.length === 0) {
    var fallbackTxt = extractBubbleText(main);
    if (fallbackTxt) messages.push(fallbackTxt);
  }

  var recent = messages.slice(-18);
  var combined = (channelName ? ('[Canal: ' + channelName + ']\\n\\n') : '') + recent.join('\\n\\n---\\n\\n');
  if (combined.length > 7500) {
    combined = combined.slice(combined.length - 7500);
  }

  if (store === 'auto') {
    var lowerAll = combined.toLowerCase();
    if (lowerAll.includes('mercadolivre.com') || lowerAll.includes('meli.la') || lowerAll.includes('mercado livre')) store = 'mercadolivre';
    else if (lowerAll.includes('shopee.com') || lowerAll.includes('s.shopee')) store = 'shopee';
  }

  var codeMatches = [];
  var re = /(?:🎟️|🎫|🏷️|cupom|c[oó]digo|voucher)\\s*[:\\-]?\\s*([A-Z0-9][A-Z0-9_-]{3,20})/gi;
  var m;
  while ((m = re.exec(combined)) !== null) {
    var c = (m[1] || '').toUpperCase();
    if (c.length >= 4 && !/^(SHOPEE|MERCADO|LIVRE|OFICIAL|CUPOM|CUPONS|CODIGO|FRETE|DESCONTO|HOJE)$/.test(c) && codeMatches.indexOf(c) === -1) {
      codeMatches.push(c);
    }
  }

  function encodePayload(obj) {
    var bytes = new TextEncoder().encode(JSON.stringify(obj));
    var bin = '';
    for (var j = 0; j < bytes.length; j++) bin += String.fromCharCode(bytes[j]);
    return btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  }

  var hashPayload = '#wa=' + encodePayload({ store: store, channelName: channelName, rawText: combined });

  var modal = document.createElement('div');
  modal.id = 'achadinhos-wa-coupon-modal';
  modal.style.cssText = 'position:fixed;bottom:24px;right:24px;width:390px;max-width:92vw;background:#0f172a;color:#f8fafc;border-radius:18px;padding:18px;box-shadow:0 18px 50px rgba(0,0,0,0.65);z-index:9999999;font-family:system-ui,-apple-system,sans-serif;font-size:13px;line-height:1.45;border:2px solid #ff5a1f;';

  var storeBadge = store === 'mercadolivre'
    ? '<span style="background:#ffe600;color:#2d3277;padding:2px 8px;border-radius:999px;font-weight:800;font-size:11px;">Mercado Livre</span>'
    : '<span style="background:#ee4d2d;color:#fff;padding:2px 8px;border-radius:999px;font-weight:800;font-size:11px;">Shopee</span>';

  var codesHtml = codeMatches.length > 0
    ? '<div style="margin:10px 0;display:flex;flex-wrap:wrap;gap:6px;">' + codeMatches.slice(0, 8).map(function(c){ return '<span style="background:#1e293b;border:1px dashed #fb923c;color:#fed7aa;padding:3px 8px;border-radius:6px;font-family:monospace;font-weight:800;font-size:12px;">' + c + '</span>'; }).join('') + '</div>'
    : '<div style="margin:8px 0;color:#94a3b8;font-size:12px;">A IA vai analisar todas as ' + recent.length + ' mensagens visíveis para extrair cupons e links!</div>';

  modal.innerHTML =
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
      '<strong style="font-size:15px;color:#ff7a00;">🎟️ Extrator de Cupons WhatsApp</strong>' +
      '<button id="wa-close-btn" style="background:#334155;border:none;color:#fff;width:26px;height:26px;border-radius:50%;cursor:pointer;font-weight:bold;">&times;</button>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">' +
      storeBadge +
      '<span style="color:#cbd5e1;font-size:12px;">' + (channelName || 'Canal ativo') + ' · ' + recent.length + ' msgs lidas</span>' +
    '</div>' +
    codesHtml +
    '<div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">' +
      '<button id="wa-send-prod" style="width:100%;background:linear-gradient(135deg,#ff5a1f,#ff7a00);color:#fff;border:none;padding:10px 12px;border-radius:10px;font-weight:800;cursor:pointer;font-size:13px;">🚀 Enviar pro Site Oficial (Produção)</button>' +
      '<div style="display:flex;gap:8px;">' +
        '<button id="wa-send-local" style="flex:1;background:#16a34a;color:#fff;border:none;padding:9px 10px;border-radius:10px;font-weight:700;cursor:pointer;font-size:12px;">💻 Enviar pro Local</button>' +
        '<button id="wa-copy-raw" style="flex:1;background:#334155;color:#fff;border:none;padding:9px 10px;border-radius:10px;font-weight:700;cursor:pointer;font-size:12px;">📋 Copiar Texto</button>' +
      '</div>' +
    '</div>';

  document.body.appendChild(modal);

  document.getElementById('wa-close-btn').onclick = function(){ modal.remove(); };
  document.getElementById('wa-send-prod').onclick = function(){
    window.open('${safeSiteUrl}/admin/cupons' + hashPayload, '_blank');
  };
  document.getElementById('wa-send-local').onclick = function(){
    window.open('http://localhost:3000/admin/cupons' + hashPayload, '_blank');
  };
  document.getElementById('wa-copy-raw').onclick = function(e){
    navigator.clipboard.writeText(combined);
    e.target.innerText = '✅ Copiado!';
    setTimeout(function(){ e.target.innerText = '📋 Copiar Texto'; }, 2000);
  };
})();`;

  return "javascript:" + encodeURIComponent(code.replace(/\s+/g, " ").trim());
}
