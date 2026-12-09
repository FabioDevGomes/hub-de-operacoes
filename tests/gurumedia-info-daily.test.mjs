import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseTopPerformers,mergeOffer} from '../src/curadoria/top-performance/top-performance-domain.mjs';
import {prepareGuruMediaCollection,projectGuruMediaCollections} from '../src/curadoria/top-performance/gurumedia-collections-domain.mjs';
import {andamento,deliveryPendingSteps} from '../src/curadoria/top-performance/guru-media-andamento.mjs';
const raw=`GuruMedia
Daily Added Offers
Fresh Today
1 Dec 2026
2
offers added today
All categories, all countries
1 categories · 2 brands · 2 countries
First
Health
34878
First
CTC $37.00
US
+21
Second
Health
34879
Second
US`;
test('daily info parses date, counts and partial countries without inventing payout',()=>{
 const result=parseTopPerformers(raw);assert.equal(result.valid,true);assert.equal(result.listDate,'2026-12-01');assert.equal(result.parsedCount,2);assert.equal(result.offers[0].additionalCountryCount,21);assert.equal(result.offers[0].payout.value,null);
 assert.equal(parseTopPerformers(raw.replace('2\noffers added','3\noffers added')).valid,false);
});
test('info merge preserves existing data and daily capture never marks previous day exited',()=>{
 const parsed=parseTopPerformers(raw), existing={...parsed.offers[0],payout:{value:100,currency:'USD'},badges:{new:true},fullCountries:['US','CA'],commissionOverrideUsd:120};
 const merged=mergeOffer(existing,parsed.offers[0],{collectionId:'a',capturedAt:'2026-12-01'});assert.equal(merged.payout.value,100);assert.equal(merged.commissionOverrideUsd,120);assert.equal(merged.badges.new,true);assert.deepEqual(merged.fullCountries,['US','CA']);
 const first=prepareGuruMediaCollection({parsed,collectionId:'a',capturedAt:'2026-12-01'});
 const next={...parsed,listDate:'2026-12-02',offers:[parsed.offers[1]],parsedCount:1,declaredCount:1};
 const second=prepareGuruMediaCollection({parsed:next,offers:first.updated,collections:[first.collection],snapshots:first.current,collectionId:'b',capturedAt:'2026-12-02'});assert.equal(second.comparison.summary.exited,0);
 const projection=projectGuruMediaCollections(first.updated,[first.collection,second.collection],[...first.current,...second.current]);assert.equal(projection.states.get('34878').get('daily-info').presentInLatestCollection,true);
});
test('missing info commission is a visible pending item without blocking delivery alone',()=>{
 const offer={infoOrigin:true,canonicalProductName:'Produto',affiliateUrl:'https://example.com',payout:{value:null,currency:'USD'}};
 const step=andamento({offer})[0];assert.equal(step.estado,'Pendente');assert.match(step.motivo,/Comissão ainda não definida/);
 assert.ok(!deliveryPendingSteps({offer}).some(x=>x.nome==='Acesso e dados do produto'));
 assert.equal(andamento({offer:{...offer,commissionOverrideUsd:50}})[0].estado,'Concluída');
});
