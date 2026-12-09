import test from 'node:test';
import assert from 'node:assert/strict';
import {buildNormalizationRequest,validateNormalizationResult,applyNormalizedImages,selectNormalizedPreview} from '../src/copy-ficha/presell-normalization.mjs';
const image=(name,identity)=>({path:`C:/assets/${name}.png`,identity:identity.repeat(64)});
const base=()=>({deliveryId:'delivery-test',product:'Luvas',device:'mobile',images:{desktop:image('original','a'),mobile:image('original','a')},framing:{values:{desktopX:50,desktopY:50,desktopZoom:100,mobileX:50,mobileY:50,mobileZoom:121}}});
test('normalização aceita zoom até 300%',()=>{const x=base();x.framing.values.mobileZoom=300;assert.equal(buildNormalizationRequest(x).framing.mobileZoom,300);x.framing.values.mobileZoom=301;assert.throws(()=>buildNormalizationRequest(x),/Enquadramento inválido/)});
test('normalização aceita horizontal até −100 sem alterar o limite vertical',()=>{const x=base();x.framing.values.desktopX=-100;x.framing.values.mobileX=-100;assert.equal(buildNormalizationRequest(x).framing.mobileX,-100);x.framing.values.desktopY=-1;assert.throws(()=>buildNormalizationRequest(x),/Enquadramento inválido/)});
test('solicita somente celular e inclui instruções e enquadramentos',()=>{const r=buildNormalizationRequest(base());assert.deepEqual(r.devices,['mobile']);assert.equal(r.framing.mobileZoom,121);assert.ok(r.instructions.some(x=>x.includes('Preserve o produto original')))});
test('resposta de celular preserva a imagem do computador',()=>{const request={...buildNormalizationRequest(base()),exchangeId:'e'.repeat(32)};const updated={device:'mobile',...image('derivada','b')};const result={deliveryId:request.deliveryId,exchangeId:request.exchangeId,situacao:'concluida',images:[updated]};const changes=validateNormalizationResult(request,result);const next=applyNormalizedImages(request.images,changes);assert.deepEqual(next.desktop,request.images.desktop);assert.equal(next.mobile.identity,'b'.repeat(64));assert.throws(()=>validateNormalizationResult(request,{...result,images:[{...updated,device:'desktop'}]}));assert.throws(()=>validateNormalizationResult(request,{...result,exchangeId:'wrong'}))});
test('pede ambos e rejeita entrada incompleta',()=>{const input=base();input.device='both';assert.deepEqual(buildNormalizationRequest(input).devices,['desktop','mobile']);delete input.images.mobile;assert.throws(()=>buildNormalizationRequest(input));});

test('alternar a imagem preserva a referência e a seleção do outro dispositivo',()=>{
 const record={baseIdentity:'original',devices:{desktop:{path:'desk.png',active:true},mobile:{path:'mobile.png',active:true}}};
 const original=selectNormalizedPreview(record,['mobile'],false);assert.equal(original.devices.mobile.active,false);assert.equal(original.devices.desktop.active,true);assert.equal(record.devices.mobile.active,true);assert.equal(original.devices.mobile.path,'mobile.png');
 const normalized=selectNormalizedPreview(original,['mobile'],true);assert.equal(normalized.devices.mobile.active,true);assert.equal(normalized.devices.desktop.active,true);
 assert.throws(()=>selectNormalizedPreview(record,['tablet'],false));
});

test('referência opcional acompanha a normalização e orienta o FAQ do computador',()=>{
 const input=base();input.device='desktop';input.faqReference='C:/refs/destaques.png';const result=buildNormalizationRequest(input);
 assert.equal(result.faqReference,input.faqReference);assert.ok(result.instructions.some(s=>s.includes('referência visual do FAQ')&&s.includes('fontes da oferta')));
 const without=buildNormalizationRequest({...input,faqReference:''});assert.equal('faqReference' in without,false);
});
