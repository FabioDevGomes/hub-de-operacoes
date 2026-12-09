import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';
import {createRoot,format} from './helpers/view-dom.mjs';

const context=vm.createContext({window:{},structuredClone,queueMicrotask});
for(const file of ['database.js','product-diary/domain.js','product-diary/cpa-adjustment-domain.js','product-diary/budget-adjustment-domain.js','product-diary/observation-domain.js','product-diary/observation-merge.js','product-diary/observation-storage.js','product-diary/view.js']){
  vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
}
const {ProductDiaryObservations:domain,ProductDiaryObservationStorage:storage,ProductDiaryView:view,ProductDiaryDomain:diary,ProductDiaryCpaAdjustmentDomain:cpaDomain,CampaignDatabase:database}=context.window;
const date='2026-10-02',now='2026-10-06T12:00:00.000Z';
const base=()=>({schema:database.SCHEMA,campanhas:[{id:'a',nome_exibicao:'Mesmo nome',status:'pausada'},{id:'b',nome_exibicao:'Mesmo nome',status:'ativa'}],
  diario:[{campanha_id:'a',data:date,celulas:{A:{value:date},Q:{value:'Pausada'},O:{value:12},P:{value:30},F:{value:1}}}],
  manifesto_atual:{campanhas:[]},vendas_provisorias:[],event_log:[],atualizado_em:'antes',other:{preserved:true}});
