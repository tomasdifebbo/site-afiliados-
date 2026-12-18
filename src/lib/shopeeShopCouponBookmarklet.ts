export interface ShopBookmarkletPayload {
  shopId: string;
  shopName: string;
  imageUrl: string;
  couponCode: string | null;
  voucherSummary: string;
  voucherBadges: string[];
}

function fromBase64UrlUtf8(encoded: string): string {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  if (typeof atob === "function") {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, "base64").toString("utf-8");
}

export function decodeShopImportHash(hash: string): ShopBookmarkletPayload | null {
  if (!hash) return null;
  const match = hash.match(/(?:^#|&)shop=([A-Za-z0-9\-_]+)/);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(fromBase64UrlUtf8(match[1]));
    const shopId = String(parsed?.shopId || "").replace(/\D/g, "");
    if (!shopId) return null;
    return {
      shopId,
      shopName: String(parsed?.shopName || "").trim().slice(0, 90),
      imageUrl: typeof parsed?.imageUrl === "string" && parsed.imageUrl.startsWith("https://") ? parsed.imageUrl : "",
      couponCode: typeof parsed?.couponCode === "string" && parsed.couponCode.trim() ? parsed.couponCode.trim().toUpperCase() : null,
      voucherSummary: String(parsed?.voucherSummary || "").trim().slice(0, 140),
      voucherBadges: Array.isArray(parsed?.voucherBadges)
        ? parsed.voucherBadges.map((b: unknown) => String(b).trim()).filter(Boolean).slice(0, 4)
        : [],
    };
  } catch {
    return null;
  }
}

/**
 * Bookmarklet 1-Clique para capturar uma loja da Shopee e seus cupons visíveis na página da loja
 * (ex.: R$ 15 OFF, 10% OFF, Cupom de Seguidor, código da loja) e enviar para /admin/cupons?tab=lojas.
 */
export function getShopeeShopCouponBookmarkletCode(
  siteUrl = "https://achadinhos-do-dia-seven.vercel.app"
): string {
  const safeSiteUrl = siteUrl.replace(/\/+$/, "");

  const code = `(async function(){
  if (!window.location.hostname.includes('shopee')) {
    alert('⚠️ Use este botão com uma loja da Shopee aberta no navegador (ex: shopee.com.br/nomedaloja)!');
    return;
  }

  var existing = document.getElementById('achadinhos-shop-coupon-modal');
  if (existing) existing.remove();

  var url = window.location.href;
  var shopId = '';
  var mShop = url.match(/\\/shop\\/(\\d+)/) || url.match(/-i\\.(\\d+)\\.\\d+/) || url.match(/\\/product\\/(\\d+)\\/\\d+/);
  if (mShop) shopId = mShop[1];

  var usernameMatch = url.match(/shopee\\.com\\.br\\/([a-zA-Z0-9._-]+)(?:[?#]|$)/);
  var username = usernameMatch && !/^(m|shop|product|search|flash_sale|cart|user|verify)$/i.test(usernameMatch[1]) ? usernameMatch[1] : '';

  var shopName = '';
  var imageUrl = '';
  if (username && !shopId) {
    try {
      var r = await fetch('/api/v4/shop/get_shop_base?entry_point=ShopByPDP&need_cancel_rate=true&request_source=shop_home_page&username=' + encodeURIComponent(username) + '&version=1');
      if (r.ok) {
        var j = await r.json();
        if (j && j.data) {
          shopId = String(j.data.shopid || '');
          shopName = String(j.data.name || '');
          if (j.data.account && j.data.account.portrait) {
            imageUrl = 'https://down-br.img.susercontent.com/file/' + j.data.account.portrait;
          }
        }
      }
    } catch (e) {}
  }

  if (!shopName) {
    var h1 = document.querySelector('h1, .section-seller-overview-horizontal__portrait-name');
    shopName = (h1 ? h1.innerText : document.title.split('|')[0]).replace(/[<>&"]/g, '').trim();
  }
  if (!imageUrl) {
    var av = document.querySelector('.shopee-avatar__img, img[alt*="avatar"], header img');
    if (av && av.src && av.src.startsWith('https://')) imageUrl = av.src;
  }

  var bodyText = (document.body.innerText || '').slice(0, 15000);
  var discounts = [];
  var reOff = /(?:R\\$\\s*\\d+(?:[.,]\\d{2})?\\s*OFF|\\d{1,2}%\\s*OFF)/gi;
  var dm;
  while ((dm = reOff.exec(bodyText)) !== null) {
    var val = dm[0].replace(/\\s+/g, ' ').toUpperCase();
    if (discounts.indexOf(val) === -1) discounts.push(val);
    if (discounts.length >= 4) break;
  }

  var voucherSummary = discounts.length > 0
    ? ('Cupons ativos na loja: ' + discounts.join(' · '))
    : 'Cupons de Loja + Seguidor disponíveis na Shopee';

  function encodePayload(obj) {
    var bytes = new TextEncoder().encode(JSON.stringify(obj));
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  }

  var hash = '#shop=' + encodePayload({
    shopId: shopId,
    shopName: shopName,
    imageUrl: imageUrl,
    couponCode: null,
    voucherSummary: voucherSummary,
    voucherBadges: discounts.length > 0 ? discounts.slice(0, 3) : ['Cupons na Loja']
  });

  var modal = document.createElement('div');
  modal.id = 'achadinhos-shop-coupon-modal';
  modal.style.cssText = 'position:fixed;bottom:24px;right:24px;width:370px;max-width:92vw;background:#0f172a;color:#f8fafc;border-radius:18px;padding:18px;box-shadow:0 18px 50px rgba(0,0,0,0.65);z-index:9999999;font-family:system-ui,sans-serif;font-size:13px;border:2px solid #ff5a1f;';

  modal.innerHTML =
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
      '<strong style="color:#ff7a00;font-size:15px;">🏪 Loja com Cupom Capturada</strong>' +
      '<button id="sc-close" style="background:#334155;border:none;color:#fff;width:26px;height:26px;border-radius:50%;cursor:pointer;font-weight:bold;">&times;</button>' +
    '</div>' +
    '<div style="font-weight:800;font-size:14px;margin-bottom:4px;">' + (shopName || 'Loja Shopee') + '</div>' +
    '<div style="font-size:12px;color:#94a3b8;margin-bottom:8px;">ID da Loja: ' + (shopId || 'não detectado — abra a página da loja') + '</div>' +
    '<div style="background:#1e293b;padding:8px 10px;border-radius:10px;font-size:12px;color:#fed7aa;margin-bottom:12px;">🎟️ ' + voucherSummary + '</div>' +
    '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<button id="sc-prod" style="width:100%;background:linear-gradient(135deg,#ff5a1f,#ff7a00);color:#fff;border:none;padding:10px;border-radius:10px;font-weight:800;cursor:pointer;">🚀 Publicar no Site Oficial (Produção)</button>' +
      '<button id="sc-local" style="width:100%;background:#16a34a;color:#fff;border:none;padding:9px;border-radius:10px;font-weight:700;cursor:pointer;">💻 Abrir no Local (localhost:3000)</button>' +
    '</div>';

  document.body.appendChild(modal);
  document.getElementById('sc-close').onclick = function(){ modal.remove(); };
  document.getElementById('sc-prod').onclick = function(){
    if (!shopId) { alert('⚠️ Abra a página inicial de uma loja da Shopee para detectar o ID da loja.'); return; }
    window.open('${safeSiteUrl}/admin/cupons?tab=lojas' + hash, '_blank');
  };
  document.getElementById('sc-local').onclick = function(){
    if (!shopId) { alert('⚠️ Abra a página inicial de uma loja da Shopee para detectar o ID da loja.'); return; }
    window.open('http://localhost:3000/admin/cupons?tab=lojas' + hash, '_blank');
  };
})();`;

  return "javascript:" + encodeURIComponent(code.replace(/\s+/g, " ").trim());
}
