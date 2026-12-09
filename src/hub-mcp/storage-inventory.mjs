export async function getStorageInventory(storage, estimate, args = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(k=>!['limit','offset'].includes(k))) throw new Error('Parâmetros inválidos para inventário.');
  const limit=args.limit??25,offset=args.offset??0;
  if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0)throw new Error('Paginação inválida.');
  if(!storage||typeof storage.key!=='function'||typeof storage.getItem!=='function')throw new Error('localStorage indisponível.');
  const items=[];let total=0;
  for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key===null)continue;const value=storage.getItem(key);if(value===null)continue;const characters=key.length+value.length;total+=characters;items.push({key,characters})}
  items.sort((a,b)=>b.characters-a.characters||a.key.localeCompare(b.key));
  let originEstimate=null;try{if(typeof estimate==='function'){const value=await estimate();if(Number.isFinite(value?.usage)&&Number.isFinite(value?.quota))originEstimate={usageBytes:value.usage,quotaBytes:value.quota}}}catch{}
  return {localStorage:{totalCharacters:total,estimatedLimitCharacters:5*1024*1024,keyCount:items.length,offset,returnedCount:Math.min(limit,Math.max(0,items.length-offset)),nextOffset:offset+limit<items.length?offset+limit:null,items:items.slice(offset,offset+limit)},originEstimate,limitations:['A contagem de caracteres é uma estimativa da capacidade do localStorage, não uma medição de bytes.','A estimativa de origem reúne tecnologias de armazenamento; não discrimina o tamanho de cada banco IndexedDB.','Nenhum conteúdo de valores é retornado.']};
}
