import {test} from 'node:test';
import assert from 'node:assert/strict';
import {executeCombinedAdjustments,executeCombinedBatch,summarizeCombinedBatch} from '../src/product-diary/combined-adjustments.mjs';

function fixture(){
  const calls=[],snapshot={storedCampaignId:'local',googleAdsCampaignAction:{mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'1234567891',campaignId:'321'},cpaAdjustment:{targetCpaMicros:'100',currencyCode:'USD'},budgetAdjustment:{budgetAmountMicros:'200',budgetResource:'customers/1234567891/campaignBudgets/12',currencyCode:'USD'}};
  const args={snapshot,direction:'increase',cpaStep:4,budgetPercentage:10,cpaDomain:{createPreview:()=>({targetCpaMicros:104,currentTargetCpaMicros:100,commissionCents:100,commissionCurrency:'USD',commissionTargetCents:100,exchangeRate:1,stepPercentagePoints:4})},budgetDomain:{createPreview:()=>({targetBudgetMicros:220})},actions:{adjustTargetCpa:async()=>{calls.push('cpa');return{verified:true,targetCpaMicros:104,previousTargetCpaMicros:100,stepPercentagePoints:4}},recordCpaAdjustmentInDiary:async()=>{calls.push('cpa-diary');return{recorded:true}},adjustDailyBudget:async()=>{calls.push('budget');return{verified:true,budgetAmountMicros:220,previousBudgetAmountMicros:200,budgetResource:'customers/1234567891/campaignBudgets/12',currencyCode:'USD',percentage:10}},recordBudgetAdjustmentInDiary:async()=>{calls.push('budget-diary');return{recorded:true}}}};
  return {args,calls};
}
test('aplica e registra cada alteração em sequência',async()=>{const {args,calls}=fixture();const result=await executeCombinedAdjustments(args);assert.deepEqual(calls,['cpa','cpa-diary','budget','budget-diary']);assert.equal(result.cpa,'recorded');assert.equal(result.budget,'recorded')});
test('resultado incerto ou registro não confirmado interrompe o restante',async()=>{for(const stage of ['api','diary']){const {args,calls}=fixture();if(stage==='api')args.actions.adjustTargetCpa=async()=>{calls.push('cpa');throw Error('incerto')};else args.actions.recordCpaAdjustmentInDiary=async()=>{calls.push('cpa-diary');throw Error('falhou')};const result=await executeCombinedAdjustments(args);assert.equal(result.cpa,stage==='api'?'uncertain':'verified');assert.equal(result.budget,'not_selected');assert.ok(!calls.includes('budget'))}});
test('orçamento desatualizado mantém CPA registrado e não altera orçamento',async()=>{const {args,calls}=fixture();args.actions.adjustDailyBudget=async()=>{calls.push('budget');return{confirmationRequired:true}};const result=await executeCombinedAdjustments(args);assert.equal(result.cpa,'recorded');assert.equal(result.budget,'changed');assert.ok(!calls.includes('budget-diary'))});
test('não executa nenhum ajuste quando a prévia de outro item é inválida',async()=>{const {args,calls}=fixture();args.budgetDomain.createPreview=()=>null;const result=await executeCombinedAdjustments(args);assert.match(result.message,/validar/);assert.deepEqual(calls,[])});
test('trocar de campanha após o CPA interrompe o orçamento',async()=>{const {args,calls}=fixture();args.shouldContinue=()=>false;const result=await executeCombinedAdjustments(args);assert.equal(result.cpa,'recorded');assert.match(result.message,/não foi enviado/);assert.deepEqual(calls,['cpa','cpa-diary'])});
test('erro ao registrar orçamento não reaplica o CPA ou orçamento',async()=>{const {args,calls}=fixture();args.actions.recordBudgetAdjustmentInDiary=async()=>{calls.push('budget-diary');throw Error('falha no Diário')};const result=await executeCombinedAdjustments(args);assert.equal(result.cpa,'recorded');assert.equal(result.budget,'verified');assert.deepEqual(calls,['cpa','cpa-diary','budget','budget-diary'])});
test('um único ajuste é aplicado sem enviar o outro',async()=>{for(const kind of ['cpa','budget']){const {args,calls}=fixture();if(kind==='cpa')args.budgetPercentage=0;else args.cpaStep=0;const result=await executeCombinedAdjustments(args);assert.equal(result[kind],'recorded');assert.deepEqual(calls,kind==='cpa'?['cpa','cpa-diary']:['budget','budget-diary'])}});
test('direções independentes e vínculo ao lote são mantidos na requisição e no Diário',async()=>{const {args}=fixture(),received=[];args.budgetDirection='decrease';args.batchId='lote';const original=args.actions.adjustDailyBudget;args.actions.adjustDailyBudget=async input=>{received.push(input);return original(input)};args.actions.recordBudgetAdjustmentInDiary=async input=>{received.push(input);return{recorded:true}};const result=await executeCombinedAdjustments(args);assert.equal(result.budget,'recorded');assert.equal(received[0].direction,'decrease');assert.equal(received[1].direction,'decrease');assert.equal(received[1].batchId,'lote')});
test('lote interrompe campanhas seguintes após resultado incerto',async()=>{const {args,calls}=fixture(),row1={campaignId:'a',googleAdsCampaignAction:args.snapshot.googleAdsCampaignAction},row2={...row1,campaignId:'b'},item=row=>({row,cpa:{input:args.snapshot.cpaAdjustment},budget:{input:args.snapshot.budgetAdjustment}});args.actions.adjustDailyBudget=async()=>{calls.push('budget');throw Error('sem resposta')};const batch=await executeCombinedBatch({items:[item(row1),item(row2)],selection:{cpa:{direction:'increase',percentage:4},budget:{direction:'increase',percentage:10}},cpaDomain:args.cpaDomain,budgetDomain:args.budgetDomain,actions:args.actions,batchId:'lote'});assert.deepEqual(calls,['cpa','cpa-diary','budget']);assert.equal(batch.processed,1);assert.equal(batch.outcomes.get(row1).cpa,'recorded');assert.equal(batch.outcomes.get(row1).budget,'uncertain');assert.match(batch.outcomes.get(row2).message,/interrompido/)});
test('progresso mostra cada ajuste pendente até a confirmação e o registro',async()=>{
  const {args}=fixture(),states=[],row={campaignId:'a',googleAdsCampaignAction:args.snapshot.googleAdsCampaignAction};
  const waiters={};
  for(const method of ['adjustTargetCpa','recordCpaAdjustmentInDiary','adjustDailyBudget','recordBudgetAdjustmentInDiary']){
    const original=args.actions[method];args.actions[method]=async(...input)=>{await new Promise(resolve=>{waiters[method]=resolve});return original(...input)};
  }
  const batch=executeCombinedBatch({items:[{row,cpa:{input:args.snapshot.cpaAdjustment},budget:{input:args.snapshot.budgetAdjustment}}],selection:{cpa:{direction:'increase',percentage:4},budget:{direction:'increase',percentage:10}},cpaDomain:args.cpaDomain,budgetDomain:args.budgetDomain,actions:args.actions,onProgress:({outcome})=>states.push({...outcome})});
  const advance=async method=>{assert.equal(typeof waiters[method],'function');waiters[method]();await new Promise(resolve=>setImmediate(resolve))};
  assert.equal(states.at(-1).cpa,'pending');
  await advance('adjustTargetCpa');assert.equal(states.at(-1).cpa,'pending');
  await advance('recordCpaAdjustmentInDiary');assert.equal(states.at(-1).cpa,'recorded');assert.equal(states.at(-1).budget,'pending');
  await advance('adjustDailyBudget');assert.equal(states.at(-1).budget,'pending');
  await advance('recordBudgetAdjustmentInDiary');await batch;assert.equal(states.at(-1).budget,'recorded');
});
test('contagem combinada distingue campanhas confirmadas, parciais, incertas, alteradas e não enviadas',()=>{
  const outcomes=new Map([
    [1,{cpa:'recorded',budget:'recorded'}],
    [2,{cpa:'verified',budget:'not_selected',message:'Falha ao registrar'}],
    [3,{cpa:'recorded',budget:'uncertain'}],
    [4,{cpa:'recorded',budget:'changed'}],
    [5,{cpa:'not_selected',budget:'not_selected',message:'Não enviada: o lote foi interrompido.'}],
    [6,{cpa:'pending',budget:'not_selected'}],
    [7,{cpa:'not_selected',budget:'not_selected',message:'Sem vínculo'}]
  ]);
  assert.deepEqual(summarizeCombinedBatch(outcomes,6),{processed:6,success:1,warning:1,failed:1,uncertain:2,not_run:1,confirmation_required:0,changed:1});
});
