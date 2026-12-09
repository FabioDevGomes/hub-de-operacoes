export function buildCopyFdpInstruction({requestPath,product,deliveryId}) {
  const path=String(requestPath||'').trim(), id=String(deliveryId||'').trim(), name=String(product||'').trim();
  if(!path || !id)throw new Error('Identificação do Request FDP incompleta.');
  return [
    'Processe o Request FDP de copy de campanha abaixo e prepare a Response para minha revisão no Hub.',
    name ? 'Produto: '+name : '',
    'Entrega: '+id,
    'Request: '+path,
    'Leia o Request e siga as instruções e o contexto da oferta. Use o feedback de escolhas anteriores como referência, sem tratá-lo como fatos da oferta atual.',
    'Pesquise e use somente condições comprovadas, considere palavras-chave, promoção e envio rápido conforme a oferta, e sinalize divergências ou pendências.',
    'Preserve respostas anteriores, grave a nova Response no local do protocolo e avise quando eu puder recebê-la. Não crie nem publique campanhas.'
  ].filter(Boolean).join('\n');
}
export async function copyCopyFdpInstruction(message,writeText) {
  if(typeof writeText!=='function')return false;
  try {await writeText(message);return true;} catch {return false;}
}