const input=(text='Texto revisado',campaignId='a',expectedRevision=0)=>({campaignId,date,text,expectedRevision});
test('saldo da avaliação é preservado na pausa negativa e não é inventado em eventos antigos',()=>{
  const event={campaignId:'a',occurredAtUtc:'2026-11-06T03:20:00.000Z',rule:'negative_remaining',remainingAtEvaluation:-2.05};
  const first=domain.appendAutomaticPauseEvent(base(),event),saved=domain.observationFor(first,'a','2026-11-06').eventos[0];
  assert.equal(saved.saldo_avaliacao_brl,-2.05);
  const repeated=domain.appendAutomaticPauseEvent(first,{...event,remainingAtEvaluation:-5});
  assert.equal(domain.observationFor(repeated,'a','2026-11-06').eventos[0].saldo_avaliacao_brl,-2.05);
  for(const value of [undefined,null,0,5,NaN])assert.equal(domain.observationFor(domain.appendAutomaticPauseEvent(base(),{...event,remainingAtEvaluation:value}),'a','2026-11-06').eventos[0].saldo_avaliacao_brl,undefined);
  assert.equal(domain.observationFor(domain.appendAutomaticPauseEvent(base(),{...event,rule:'campaign_age'}),'a','2026-11-06').eventos[0].saldo_avaliacao_brl,undefined);
});
test('pausa por dias sem impressões preserva o limite usado e aceita repetição sem substituí-lo',()=>{
  const event={campaignId:'a',occurredAtUtc:'2026-11-06T03:20:00.000Z',rule:'campaign_zero_impressions',thresholdDays:8};
  const first=domain.appendAutomaticPauseEvent(base(),event);
  assert.equal(domain.observationFor(first,'a','2026-11-06').eventos[0].limite_dias,8);
  const repeated=domain.appendAutomaticPauseEvent(first,{...event,thresholdDays:12});
  assert.equal(domain.observationFor(repeated,'a','2026-11-06').eventos[0].limite_dias,8);
  const missing=domain.appendAutomaticPauseEvent(base(),{...event,thresholdDays:undefined});
  assert.equal(domain.observationFor(missing,'a','2026-11-06').eventos[0].limite_dias,undefined);
});
test('exceções aplicadas e removidas ficam no Diário da campanha sem duplicação',()=>{
  const original=base(),event={campaignId:'a',occurredAtUtc:'2026-11-06T03:20:00.000Z',addedRules:['campaign_age'],removedRules:['negative_remaining']};
  const first=domain.appendPauseExceptionEvent(original,event),second=domain.appendPauseExceptionEvent(first,event);
  assert.equal(first,second);assert.equal(original.observacoes_diario,undefined);
  const saved=domain.observationFor(first,'a','2026-11-06').eventos[0];
  assert.equal(saved.tipo,'google_ads_pause_exceptions');assert.deepEqual([...saved.regras_adicionadas],['campaign_age']);assert.deepEqual([...saved.regras_removidas],['negative_remaining']);
  assert.equal(domain.appendPauseExceptionEvent(first,{...event,addedRules:[],removedRules:[]}),first);
});
test('CPA and budget events preserve the source base without cloning unrelated records',()=>{
  const original=base(),before=JSON.stringify(original);
  const cpa=domain.appendCpaAdjustmentEvent(original,{campaignId:'a',verifiedAtUtc:'2026-11-06T03:20:00Z',direction:'increase',previousTargetCpaMicros:1000000,targetCpaMicros:1020000,commissionTargetCents:10000,currencyCode:'USD'});
  const budget=domain.appendBudgetAdjustmentEvent(cpa,{campaignId:'a',verifiedAtUtc:'2026-11-06T03:21:00Z',direction:'increase',previousBudgetAmountMicros:10000000,budgetAmountMicros:10500000,currencyCode:'USD',percentage:5});
  assert.equal(JSON.stringify(original),before);
  assert.equal(cpa.diario,original.diario);
  assert.equal(budget.diario,original.diario);
  assert.equal(domain.observationFor(cpa,'a','2026-11-06').eventos.length,1);
  assert.equal(domain.observationFor(budget,'a','2026-11-06').eventos.length,2);
});
test('aumentos de orçamento de 20% e 50% podem ser registrados sem admitir reduções equivalentes',()=>{
  for(const percentage of [20,50]){
    const request={campaignId:'a',verifiedAtUtc:'2026-11-06T03:21:00Z',direction:'increase',previousBudgetAmountMicros:100000000,budgetAmountMicros:100000000*(1+percentage/100),currencyCode:'USD',percentage};
    const result=domain.appendBudgetAdjustmentEvent(base(),request);
    const event=domain.observationFor(result,'a','2026-11-06').eventos[0];
    assert.equal(event.percentual_ajuste,percentage);assert.equal(event.direcao,'increase');
    assert.throws(()=>domain.appendBudgetAdjustmentEvent(base(),{...request,direction:'decrease',budgetAmountMicros:100000000*(1-percentage/100)}));
  }
});
test('CPA previews support independent 2 and 4 percentage-point steps',()=>{
  const adjustment={targetCpaMicros:27_600_000,commissionCents:4_600,commissionCurrency:'USD',currencyCode:'USD'};
  assert.deepEqual(JSON.parse(JSON.stringify(cpaDomain.supportedStepPercentages)),[2,4,6,8]);
  assert.equal(cpaDomain.defaultStepPercentagePoints,2);
  assert.equal(cpaDomain.createPreview(adjustment,'increase').targetCpaMicros,28_520_000,'o passo legado continua em 2 pontos');
  assert.equal(cpaDomain.createPreview(adjustment,'increase',4).targetCpaMicros,29_440_000);
  assert.equal(cpaDomain.createPreview(adjustment,'decrease',4).targetCpaMicros,25_760_000);
  assert.equal(cpaDomain.createPreview(adjustment,'increase',3),null,'passos fora da lista permitida são recusados');
});
test('latest confirmed budget adjustment is used until a newer API snapshot arrives',()=>{
  const snapshot={budgetAmountMicros:'19170000',currencyCode:'USD',observedAtUtc:'2026-11-20T12:00:00.000Z',budgetResource:'customers/1234567890/campaignBudgets/10'},
    observations=[{campanha_id:'a',eventos:[
      {tipo:'google_ads_budget_adjustment',origem_horario:'google_ads_api',ocorrido_em_utc:'2026-11-20T12:01:00.000Z',orcamento_novo_micros:'21090000',moeda:'USD'},
      {tipo:'google_ads_budget_adjustment',origem_horario:'google_ads_api',ocorrido_em_utc:'2026-11-20T12:02:00.000Z',orcamento_novo_micros:'23200000',moeda:'USD'},
      {tipo:'google_ads_budget_adjustment',origem_horario:'google_ads_api',ocorrido_em_utc:'2026-11-20T12:03:00.000Z',orcamento_novo_micros:'25520000',moeda:'USD'}]}];
  const projected=domain.latestVerifiedBudgetAdjustment(snapshot,observations);
  assert.equal(projected.budgetAmountMicros,'25520000');
  assert.equal(projected.observedAtUtc,'2026-11-20T12:03:00.000Z');
  assert.equal(snapshot.budgetAmountMicros,'19170000','a projeção não altera a configuração capturada');
  assert.equal(domain.latestVerifiedBudgetAdjustment({...snapshot,budgetAmountMicros:'26000000',observedAtUtc:'2026-11-20T12:04:00.000Z'},observations).budgetAmountMicros,'26000000','captura API posterior prevalece');
  assert.equal(domain.latestVerifiedBudgetAdjustment(snapshot,[{eventos:[{...observations[0].eventos[2],moeda:'EUR'}]}]).budgetAmountMicros,'19170000','evento em outra moeda não é misturado');
  assert.equal(domain.latestVerifiedBudgetAdjustment(snapshot,[{eventos:[{...observations[0].eventos[2],orcamento_novo_micros:'inválido'}]}]).budgetAmountMicros,'19170000','evento inválido não substitui o valor');
});
test('bulk pause lookup preserves individual lookup semantics, including historical events',()=>{
  const data={campanhas:[{id:'a'},{id:2},{id:'a'},{id:'missing'},{id:3}],observacoes_diario:[
    {campanha_id:'a',eventos:[{tipo:'google_ads_auto_pause',ocorrido_em_data:'2026-10-01'}]},
    {campanha_id:'2',eventos:[{tipo:'google_ads_auto_pause',ocorrido_em_utc:'2026-10-02T12:00:00Z'}]},
    {campanha_id:3,eventos:[{tipo:'other'}]}, {campanha_id:'unknown',eventos:[{tipo:'google_ads_auto_pause'}]}
  ]};
  const before=JSON.stringify(data);
  const expected=data.campanhas.filter(c=>domain.hasAutomaticPauseEvent(data,c.id)).map(c=>String(c.id));
  assert.deepEqual(Array.from(domain.automaticPauseCampaignIds(data)),expected);
  assert.deepEqual(Array.from(domain.automaticPauseCampaignIds({})),[]);
  assert.equal(JSON.stringify(data),before);
});
test('notes use stable campaign/date, preserve source Q and every financial/status field',()=>{
  const original=base(),before=JSON.stringify(original),updated=domain.saveObservation(original,input(),now);
  assert.equal(JSON.stringify(original),before);
  assert.equal(updated.diario[0].celulas.Q.value,'Pausada');
  assert.equal(domain.observationFor(updated,'a',date).texto,'Texto revisado');
  assert.equal(domain.observationFor(updated,'b',date),null);
  const stripped=structuredClone(updated);delete stripped.observacoes_diario;stripped.atualizado_em='antes';
  assert.deepEqual(stripped,original);
});
test('notes survive JSON backup, normalization and MCC import; revisions retain previous text',()=>{
  const first=domain.saveObservation(base(),input(),now),normalized=database.normalize(JSON.parse(JSON.stringify(first)));
  const second=domain.saveObservation(normalized,input('Segunda edição','a',1),'2026-10-06T13:00:00Z');
  assert.equal(domain.observationFor(second,'a',date).revisao,2);
  assert.equal(domain.observationFor(second,'a',date).historico[0].texto,'Texto revisado');
  assert.equal(domain.observationFor(second,'a',date).historico[0].revisao,1);
  const otherCampaign=domain.saveObservation(second,input('Outra campanha','b',0),now);
  assert.equal(domain.observationFor(otherCampaign,'a',date).texto,'Segunda edição');
  assert.equal(domain.observationFor(otherCampaign,'b',date).texto,'Outra campanha');
  assert.equal(domain.observationFor(database.normalize(otherCampaign),'b',date).texto,'Outra campanha');
  const imported=database.importManifest(otherCampaign,{schema:'manifesto_mcc_v1',campanhas:[],separacao_temporal:{}}).base;
  assert.equal(domain.observationFor(imported,'a',date).texto,'Segunda edição');
  assert.equal(domain.observationFor(imported,'a',date).historico[0].texto,'Texto revisado');
});
test('explicit blank is saved, identical text is no-op, stale revisions and invalid inputs reject',()=>{
  const first=domain.saveObservation(base(),input(''),now);
  assert.equal(domain.observationFor(first,'a',date).texto,'');
  assert.equal(domain.saveObservation(first,input('','a',1),now),first);
  assert.throws(()=>domain.saveObservation(first,input('stale')),/outra janela/);
  assert.throws(()=>domain.saveObservation(base(),input('x','missing')),/não identificada/);
  assert.throws(()=>domain.saveObservation(base(),{...input(),date:'2026-02-30'}),/Data/);
  assert.throws(()=>domain.saveObservation(base(),input('x'.repeat(10001))),/10.000/);
});
test('sincronização do lote preserva edição concorrente e usa orçamento confirmado mais recente',()=>{
  const original=domain.saveObservation(base(),input('Nota original'),now);
  const edited=domain.saveObservation(original,input('Nota em outra aba','a',1),'2026-10-06T12:01:00Z');
  const updated=domain.appendBudgetAdjustmentEvent(original,{campaignId:'a',verifiedAtUtc:'2026-10-06T12:02:00Z',direction:'increase',previousBudgetAmountMicros:10000000,budgetAmountMicros:10500000,currencyCode:'USD',percentage:5});
  const observations=context.window.ProductDiaryObservationMerge.merge(updated.observacoes_diario,edited.observacoes_diario);
  const merged={...original,observacoes_diario:observations};
  assert.equal(domain.observationFor(merged,'a',date).texto,'Nota em outra aba');
  assert.equal(domain.latestVerifiedBudgetAdjustment({budgetAmountMicros:'10000000',currencyCode:'USD',observedAtUtc:'2026-10-06T12:00:00Z'},observations).budgetAmountMicros,'10500000');
  assert.throws(()=>domain.saveObservation(merged,input('Rascunho antigo','a',1)),/outra janela/);
  assert.equal(domain.observationFor(merged,'a',date).texto,'Nota em outra aba');
});
test('search-term review events are campaign-scoped, idempotent and listed alongside successful CPA adjustments',()=>{
  const original=base(),review=domain.appendSearchTermsAnalysisEvent(original,{campaignId:'a',occurredAtUtc:'2026-11-06T03:10:00.000Z'},'2026-11-06T03:11:00.000Z');
  assert.notEqual(review,original);assert.equal(original.observacoes_diario,undefined);
  const observation=domain.observationFor(review,'a','2026-11-06');
  assert.equal(observation.eventos[0].tipo,'google_ads_search_terms_analysis');
  assert.equal(observation.eventos[0].acao,'review_search_terms');
  assert.equal(domain.appendSearchTermsAnalysisEvent(review,{campaignId:'a',occurredAtUtc:'2026-11-06T03:10:00.000Z'},'2026-11-06T03:12:00.000Z'),review);
  assert.throws(()=>domain.appendSearchTermsAnalysisEvent(review,{campaignId:'missing',occurredAtUtc:'2026-11-06T03:10:00Z'}),/não identificada/);
  const cpa=domain.appendCpaAdjustmentEvent(review,{campaignId:'a',verifiedAtUtc:'2026-11-06T03:20:00Z',direction:'increase',previousTargetCpaMicros:1_000_000,targetCpaMicros:1_020_000,commissionTargetCents:10_000,currencyCode:'USD'},'2026-11-06T03:20:01Z');
  const indicators=domain.campaignAnalysisIndicators({...cpa,observacoes_diario:[...cpa.observacoes_diario,{campanha_id:'unknown',data:'2026-11-06',eventos:[{tipo:'google_ads_search_terms_analysis',acao:'review_search_terms',ocorrido_em_utc:'2026-11-06T03:30:00Z'}]}]});
  assert.deepEqual(JSON.parse(JSON.stringify(indicators)),[{campaignId:'a',occurredAtUtc:'2026-11-06T03:20:00.000Z',action:'CPA aumentado em 2%'}]);
  const decreased=domain.appendCpaAdjustmentEvent(cpa,{campaignId:'a',verifiedAtUtc:'2026-11-06T03:30:00Z',direction:'decrease',previousTargetCpaMicros:1_020_000,targetCpaMicros:999_600,commissionTargetCents:10_000,currencyCode:'USD'},'2026-11-06T03:30:01Z');
  assert.deepEqual(JSON.parse(JSON.stringify(domain.campaignAnalysisIndicators(decreased))),[{campaignId:'a',occurredAtUtc:'2026-11-06T03:30:00.000Z',action:'CPA reduzido em 2%'}]);
  assert.deepEqual(JSON.parse(JSON.stringify(domain.campaignAnalysisIndicators(review))),[{campaignId:'a',occurredAtUtc:'2026-11-06T03:10:00.000Z',action:'Avaliação de termos de pesquisa'}]);
});

