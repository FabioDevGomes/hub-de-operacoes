export function evaluatePresellTracking(targets, rows) {
  if (!Array.isArray(targets) || !targets.length || !Array.isArray(rows)) throw new Error('Não foi possível identificar as páginas e as Tracks desta versão.');
  const entries=targets.map(target=>{
    let hostname; try { hostname=new URL(target.publicUrl).hostname.toLowerCase(); } catch { throw new Error('A URL pública de uma página está inválida.'); }
    const productKey=String(target.productKey||'').trim();
    if(!productKey) throw new Error('Uma página não tem a identidade da Track; confira a preparação.');
    const related=rows.filter(row=>row.presellHost===hostname&&row.productKey===productKey);
    const views=related.reduce((n,row)=>n+row.pageViews,0), clicks=related.reduce((n,row)=>n+row.outboundClicks,0);
    return {name:target.accountName||target.accountId||hostname,hostname,views,clicks};
  });
  return {entries,complete:entries.every(item=>item.views>0&&item.clicks>0)};
}

export function recoverTrackingIdentities(targets, plans) {
  return targets.map(target => {
    if (String(target.productKey || '').trim()) return target;
    const hostname = new URL(target.publicUrl).hostname.toLowerCase();
    const matches = plans.filter(plan => plan.accountId === target.accountId && plan.hostname === hostname && plan.action === 'reuse' && String(plan.productKey || '').trim());
    if (matches.length !== 1) throw new Error('Não foi possível confirmar a identidade da Track de ' + hostname + '. Confira o cadastro da Track.');
    return { ...target, productKey: matches[0].productKey };
  });
}
