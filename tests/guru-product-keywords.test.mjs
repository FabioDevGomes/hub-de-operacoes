import test from 'node:test';
import assert from 'node:assert/strict';
import {productKeywordSuggestions} from '../src/curadoria/top-performance/guru-product-keywords.mjs';

test('reúne candidatas do mesmo produto e eventos de campanhas identificadas',()=>{
 const offer={offerId:'1',productKey:'produto',productName:'Produto'},other={offerId:'2',productKey:'produto',keywordCandidateReasons:{positive:[{term:'[produto]',reason:'Marca'}]}},unrelated={offerId:'3',productKey:'outro'};
 const result=productKeywordSuggestions({offer,offers:[offer,other,unrelated],trends:[{offerId:'2',keywordCandidates:['[produto]']},{offerId:'3',keywordCandidates:['[outro]']}],images:[{offerId:'2',negativeKeywordCandidates:['"gratis"']}],base:{campanhas:[{id:'a',name:'Produto'},{id:'b',name:'Outro'}],observacoes_diario:[{campanha_id:'a',eventos:[{tipo:'google_ads_campaign_keyword_added',kind:'negative',source:'search_terms',term:'falso',match_type:'PHRASE'}]},{campanha_id:'b',eventos:[{tipo:'google_ads_campaign_keyword_added',kind:'negative',source:'search_terms',term:'outro',match_type:'EXACT'}]}]},campaignProductName:c=>c.name});
 assert.deepEqual(result.positive.map(x=>[x.term,x.reason]),[['[produto]','Marca']]);
 assert.deepEqual(result.negative.map(x=>x.term),['"gratis"','"falso"']);
 assert.match(result.negative[1].reason,/durante os testes/);
});

test('não associa nomes parecidos ou eventos de criação de campanha',()=>{
 const offer={productKey:'produto',productName:'Produto'};
 const result=productKeywordSuggestions({offer,offers:[offer],base:{campanhas:[{id:1,name:'Produto plus'},{id:2,name:'Produto'}],observacoes_diario:[{campanha_id:1,eventos:[{tipo:'google_ads_campaign_keyword_added',kind:'positive',source:'search_terms',term:'errado',match_type:'EXACT'}]},{campanha_id:2,eventos:[{tipo:'google_ads_campaign_keyword_added',kind:'positive',source:'campaign_creation',term:'inicial',match_type:'EXACT'}]}]},campaignProductName:c=>c.name});
 assert.deepEqual(result,{positive:[],negative:[]});
});
