import test from 'node:test';
import assert from 'node:assert/strict';
import {andamento,assinaturas,deliveryPendingSteps} from '../src/curadoria/top-performance/guru-media-andamento.mjs';
const trend={assessments:[{status:'no_data',date:'2026-11-27',capturedAt:'2026-11-27T12:00:00Z'}],salesPageType:'quiz'};
const images={assessments:[{country:'US',status:'mixed'}],negativeKeywordCandidates:[]};
const offer={offerId:'test',canonicalProductName:'Produto',affiliateUrl:'https://example.org/affiliate',countriesVisible:['US'],imageCountrySelection:['US'],curationProgressConfirmations:{imageSearch:'registrada'}};
const base={offer,trend,images,decision:{},countries:['US']};
test('tipo de página selecionado conclui a etapa sem confirmação manual',()=>{assert.equal(andamento(base).find(x=>x.nome==='Página').estado,'Concluída');assert.deepEqual(deliveryPendingSteps(base).map(x=>x.nome),['Palavras-chave'])});
test('ausência ou tipo não reconhecido mantém página pendente',()=>{for(const tipo of ['',null,'desconhecido']){const ctx={...base,trend:{...trend,salesPageType:tipo}};assert.equal(andamento(ctx).find(x=>x.nome==='Página').estado,'Pendente')}});
test('tipos de página, inclusive VSL, concluem a etapa de página',()=>{for(const tipo of ['quiz','tsl','dtc','dtc + tsl','dtc + quiz','vsl']){const ctx={...base,trend:{...trend,salesPageType:tipo}};assert.equal(andamento(ctx).find(x=>x.nome==='Página').estado,'Concluída')}});
test('libera quando todas as cinco etapas estão concluídas',()=>{const sig=assinaturas(base);const ctx={...base,offer:{...offer,curationProgressConfirmations:{imageSearch:'registrada',page:sig.pagina,keywords:sig.palavras}}};assert.deepEqual(deliveryPendingSteps(ctx),[])});
test('DTC conclui as mesmas etapas quando todas são validadas',()=>{const dtcTrend={...trend,salesPageType:'dtc'},sig=assinaturas({...base,trend:dtcTrend});const ctx={...base,trend:dtcTrend,offer:{...offer,curationProgressConfirmations:{imageSearch:'registrada',page:sig.pagina,keywords:sig.palavras}}};assert.deepEqual(deliveryPendingSteps(ctx),[])});
test('avaliação anterior não substitui a abertura de uma pesquisa',()=>{
 const ctx={...base,offer:{...offer,curationProgressConfirmations:{} }};
 const step=andamento(ctx).find(x=>x.nome==='Google Imagens');
 assert.equal(step.estado,'Pendente');assert.match(step.motivo,/Abra uma pesquisa/);
});
test('uma pesquisa aberta conclui Imagens mesmo com avaliações pendentes',()=>{
 const ctx={...base,offer:{...offer,imageCountrySelection:['US','DE']},countries:['US','DE'],images:{assessments:[]}};
 assert.equal(andamento(ctx).find(x=>x.nome==='Google Imagens').estado,'Concluída');
});

test('DTC mantém as três validações pendentes quando faltam dados',()=>{const ctx={offer:{...offer,curationProgressConfirmations:{}},trend:{salesPageType:'dtc',assessments:[]},images:{},decision:{}};assert.deepEqual(deliveryPendingSteps(ctx).map(x=>x.nome),['Google Trends','Google Imagens','Palavras-chave'])});
