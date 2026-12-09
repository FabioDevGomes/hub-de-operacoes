import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseCampaignPreviews,simulatePreviewRetention} from '../src/hub-mcp/preview-retention.mjs';
const P='hub.google-ads.campaign-creation.previews:v1', B='hub.google-ads.campaign-creation.batches:v1', D='hub.google-ads.campaign-creation.drafts:v1';
test('simulação preserva vinculações, tentativas e rascunho ativo sem gravar',()=>{
 const base={id:'a',draftId:'d',invalidatedAt:'2020-01-01T00:00:00Z',entries:[{creationAttempts:[],secret:'private'}]};
 const values=new Map([[P,JSON.stringify({schemaVersion:1,previews:[base,{...base,id:'b',batchId:'lot'},{...base,id:'c',draftId:'active'},{...base,id:'d',entries:[{creationAttempts:[{state:'uncertain'}]}]}]})],[B,JSON.stringify({schemaVersion:1,batches:[{id:'lot'}]})],[D,JSON.stringify({schemaVersion:1,activeDraftId:'active',drafts:[]})]]);
 const storage={getItem:k=>values.get(k)??null,setItem(){throw Error('gravação indevida')}};const out=simulatePreviewRetention(storage,{days:30});assert.equal(out.candidates.count,1);assert.equal(out.preserved.count,3);assert.equal(out.preservationReasons.vinculada_a_lote,1);assert.equal(out.preservationReasons.possui_tentativas,1);assert.equal(out.preservationReasons.rascunho_ativo,1);assert.equal(JSON.stringify(out).includes('private'),false);assert.equal(diagnoseCampaignPreviews(storage).total,4);assert.throws(()=>simulatePreviewRetention(storage,{days:0}));
});
test('dados inválidos são recusados',()=>assert.throws(()=>diagnoseCampaignPreviews({getItem:()=>'{'}),/ilegível/));
