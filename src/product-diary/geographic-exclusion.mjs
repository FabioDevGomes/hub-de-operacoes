// Preserve the identifiers returned by Google; labels alone are not unique.
export function geographicExclusionOptions(row) {
  const id = value => {
    const match = String(value || '').match(/^(?:geoTargetConstants\/)?([1-9]\d{0,19})$/);
    return match ? match[1] : '';
  };
  const available = (value, label) => id(value) && label && !/^não (identificad[ao]|informado)$/i.test(label);
  return [
    { type: 'city', label: 'Cidade', name: row.city, id: available(row.cityId, row.city) ? id(row.cityId) : '' },
    { type: 'region', label: 'Região / estado', name: row.region, id: available(row.regionId, row.region) ? id(row.regionId) : '' },
    { type: 'country', label: 'País', name: row.country, id: available(row.countryId, row.country) ? id(row.countryId) : '' },
  ];
}

export function geographicExclusionRequest(info, option) {
  const manager = String(info.managerCustomerId || ''), customer = String(info.customerId || ''), campaign = String(info.campaignId || '');
  const name = String(info.campaignName || '').trim();
  if (info.mappingStatus !== 'mapped' || !/^\d{10}$/.test(manager) || !/^\d{10}$/.test(customer)
      || !/^[1-9]\d{0,19}$/.test(campaign) || !name || !/^[1-9]\d{0,19}$/.test(option?.id || '')
      || !['city', 'region', 'country'].includes(option?.type)) throw new Error('Campanha ou local não identificado com segurança.');
  return { managerCustomerId: manager, customerId: customer, campaignId: campaign, campaignName: name, locationId: option.id, locationType: option.type };
}

export function renderGeographicExclusionDialog(row, campaignName, escapeHtml, marked = false, attention = false) {
  const options = geographicExclusionOptions(row);
  const choices = options.map((item, i) => {
    const location = item.id ? [item.name, ...(item.type === 'city' ? [row.region, row.country] : item.type === 'region' ? [row.country] : [])].filter(Boolean).join(', ') : 'Não identificada';
    return `<label><input type="radio" name="geo-action" value="${i}" ${item.id ? '' : 'disabled'}><span><strong>${escapeHtml(item.label)}</strong><br>${escapeHtml(location)}</span></label>`;
  }).join('');
  return `<form method="dialog"><h3>Ações de localização</h3><p>Campanha: ${escapeHtml(campaignName || '')}</p><button type="button" class="product-geo-conversion-toggle" data-geo-conversion>${marked ? 'Remover marcação de conversão' : 'Marcar clique com conversão'}</button> <button type="button" class="product-geo-attention-toggle" data-geo-attention>${attention ? 'Remover atenção' : 'Marcar atenção'}</button><p class="product-geo-conversion-help">Marcação manual desta linha de data e local; não altera conversões no Google Ads.</p><p>Escolha o que deseja excluir desta campanha:</p><div class="product-geo-options">${choices}</div><p data-geo-warning>A exclusão impede a veiculação na área escolhida.</p><p data-geo-status role="status"></p><div class="product-geo-actions"><button type="button" data-geo-cancel>Cancelar</button><button type="button" data-geo-confirm disabled>Excluir local</button></div></form>`;
}
