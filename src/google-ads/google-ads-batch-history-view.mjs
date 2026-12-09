// Renderização apenas de consulta; não inclui controles de ação.
export function renderHistoricoLotes({document, container, store, destinationId}) {
  const archives = store?.archivedBatches ?? [];
  if (!Array.isArray(archives)) throw Error('Histórico de lotes ilegível.');
  const linked = archives.filter(a => a?.destinationId === destinationId);
  if (!linked.length) return null;
  const section = document.createElement('section');
  section.className = 'google-ads-campaign-result-account';
  const heading = document.createElement('h4'); heading.textContent = 'Lotes anteriores · somente consulta'; section.append(heading);
  for (const archive of linked) {
    const details = document.createElement('details');
    const title = document.createElement('summary'); title.textContent = 'Lote histórico · ' + String(archive.sourceId || 'identificador indisponível'); details.append(title);
    const explanation = document.createElement('p'); explanation.textContent = 'Somente consulta. Lote operacional: ' + String(archive.destinationId || 'indisponível') + ' · Reconciliação: ' + String(archive.at || 'data não informada'); details.append(explanation);
    const campaigns = archive.sourceSnapshot?.campaigns;
    if (!Array.isArray(campaigns)) { const warning = document.createElement('p'); warning.textContent = 'Campanhas históricas indisponíveis.'; details.append(warning); }
    else for (const campaign of campaigns) {
      const row=document.createElement('p'); row.textContent=String(campaign.campaignName || 'Campanha sem nome') + ' · Conta ' + String(campaign.customerId || 'indisponível') + ' · ID ' + String(campaign.campaignId || 'indisponível'); details.append(row);
    }
    const events = archive.sourceSnapshot?.imageManualVerifications;
    if (Array.isArray(events)) { const row=document.createElement('p'); row.textContent='Conferências individuais de imagem preservadas: ' + events.length; details.append(row); }
    if (archive.sourceSnapshot && typeof archive.sourceSnapshot === 'object') {
      const complete = document.createElement('details');
      const label = document.createElement('summary'); label.textContent = 'Consultar registro original completo'; complete.append(label);
      const record = document.createElement('pre'); record.textContent = JSON.stringify(archive.sourceSnapshot, null, 2); complete.append(record);
      details.append(complete);
    }
    section.append(details);
  }
  container.append(section); return section;
}
