const DEVICES = ['desktop', 'mobile'];
const HASH = /^[a-f0-9]{64}$/;
const isDelivery = value => /^delivery-[A-Za-z0-9-]{1,100}$/.test(value || '');
const text = value => typeof value === 'string' ? value.trim() : '';
const normalizeDevice = value => {
  if (!DEVICES.includes(value) && value !== 'both') throw new Error('Selecione computador, celular ou ambos.');
  return value === 'both' ? [...DEVICES] : [value];
};
export function buildNormalizationRequest({deliveryId, product, country = "", captureDirectory = "", brandLogo = "", faqReference = "", device, images, framing}) {
  if (!isDelivery(deliveryId) || !text(product)) throw new Error('Entrega ou produto inválido.');
  const devices = normalizeDevice(device);
  if (!framing?.values) throw new Error('Salve o enquadramento antes de solicitar a normalização.');
  const assets = {};
  for (const id of DEVICES) {
    const image = images?.[id];
    if (!text(image?.path) || !HASH.test(image?.identity || '')) throw new Error('Imagem do ' + (id === 'desktop' ? 'computador' : 'celular') + ' ausente.');
    assets[id] = {path: text(image.path), identity: image.identity};
  }
  const values = {};
  for (const id of DEVICES) for (const suffix of ['X','Y','Zoom']) {
    const key = id + suffix, n = framing.values[key];
    if (!Number.isInteger(n) || n < (suffix === 'Zoom' ? 50 : suffix === 'X' ? -100 : 0) || n > (suffix === 'Zoom' ? 300 : 100)) throw new Error('Enquadramento inválido.');
    values[key] = n;
  }
  return {schemaVersion:1, purpose:'normalize_image', deliveryId, product:text(product), country:text(country), captureDirectory:text(captureDirectory), brandLogo:text(brandLogo), ...(text(faqReference)?{faqReference:text(faqReference)}:{}), devices, images:assets, framing:values, instructions:[
    'Prepare a imagem somente para os dispositivos indicados; mantenha a imagem do dispositivo não solicitado.',
    ...(text(faqReference)&&devices.includes('desktop')?['Consulte a referência visual do FAQ e incorpore seus destaques e ícones à parte inferior da própria imagem para computador, com degradê suave e identidade da oferta; não cole a captura como bloco. Confirme as informações em fontes da oferta, preserve o produto e informe qualquer alteração gerada. Como a imagem é estática, confira recorte e legibilidade com FAQ aberto e fechado; não presuma exibição condicional automática.']:[]),
    'Preserve o produto original e estenda o cenário ao redor para preencher a área visual, sem faixas, emendas ou duplicações.',
    'Prefira uma única imagem para os dois dispositivos quando ambos forem solicitados; informe limitações e preserve os arquivos originais.',
    'Use a captura da oferta como referência visual quando estiver disponível. A imagem deve preencher a área do modal sem deformar o produto.',
    'Devolva a imagem derivada pela Response FDP vinculada a esta solicitação usando scripts/presell-normalization-response.ps1. O usuário revisará e salvará o enquadramento no Hub; não declare aprovação visual.'
  ]};
}
export function validateNormalizationResult(request, result) {
  if (!request || request.purpose !== 'normalize_image' || !result || result.deliveryId !== request.deliveryId || result.exchangeId !== request.exchangeId || result.situacao !== 'concluida') throw new Error('Resposta de normalização não corresponde à solicitação.');
  if (!Array.isArray(result.images) || result.images.length !== request.devices.length) throw new Error('Resposta não contém as imagens solicitadas.');
  const found = new Set();
  for (const image of result.images) {
    if (!request.devices.includes(image?.device) || found.has(image.device) || !text(image.path) || !HASH.test(image.identity || '')) throw new Error('Imagem retornada inválida.');
    found.add(image.device);
  }
  return result.images.map(image => ({device:image.device,path:text(image.path),identity:image.identity}));
}
export function applyNormalizedImages(current, updates) {
  const next = {...current};
  for (const image of updates) {
    if (!DEVICES.includes(image.device) || !text(image.path) || !HASH.test(image.identity || '')) throw new Error('Imagem retornada inválida.');
    next[image.device] = {path:text(image.path),identity:image.identity};
  }
  return next;
}

export function selectNormalizedPreview(record, devices, normalized) {
  if (!record || !record.devices || !Array.isArray(devices) || !devices.length || typeof normalized !== 'boolean') throw new Error('Imagem normalizada não disponível para esta entrega.');
  const next={...record,devices:{...record.devices}};
  for (const device of devices) {
    if (!DEVICES.includes(device) || !record.devices[device]) throw new Error('Imagem normalizada não disponível.');
    next.devices[device]={...record.devices[device],active:normalized};
  }
  return next;
}
