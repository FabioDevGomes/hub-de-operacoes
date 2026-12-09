import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/google-ads/google-ads-campaign-creation-view.mjs', import.meta.url),'utf8');
test('falha ao salvar antes do envio mostra motivo junto ao botão e interrompe o envio',()=>{
  const start=source.indexOf('    if (!saveActiveCampaignBatch()) {',source.indexOf('  async function uploadCampaignImagesForBatch()'));
  const end=source.indexOf('    campaignImageUploadApplying = true;',start);
  assert.ok(start>0 && end>start);
  const block=source.slice(start,end);
  let rendered=0;
  const ctx={saveActiveCampaignBatch:()=>false,campaignBatchStatus:{textContent:'Não foi possível salvar o lote neste navegador. Confira o espaço disponível.'},campaignImageUploadSelectionError:'',setStatus(){},renderCampaignResult(){rendered++}};
  vm.runInNewContext('(function(){'+block+' throw Error("envio iniciado")})()',ctx);
  assert.match(ctx.campaignImageUploadSelectionError,/Nenhuma imagem foi enviada nesta tentativa/);
  assert.match(ctx.campaignImageUploadSelectionError,/Confira o espaço disponível/);
  assert.equal(rendered,1);
  assert.match(source,/panel\.append\(send\);\s*if \(campaignImageUploadSelectionError\)/);
});
