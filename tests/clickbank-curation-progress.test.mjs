import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clickBankPendingSteps,clickBankProgressContext} from '../src/curadoria/clickbank-top-offers/clickbank-curation-progress.mjs';
import {assinaturas} from '../src/curadoria/top-performance/guru-media-andamento.mjs';
const item={offerKey:'synthetic',offerName:'Synthetic',average:100};
const meta={affiliateLink:'https://example.com/',canonicalProductName:'Synthetic',salesPageType:'tsl',commissionUsd:100,trendsChartImage:new Blob(['x'],{type:'image/png'}),curationProgressConfirmations:{imageSearch:true}};
const trend={assessments:[{status:'up',capturedAt:'2026-12-08T10:00:00Z'}],keywordCandidates:['"synthetic"']};
const images={assessments:[],negativeKeywordCandidates:['other']};
test('etapas pendentes da ClickBank acompanham a revisão e as alterações nas candidatas',()=>{
 const context=clickBankProgressContext(item,meta,trend,images,{});
 assert.ok(clickBankPendingSteps(item,meta,trend,images,{}).some(x=>x.nome==='Palavras-chave'));
 const confirmed={...meta,curationProgressConfirmations:{...meta.curationProgressConfirmations,keywords:assinaturas(context).palavras}};
 assert.deepEqual(clickBankPendingSteps(item,confirmed,trend,images,{}),[]);
 assert.ok(clickBankPendingSteps(item,confirmed,{...trend,keywordCandidates:[...trend.keywordCandidates,'"nova"']},images,{}).some(x=>x.nome==='Palavras-chave'));
 assert.ok(clickBankPendingSteps(item,{...confirmed,canonicalProductName:''},trend,images,{}).some(x=>x.nome==='Acesso e dados do produto'));
});
