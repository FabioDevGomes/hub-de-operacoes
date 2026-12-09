export function hubTestUrl(value) {
  try { const url=new URL(String(value)); if(url.protocol!=='https:' || url.username || url.password) return ''; url.searchParams.set('hub_test','1'); return url.href; } catch { return ''; }
}