// Isolated transactional double; never opens the user's IndexedDB.
function memoryDb(initial,{failPut=false}={}){
  let stored=structuredClone(initial),writes=0,closed=0;
  const db={close(){closed++},transaction(name,mode){
    assert.equal(name,'bases');assert.equal(mode,'readwrite');
    const tx={error:null,aborted:false,objectStore(){return{
      get(key){assert.equal(key,'atual');const request={};queueMicrotask(()=>{
        request.result=structuredClone(stored);request.onsuccess();
        if(!tx.aborted)queueMicrotask(()=>tx.oncomplete());
      });return request},
      put(value,key){assert.equal(key,'atual');if(failPut)throw new Error('storage bloqueado');stored=structuredClone(value);writes++}
    }},abort(){tx.aborted=true;queueMicrotask(()=>tx.onabort())}};
    return tx;
  }};
  return {openDatabase:async()=>db,get:()=>stored,get writes(){return writes},get closed(){return closed}};
}
test('reported snapshot pause appends a distinct Diary and capture-history event atomically and idempotently',async()=>{
  const db=memoryDb(base()),input={
    campaignId:'a',googleCampaignId:'24408705974',managerCustomerId:'3533796641',customerId:'4404265713',
    managerName:'MCC Nutra',accountName:'Conta de teste',campaignName:'Campanha de teste',captureRecordId:'capture:current',
    observedFromUtc:'2026-11-02T13:14:08.107Z',observedToUtc:'2026-11-02T15:15:04.386Z',beforeStatus:'ENABLED',afterStatus:'PAUSED',
  };
  const result=await storage.appendObservedAutomaticPauseEvent({...db,domain,database,input});
  assert.equal(result.changed,true);
  const observation=domain.observationFor(result.base,'a','2026-11-02');
  assert.equal(observation.eventos[0].tipo,'google_ads_auto_pause_observed');
  assert.equal(observation.eventos[0].relatado_pelo_usuario,true);
  assert.equal(result.base.google_ads_api_change_history[0].eventType,'automatic_pause_observed');
  assert.equal(result.base.google_ads_api_change_history[0].status,'observed');
  assert.equal(result.base.google_ads_api_change_history[0].observedFromUtc,input.observedFromUtc);
  assert.equal(result.base.google_ads_api_change_history[0].observedToUtc,input.observedToUtc);
  assert.equal(result.base.google_ads_api_change_history[0].changes[0].reason,'Transição ativa → pausada observada entre snapshots; regra e horário exato não disponíveis.');
  const duplicate=await storage.appendObservedAutomaticPauseEvent({...db,domain,database,input});
  assert.equal(duplicate.changed,false);
  assert.equal(db.writes,1);
});
test('storage reads latest persisted base, preserves other-window changes and closes transaction',async()=>{
  const latest=base();latest.other.fromAnotherWindow='preservado';const db=memoryDb(latest);
  const result=await storage.save({...db,domain,input:input()});
  assert.equal(result.other.fromAnotherWindow,'preservado');assert.equal(db.get().diario[0].celulas.O.value,12);
  assert.equal(db.writes,1);assert.equal(db.closed,1);
  await assert.rejects(storage.save({...db,domain,input:input('outro')}),/outra janela/);
  assert.equal(db.writes,1);assert.equal(db.closed,2);
});
test('missing base and storage failure reject without reporting success',async()=>{
  const missing=memoryDb(null);await assert.rejects(storage.save({...missing,domain,input:input()}),/Carregue a base/);
  assert.equal(missing.writes,0);assert.equal(missing.closed,1);
  const blocked=memoryDb(base(),{failPut:true});await assert.rejects(storage.save({...blocked,domain,input:input()}),/bloqueado/);
  assert.equal(blocked.writes,0);assert.equal(blocked.closed,1);
});
test('search-term review storage commits once and reports a duplicate as a no-op',async()=>{
  const db=memoryDb(base()),input={campaignId:'a',occurredAtUtc:'2026-11-06T03:10:00Z'};
  const result=await storage.appendSearchTermsAnalysisEvent({...db,domain,input});
  assert.equal(result.changed,true);assert.equal(db.writes,1);assert.equal(db.closed,1);
  const duplicate=await storage.appendSearchTermsAnalysisEvent({...db,domain,input});
  assert.equal(duplicate.changed,false);assert.equal(db.writes,1);assert.equal(db.closed,2);
});
test('registro de exceção grava a base mais recente uma vez',async()=>{
  const db=memoryDb(base()),input={campaignId:'a',occurredAtUtc:'2026-11-06T03:10:00Z',addedRules:['campaign_age'],removedRules:[]};
  assert.equal((await storage.appendPauseExceptionEvent({...db,domain,input})).changed,true);
  assert.equal((await storage.appendPauseExceptionEvent({...db,domain,input})).changed,false);
  assert.equal(db.writes,1);assert.equal(db.closed,2);
});
test('verified CPA adjustment storage commits once and reports a duplicate as a no-op',async()=>{
  const db=memoryDb(base()),input={campaignId:'a',verifiedAtUtc:'2026-11-06T03:20:00Z',direction:'increase',previousTargetCpaMicros:1_000_000,targetCpaMicros:1_020_000,commissionTargetCents:10_000,currencyCode:'USD'};
  const result=await storage.appendCpaAdjustmentEvent({...db,domain,input});
  assert.equal(result.changed,true);assert.equal(db.writes,1);assert.equal(db.closed,1);
  const observation=domain.observationFor(result.base,'a','2026-11-06');
  assert.equal(observation.eventos[0].tipo,'google_ads_cpa_adjustment');
  assert.equal(observation.eventos[0].direcao,'increase');
  const duplicate=await storage.appendCpaAdjustmentEvent({...db,domain,input});
  assert.equal(duplicate.changed,false);assert.equal(db.writes,1);assert.equal(db.closed,2);
});
test('device adjustment commits against the latest base, preserves other-window changes and deduplicates',async()=>{
  const latest=base();latest.other.fromAnotherWindow='preservado';const db=memoryDb(latest),event={campaignId:'a',verifiedAtUtc:'2026-11-06T03:20:00Z',device:'DESKTOP',previousMultiplier:1,multiplier:1.05};
  const result=await storage.appendDeviceBidEvent({...db,domain,input:event});
  assert.equal(result.changed,true);assert.equal(result.base.other.fromAnotherWindow,'preservado');assert.equal(db.get().diario[0].celulas.O.value,12);
  assert.equal(domain.observationFor(db.get(),'a','2026-11-06').eventos[0].multiplicador_novo,1.05);
  assert.equal((await storage.appendDeviceBidEvent({...db,domain,input:event})).changed,false);assert.equal(db.writes,1);assert.equal(db.closed,2);
  const blocked=memoryDb(base(),{failPut:true});await assert.rejects(storage.appendDeviceBidEvent({...blocked,domain,input:event}),/bloqueado/);assert.equal(blocked.writes,0);
});
test('4-point CPA adjustments persist their step, produce the right indicator and deduplicate independently',async()=>{
  const db=memoryDb(base()),input={campaignId:'a',verifiedAtUtc:'2026-11-06T03:40:00Z',direction:'increase',previousTargetCpaMicros:1_020_000,targetCpaMicros:5_020_000,commissionTargetCents:10_000,currencyCode:'USD',stepPercentagePoints:4};
  const result=await storage.appendCpaAdjustmentEvent({...db,domain,input});
  assert.equal(result.changed,true);
  const observation=domain.observationFor(result.base,'a','2026-11-06');
  assert.equal(observation.eventos[0].passo_pontos_percentuais,4);
  assert.deepEqual(JSON.parse(JSON.stringify(domain.campaignAnalysisIndicators(result.base))),[{campaignId:'a',occurredAtUtc:'2026-11-06T03:40:00.000Z',action:'CPA aumentado em 4%'}]);
  const duplicate=await storage.appendCpaAdjustmentEvent({...db,domain,input});
  assert.equal(duplicate.changed,false);
  assert.throws(()=>domain.appendCpaAdjustmentEvent(base(),{...input,verifiedAtUtc:'2026-11-06T03:41:00Z',stepPercentagePoints:3}),/valores válidos/);
});
test('novos passos confirmados são registrados uma única vez e aparecem no indicador',async()=>{
  for(const [direction,step] of [['increase',6],['increase',8],['decrease',6]]){
    const db=memoryDb(base()),previous=20_000_000,input={campaignId:'a',verifiedAtUtc:'2026-11-06T03:40:00Z',direction,previousTargetCpaMicros:previous,targetCpaMicros:previous+(direction==='increase'?1:-1)*step*1_000_000,commissionTargetCents:10_000,currencyCode:'USD',stepPercentagePoints:step};
    const result=await storage.appendCpaAdjustmentEvent({...db,domain,input});
    assert.equal(domain.observationFor(result.base,'a','2026-11-06').eventos[0].passo_pontos_percentuais,step);
    assert.equal(domain.campaignAnalysisIndicators(result.base)[0].action,`CPA ${direction==='increase'?'aumentado':'reduzido'} em ${step}%`);
    assert.equal((await storage.appendCpaAdjustmentEvent({...db,domain,input})).changed,false);
  }
});

