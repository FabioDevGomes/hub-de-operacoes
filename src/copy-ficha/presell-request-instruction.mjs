export function buildPresellRequestInstruction({deliveryId, requestPath}) {
  if (typeof deliveryId !== 'string' || !/^delivery-[A-Za-z0-9-]{1,100}$/.test(deliveryId) || typeof requestPath !== 'string' || !requestPath.trim() || /[\r\n]/.test(requestPath)) throw new Error('Dados da Request FDP inválidos.');
  return 'Processe esta Request FDP de criação da pré-sell. Leia a solicitação, suas instruções e arquivos; prepare o HTML e disponibilize a Response para revisão no Hub. Preserve imagens, enquadramento aprovado, links e tracking. Não publique nem altere campanhas.\n\nEntrega: '+deliveryId+'\nRequest: '+requestPath.trim();
}
export async function copyPresellRequestInstruction(message, writeText) {
  if (typeof writeText !== 'function') return false;
  try { await writeText(message); return true; } catch { return false; }
}
