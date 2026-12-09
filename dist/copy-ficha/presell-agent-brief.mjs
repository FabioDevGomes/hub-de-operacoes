export function buildAgentBrief({ product, deliveryId, country, platform, affiliateUrl, managerName, subdomainPrefix = '', accounts = [] }) {
  const name = String(product || '').trim(), id = String(deliveryId || '').trim();
  if (!name || !id) throw new Error('Abra uma entrega com produto identificado.');
  const link = String(affiliateUrl || '').trim();
  if (link) {
    let parsed;
    try { parsed = new URL(link); } catch { throw new Error('O link de afiliado da entrega é inválido.'); }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('O link de afiliado da entrega é inválido.');
  }
  const prefix = String(subdomainPrefix || '').trim().toLowerCase();
  if (prefix && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(prefix)) throw new Error('O subdomínio deve conter apenas letras, números e hífens, sem hífen no início ou no fim.');
  const lines = [
    'Criar uma pré-sell para esta entrega do Hub:',
    `Produto: ${name}`,
    `Identificador da entrega: ${id}`,
    `País: ${String(country || '').trim() || 'pendente de confirmação'}`,
    `Plataforma: ${String(platform || '').trim() || 'pendente de confirmação'}`,
    `Link de afiliado completo: ${link || 'pendente de confirmação'}`,
    `MCC: ${String(managerName || '').trim() || 'não selecionada'}`,
    `Prefixo do subdomínio escolhido: ${prefix || 'NÃO INFORMADO — pergunte ao usuário antes de criar a pré-sell.'}`,
    'Contas selecionadas:',
  ];
  if (!accounts.length) lines.push('- Nenhuma; seleção pendente.');
  else for (const account of accounts) {
    const accountId = String(account.accountId || '');
    if (!/^\d{10}$/.test(accountId)) throw new Error('Uma conta selecionada tem identificação inválida.');
    lines.push(`- ${String(account.name || 'Conta').trim()} · ${accountId} · domínio: ${String(account.domain || '').trim() || 'pendente'} · URL da pré-sell: ${String(account.url || '').trim() || 'pendente'}`);
  }
  lines.push('', prefix ? 'Use o prefixo escolhido com o domínio de cada conta selecionada; confirme os destinos antes de publicar.' : 'Não inicie a criação da pré-sell antes de receber o prefixo escolhido pelo usuário.', 'Pesquise a jornada autorizada e confira as condições atuais. Crie uma prévia responsiva no padrão de modal combinado, sem inventar preços, benefícios ou depoimentos. Preserve integralmente o link de afiliado e seus parâmetros. Use um link HTML <a href> direto para a oferta em cada CTA, de forma que o rastreador consiga capturar o clique; não substitua o destino por navegação apenas em JavaScript. Marque os links de oferta GuruMedia com data-track-gurumedia e os da ClickBank com data-track-clickbank. Salve os arquivos em uma pasta-base dentro da pasta de produtos configurada no Hub, com index.html na raiz, e informe o caminho completo dessa pasta para análise no Hub. Prepare a página para revisão antes de qualquer publicação.');
  return lines.join('\n');
}
