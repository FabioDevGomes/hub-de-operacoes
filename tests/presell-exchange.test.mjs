import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESELL_CHECKLIST_FIELDS } from '../src/copy-ficha/presell-response-checklist.mjs';
const completeChecklist=()=>Object.fromEntries(PRESELL_CHECKLIST_FIELDS.map(key=>[key,{situacao:'concluido',observacao:''}]));
import {buildExchangeSnapshot,validateExchangeResult,matchesExchangeSnapshot} from '../src/copy-ficha/presell-exchange.mjs';
const make=()=>({deliveryId:'delivery-test',product:'Example',affiliateUrl:'https://example.org/x',platform:'gurumedia',framing:{imageIdentity:'a'.repeat(64),values:{desktopX:50,desktopY:50,desktopZoom:138,mobileX:50,mobileY:50,mobileZoom:104}},accounts:[{accountId:'1234567890',accountName:'Account',hpanelDomain:'example.com',publicUrl:'https://product.example.com',productKey:'example-7890'}]});
test('aceita zoom de 300% e rejeita acima do limite',()=>{const x=make();x.framing.values.desktopZoom=300;x.framing.values.mobileZoom=300;assert.equal(buildExchangeSnapshot(x).framing.values.desktopZoom,300);x.framing.values.mobileZoom=301;assert.throws(()=>buildExchangeSnapshot(x),/Enquadramento inválido/)});
test('aceita posição horizontal negativa até −100 nos dois dispositivos',()=>{const x=make();x.framing.values.desktopX=-100;x.framing.values.mobileX=-100;assert.equal(buildExchangeSnapshot(x).framing.values.desktopX,-100);x.framing.values.mobileX=-101;assert.throws(()=>buildExchangeSnapshot(x),/Enquadramento inválido/)});
test('snapshot mínimo preserva identidade e enquadramento',()=>{const s=buildExchangeSnapshot(make());assert.equal(s.framing.values.desktopZoom,138);assert.equal(s.targets[0].publicUrl,'https://product.example.com');});
test('recusa duplicação, destino estranho e dados incompletos',()=>{let x=make();x.accounts.push(x.accounts[0]);assert.throws(()=>buildExchangeSnapshot(x));x=make();x.accounts[0].publicUrl='https://other.test';assert.throws(()=>buildExchangeSnapshot(x));x=make();delete x.framing.values.mobileZoom;assert.throws(()=>buildExchangeSnapshot(x));});
test('associa somente resultado da mesma entrega, conta, domínio e assinatura',()=>{const s=buildExchangeSnapshot(make());const r={schemaVersion:1,deliveryId:s.deliveryId,verificacao:completeChecklist(),pages:[{...s.targets[0],ready:true,sourceDirectory:'x',fingerprint:'A'.repeat(64)}]};assert.equal(validateExchangeResult(s,r).targets.length,1);assert.throws(()=>validateExchangeResult(s,{...r,deliveryId:'delivery-other'}));assert.throws(()=>validateExchangeResult(s,{...r,pages:[{...r.pages[0],publicUrl:'https://wrong.example.com'}]}));});
test('recusa prefixo vazio, URL com caminho ou subdomínio aninhado',()=>{for(const candidate of ['https://.example.com','https://one.two.example.com','https://product.example.com/path']){const x=make();x.accounts[0].publicUrl=candidate;assert.throws(()=>buildExchangeSnapshot(x));}});
test('exporta prefixo, pasta e tamanhos do logotipo e mantém comparação com contexto antigo',()=>{const x=make();x.subdomainPrefix='item';x.sourceDirectory='C:/prod/base';x.logoSizes={desktop:92,mobile:74};const s=buildExchangeSnapshot(x);assert.equal(s.subdomainPrefix,'item');assert.equal(s.logoSizes.mobile,74);const {subdomainPrefix,sourceDirectory,logoSizes,...old}=s;assert.equal(matchesExchangeSnapshot(old,s),true);assert.equal(matchesExchangeSnapshot(s,{...s,logoSizes:{desktop:100,mobile:74}}),false)});
test('orienta continuidade do cenário sem duplicar o produto, preservando requisições antigas',()=>{const s=buildExchangeSnapshot(make());assert.ok(s.instructions.some(x=>x.includes('sem repetir produto ou cena')));assert.ok(s.instructions.some(x=>x.includes('FAQ aberto')));assert.equal(matchesExchangeSnapshot({...s,instructions:['instrução anterior']},s),true)});

test('exige arquivo único para a imagem do modal e separa a captura da oferta',()=>{const s=buildExchangeSnapshot(make());assert.ok(s.instructions.some(x=>x.includes('única imagem final contínua') && x.includes('não use imagem adicional')));assert.ok(s.instructions.some(x=>x.includes('captura da oferta atrás do modal')))});

test('resumo anterior é informativo e não invalida um request existente',()=>{const s=buildExchangeSnapshot(make());const saved={...s,ultimaResponse:{numero:1,resumo:'Ajuste anterior'}};assert.equal(matchesExchangeSnapshot(saved,s),true);assert.equal(matchesExchangeSnapshot(saved,{...s,product:'Outro'}),false)});

test('orienta a conta com URL pública ausente ou inválida',()=>{const x=make();x.accounts[0].publicUrl='';assert.throws(()=>buildExchangeSnapshot(x),/Informe a URL pública da pré-sell para a conta/);x.accounts[0].publicUrl='abc';assert.throws(()=>buildExchangeSnapshot(x),/Informe uma URL pública HTTPS válida para a conta/)});

test('snapshot inclui imagens independentes e orienta a página preparada',()=>{
 const x=make();x.framing.imageIdentities={desktop:'a'.repeat(64),mobile:'b'.repeat(64)};x.assets={productImages:{desktop:'C:/desktop.png',mobile:'C:/mobile.png'}};
 const result=buildExchangeSnapshot(x);assert.equal(result.framing.imageIdentities.mobile,'b'.repeat(64));assert.equal(result.assets.productImages.mobile,'C:/mobile.png');assert.ok(result.instructions.some(s=>s.includes('produto-modal-mobile.png')));
 delete x.assets.productImages.mobile;assert.throws(()=>buildExchangeSnapshot(x),/Imagens por dispositivo/);
});

test('Response nova exige a lista completa e Responses antigas continuam válidas',()=>{
 const s=buildExchangeSnapshot(make()),page={...s.targets[0],ready:true,sourceDirectory:'x',fingerprint:'A'.repeat(64)};
 const result={schemaVersion:1,deliveryId:s.deliveryId,pages:[page],verificacao:completeChecklist()};
 assert.equal(validateExchangeResult(s,result).verificacao.imagem.situacao,'concluido');
 const bad=completeChecklist();bad.celular_aberto={situacao:'pendente',observacao:'Não conferido'};assert.throws(()=>validateExchangeResult(s,{...result,verificacao:bad}),/pendente/);
 const {checklistVersion,...old}=s;assert.doesNotThrow(()=>validateExchangeResult(old,{...result,verificacao:undefined}));
});

test('referência opcional integra a Request de criação sem alterar formato antigo vazio',()=>{
 const input=make();input.assets={faqReference:'C:/refs/destaques.png'};const result=buildExchangeSnapshot(input);
 assert.equal(result.assets.faqReference,input.assets.faqReference);assert.ok(result.instructions.some(s=>s.includes('referência dos destaques')&&s.includes('fontes da oferta')));
 const without=buildExchangeSnapshot(make());assert.equal('faqReference' in without.assets,false);
});