function setup({failure=false,observations=[]}={}){
  const dom=createRoot();let savedBase=base();const requests=[];
  savedBase.observacoes_diario=observations;
  const rows=[{date,cells:{A:{value:date},F:{value:1},Q:{value:'Pausada'},O:{value:12}}}];
  const getSnapshot=()=>({sheetName:'Mesmo <nome>',storedCampaignId:'a',rows,displayRows:rows,observations:savedBase.observacoes_diario||[],
    manualSalesByDate:new Map([['2026-10-01',{pendingConversions:1}]]),summary:null,pauseConfirmedAt:date,investment:12,clicks:0,conversions:2});
  const controller=view.mount({root:dom.root,domain:diary,format,getSnapshot,actions:{setTitle(){},async saveObservation(data){
    requests.push(data);if(failure)throw new Error('Não salvou');savedBase=domain.saveObservation(savedBase,data,now);
  }}});
  const click=(day=date)=>dom.get('#productBody').onclick({target:{closest:()=>({dataset:{editObservation:day}})},preventDefault(){},stopPropagation(){}});
  const submit=()=>dom.get('#productObservationForm').onsubmit({preventDefault(){}});
  controller.render('MCC','workbook','a');return {...dom,requests,rows,controller,click,submit,getBase:()=>savedBase,setBase:value=>{savedBase=value}};
}
test('Diário apresenta reativação e exceções mesmo em dia sem métricas',()=>{
  const s=setup({observations:[{campanha_id:'a',data:'2026-10-03',texto:'',revisao:0,eventos:[{tipo:'google_ads_reactivation_after_auto_pause',origem:'snapshot'},{tipo:'google_ads_pause_exceptions',regras_adicionadas:['campaign_age'],regras_removidas:[]}]}]});
  const html=s.get('#productBody').innerHTML;
  assert.match(html,/Reativação observada após pausa automática/);assert.match(html,/Exceção de pausa aplicada/);assert.match(html,/horário exato desconhecido/);
});
test('one discreet editor per dated row, including virtual rows; repeated rendering adds no writes',()=>{
  const s=setup(),before=JSON.stringify(s.rows);
  for(let n=0;n<3;n++)s.controller.render('MCC','workbook','a');
  const html=s.get('#productBody').innerHTML;
  assert.equal((html.match(/data-edit-observation=/g)||[]).length,2);
  assert.match(html,/hub-edit-host product-observation-cell/);assert.match(html,/hub-corner-edit/);
  assert.equal(s.requests.length,0);assert.equal(JSON.stringify(s.rows),before);
});
test('open/cancel and Escape do not write; Save updates immediately, escapes text and preserves automatic notes',async()=>{
  const s=setup();s.click();
  assert.equal(s.get('#productObservationDialog').open,true);assert.equal(s.get('#productObservationText').value,'Pausada');
  assert.equal(s.get('#productObservationContext').textContent,'Mesmo <nome> · 02/10/2026');
  s.get('#productObservationText').value='descartar';s.get('#productObservationCancel').onclick();
  assert.equal(s.get('#productObservationDialog').open,false);assert.equal(s.requests.length,0);
  s.click();s.get('#productObservationText').value='<script>teste</script>\nNova linha';
  await s.submit();
  assert.equal(s.requests.length,1);assert.equal(s.get('#productObservationDialog').open,false);
  assert.match(s.get('#productBody').innerHTML,/&lt;script&gt;teste&lt;\/script&gt;/);
  assert.match(s.get('#productBody').innerHTML,/Campanha pausada na data/);
  assert.equal(s.getBase().diario[0].celulas.Q.value,'Pausada');
  s.click('2026-10-01');s.get('#productObservationText').value='Anotação virtual';await s.submit();
  assert.match(s.get('#productBody').innerHTML,/Anotação virtual/);assert.match(s.get('#productBody').innerHTML,/aguarda MCC D−1/);
  assert.equal(s.getBase().diario.length,1);
});
test('save error preserves draft and open editor; cancelling afterwards is still possible',async()=>{
  const s=setup({failure:true});s.click();s.get('#productObservationText').value='rascunho';await s.submit();
  assert.equal(s.get('#productObservationDialog').open,true);assert.equal(s.get('#productObservationText').value,'rascunho');
  assert.equal(s.get('#productObservationError').textContent,'Não salvou');assert.equal(s.get('#productObservationSave').disabled,false);
  s.get('#productObservationCancel').onclick();assert.equal(s.get('#productObservationDialog').open,false);
});
test('atualização concorrente mantém rascunho aberto e recusa salvar revisão antiga',async()=>{
  const s=setup();s.click();s.get('#productObservationText').value='Rascunho em edição';
  s.setBase(domain.saveObservation(s.getBase(),input('Alterada na outra aba'),now));
  s.controller.render('MCC','workbook','a');
  assert.equal(s.get('#productObservationDialog').open,true);
  assert.equal(s.get('#productObservationText').value,'Rascunho em edição');
  await s.submit();
  assert.match(s.get('#productObservationError').textContent,/outra janela/);
  assert.equal(s.get('#productObservationText').value,'Rascunho em edição');
  assert.equal(domain.observationFor(s.getBase(),'a',date).texto,'Alterada na outra aba');
});
test('atualização agrupada espera o fechamento da edição e apresenta os dados sincronizados',()=>{
  const s=setup();s.click();s.get('#productObservationText').value='Rascunho em edição';
  s.setBase(domain.saveObservation(s.getBase(),input('Recebida de outra aba'),now));
  s.controller.refreshAfterBatch();
  assert.equal(s.get('#productObservationDialog').open,true);assert.equal(s.get('#productObservationText').value,'Rascunho em edição');
  assert.doesNotMatch(s.get('#productBody').innerHTML,/Recebida de outra aba/);
  s.get('#productObservationCancel').onclick();s.root.onclose();
  assert.match(s.get('#productBody').innerHTML,/Recebida de outra aba/);
});
test('shared edit stylesheet/build contracts include both consumers without duplicated positioning',async()=>{
  const read=file=>readFile(new URL('../'+file,import.meta.url),'utf8');
  const css=await read('src/table-edit-actions.css'),overview=await read('src/overview/view.js'),index=await read('src/index.template.html'),build=await read('build.mjs');
  assert.match(css,/\.hub-edit-host\{position:relative\}/);assert.match(css,/top:var\(--hub-corner-edit-top,1px\)/);
  assert.match(css,/right:var\(--hub-corner-edit-right,2px\)/);assert.match(css,/:focus-visible/);
  assert.match(overview,/overview-remaining-edit hub-corner-edit/);assert.match(index,/table-edit-actions.css\?v=3/);
  assert.match(build,/src\/table-edit-actions.css/);assert.match(index,/observation-storage.js\?v=\d+/);
  const adapter=index.match(/async function saveDiaryObservation\(input\)\{[^\r\n]+/)?.[0];
  assert.match(adapter,/diary-observation-updated/);
  assert.doesNotMatch(adapter,/announceBaseUpdated|syncMccDiaryRowsToBilling|persistLocalBase/);
  assert.match(index,/type==='diary-observation-updated'\)\{[^\r\n]*restoreLocalBase\(\{persist:false,renderPage:false,includeCatalog:true\}\)\.then\(/);
});
