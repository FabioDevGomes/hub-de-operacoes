// Preparação pura da página-base; não acessa arquivos nem registra Tracks.
export function prepareAgentPage(html, { hostname, productKey, scriptUrl, collectorUrl }) {
  if (typeof html !== 'string' || !html.trim()) throw new Error('A página-base está vazia.');
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)) throw new Error('Domínio da Track inválido.');
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,251}[a-z0-9])?$/.test(productKey) || productKey.includes('..')) throw new Error('Chave da Track inválida.');
  for (const value of [scriptUrl, collectorUrl]) {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || /["'<>\s]/.test(value)) throw new Error('Endereço de tracking inválido.');
  }
  if (/<script\b[^>]*\bsrc\s*=\s*["'][^"']*track\.js(?:[?#][^"']*)?["']/i.test(html)) throw new Error('A página-base já contém uma tag de tracking; confira antes de continuar.');
  const heads = [...html.matchAll(/<\/head\s*>/gi)];
  if (heads.length !== 1) throw new Error('A página-base precisa conter um único fechamento de head.');
  const tag = `<script src="${scriptUrl}" data-endpoint="${collectorUrl}" data-product-key="${productKey}" data-presell-host="${hostname}" async></script>`;
  const at = heads[0].index;
  return html.slice(0, at) + tag + '\n' + html.slice(at);
}
