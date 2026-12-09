(function(global){
  'use strict';
  const fail=()=>{throw new Error('O Diário mudou em outra aba e não foi possível mesclar com segurança. Atualize a base e tente novamente.')};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function mergeObject(a,b){
    if(same(a,b))return a;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b))return fail();
    const out={...a};for(const [key,value] of Object.entries(b)){if(!Object.hasOwn(out,key))out[key]=value;else if(!same(out[key],value))out[key]=mergeObject(out[key],value)}return out;
  }
  function mergeEvents(a,b){
    const out=[...a],byId=new Map();
    for(let i=0;i<out.length;i++){const id=out[i]?.id;if(id!=null&&id!==''){const key=String(id);if(byId.has(key))fail();byId.set(key,i)}}
    for(const event of b){const id=event?.id,key=id==null||id===''?null:String(id);if(key&&byId.has(key)){const i=byId.get(key);out[i]=mergeObject(out[i],event)}else if(!key&&out.some(item=>same(item,event)))continue;else{if(key)byId.set(key,out.length);out.push(event)}}return out;
  }
  const revision=record=>{const value=record.revisao??0;if(!Number.isSafeInteger(value)||value<0)fail();return value};
  const text=record=>record.texto??'';
  function array(value){if(value==null)return[];if(!Array.isArray(value))fail();return value}
  function mergeRecord(stored,incoming){
    const oldRev=revision(stored),newRev=revision(incoming),oldText=text(stored),newText=text(incoming);
    if(typeof oldText!=='string'||typeof newText!=='string')fail();
    const history=mergeEvents(array(stored.historico),array(incoming.historico)),historyTexts=new Map();
    for(const item of history){if(!Number.isSafeInteger(item?.revisao)||typeof item?.texto!=='string')fail();if(historyTexts.has(item.revisao)&&historyTexts.get(item.revisao)!==item.texto)fail();historyTexts.set(item.revisao,item.texto)}
    if(oldRev===newRev&&oldText!==newText)fail();
    if(oldRev!==newRev){const low=oldRev<newRev?stored:incoming,high=oldRev<newRev?incoming:stored,lowRev=revision(low);if(text(low)!==text(high)&&!(lowRev===0&&text(low)==='')&&!array(high.historico).some(item=>item?.revisao===lowRev&&item?.texto===text(low)))fail()}
    const chosen=newRev>oldRev?incoming:stored,out={...stored,...chosen},reserved=new Set(['campanha_id','data','texto','revisao','eventos','historico','atualizado_em']);
    for(const [key,value] of Object.entries(incoming)){if(reserved.has(key))continue;if(!Object.hasOwn(stored,key))out[key]=value;else out[key]=mergeObject(stored[key],value)}
    out.eventos=mergeEvents(array(stored.eventos),array(incoming.eventos));out.historico=history;
    if(String(incoming.atualizado_em||'')>String(stored.atualizado_em||''))out.atualizado_em=incoming.atualizado_em;else if(stored.atualizado_em!=null)out.atualizado_em=stored.atualizado_em;
    return out;
  }
  function merge(stored,incoming){
    const out=[...array(stored)],keys=new Map();
    const keyFor=record=>{if(!record||record.campanha_id==null||record.campanha_id===''||typeof record.data!=='string'||!record.data)fail();return JSON.stringify([String(record.campanha_id),record.data])};
    for(let i=0;i<out.length;i++){const key=keyFor(out[i]);if(keys.has(key))fail();keys.set(key,i)}
    const incomingKeys=new Set();for(const record of array(incoming)){const key=keyFor(record);if(incomingKeys.has(key))fail();incomingKeys.add(key);if(keys.has(key)){const index=keys.get(key);out[index]=mergeRecord(out[index],record)}else{keys.set(key,out.length);out.push(record)}}return out;
  }
  global.ProductDiaryObservationMerge=Object.freeze({merge});
})(typeof window==='object'?window:globalThis);
