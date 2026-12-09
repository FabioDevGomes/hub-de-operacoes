// Apresenta apenas o andamento apurado pelo fluxo existente.
export function deliveryOverview(progress, duplicateDeliveries = false) {
  const campaigns = !progress?.ambiguous && Array.isArray(progress?.batch?.campaigns) ? progress.batch.campaigns : null;
  const pages = Number.isInteger(progress?.pages) && progress.pages >= 0 ? progress.pages : null;
  const shared = progress?.shared;
  const resources = shared && typeof shared === 'object' ? ['images','sitelinks'].filter(key => shared[key] === true).length : null;
  const status = !progress ? 'Indisponível' : (progress.ambiguous || duplicateDeliveries) ? 'Conferência necessária' : progress.complete ? 'Concluída' : 'Em andamento';
  return [
    {label:'Andamento da entrega',value:status,detail:'Etapas registradas no Hub'},
    {label:'Campanhas no lote',value:campaigns ? String(campaigns.length) : '—',detail:progress?.ambiguous ? 'Mais de um lote vinculado' : 'Conforme lote vinculado'},
    {label:'Pré-sells',value:pages === null ? '—' : String(pages),detail:'Contas com página vinculada'},
    {label:'Recursos do anúncio',value:resources === null ? '—' : `${resources}/2 confirmados`,detail:'Imagens e sitelinks no Hub'},
  ];
}
