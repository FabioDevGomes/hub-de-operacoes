const texto = (value, max, label) => {
  if (typeof value !== 'string' || !value.trim() || Array.from(value.trim()).length > max) throw new Error(`${label} inválido ou acima de ${max} caracteres.`);
  return value.trim();
};

export function validarRespostaCopy(response, request) {
  if (!request || !response || typeof request.id_request !== 'string' || !request.id_request.trim()
    || typeof request.id_entrega !== 'string' || !request.id_entrega.trim()
    || response.protocolo !== 'FDP' || response.versao !== 1 || response.tipo !== 'copy_campanha'
    || response.id_request !== request.id_request || response.id_entrega !== request.id_entrega
    || !Number.isInteger(response.numero) || response.numero < 1
    || !['concluida', 'parcial', 'bloqueada'].includes(response.situacao)
    || typeof response.resumo !== 'string' || !Array.isArray(response.pendencias)
    || response.pendencias.some(item => typeof item !== 'string')) throw new Error('Response FDP não corresponde ao Request.');
  if (response.situacao !== 'concluida') return { situacao: response.situacao, resumo: response.resumo, pendencias: response.pendencias };
  const result = response.resultado;
  let promocao = null;
  if (result?.promocao != null) {
    const p = result.promocao;
    if (!p || typeof p !== 'object' || !['percent_off','amount_off'].includes(p.tipo_desconto)
      || typeof p.valor_desconto !== 'string' || !/^[0-9]+(?:\.[0-9]{1,6})?$/.test(p.valor_desconto)
      || Number(p.valor_desconto) <= 0 || (p.tipo_desconto === 'percent_off' && (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(p.valor_desconto)))
      || typeof p.idioma !== 'string' || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(p.idioma)
      || !['none','promotion_code','orders_over_amount'].includes(p.tipo_condicao)
      || typeof p.fonte !== 'string' || !p.fonte.trim()) throw new Error('Recurso de promoção inválido ou sem fonte.');
    if (p.modificador_desconto != null && !['none','up_to'].includes(p.modificador_desconto)) throw new Error('Modificador de desconto inválido.');
    const item = texto(p.item,20,'Item da promoção');
    const condicao = String(p.valor_condicao || '').trim();
    if (p.tipo_condicao === 'promotion_code' && !/^[A-Za-z0-9-]{1,20}$/.test(condicao)) throw new Error('Código de promoção inválido.');
    if (p.tipo_condicao === 'orders_over_amount' && (!/^[0-9]+(?:\.[0-9]{1,6})?$/.test(condicao) || Number(condicao)<=0)) throw new Error('Pedido mínimo inválido.');
    promocao = { tipo_desconto:p.tipo_desconto, valor_desconto:p.valor_desconto, modificador_desconto:p.modificador_desconto || 'none', idioma:p.idioma, item, tipo_condicao:p.tipo_condicao, valor_condicao:condicao, fonte:p.fonte.trim() };
  }
  if (!result || !Array.isArray(result.titulos) || !Array.isArray(result.descricoes) || !Array.isArray(result.sitelinks)) throw new Error('Resultado de copy incompleto.');
  const selecionados = list => list.filter(item => item && item.selecionado === true);
  const titles = selecionados(result.titulos);
  const descriptions = selecionados(result.descricoes);
  const links = selecionados(result.sitelinks);
  const traducoes = {};
  const addTranslation=(source,translation)=>{if(typeof source==='string' && typeof translation==='string' && translation.trim()) traducoes[source.trim()]=translation.trim();};
  for(const item of [...titles,...descriptions]) addTranslation(item.texto,item.traducao_pt);
  for(const item of links){addTranslation(item.texto,item.traducao_pt);addTranslation(item.descricao_1,item.descricao_1_pt);addTranslation(item.descricao_2,item.descricao_2_pt);}
  if (![10,12].includes(titles.length) || ![3,5].includes(descriptions.length) || links.length < 1 || links.length > 6) throw new Error('Selecione 10 ou 12 títulos, 3 ou 5 descrições e de 1 a 6 sitelinks.');
  const anchors = new Set();
  const sitelinks = links.map(item => {
    if (typeof item.fragmento !== 'string' || !/^#[1-6]$/.test(item.fragmento) || anchors.has(item.fragmento)) throw new Error('Fragmento de sitelink inválido ou duplicado.');
    anchors.add(item.fragmento);
    return { title: texto(item.texto, 25, 'Sitelink'), description1: texto(item.descricao_1, 35, 'Descrição do sitelink'), description2: texto(item.descricao_2, 35, 'Descrição do sitelink'), anchor: Number(item.fragmento.slice(1)) };
  });
  return { situacao: response.situacao, resumo: response.resumo, pendencias: response.pendencias,
    titulos: titles.map(item => texto(item.texto, 30, 'Título')),
    descricoes: descriptions.map(item => texto(item.texto, 90, 'Descrição')),
    sitelinks, promocao, traducoes };
}
