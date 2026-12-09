import test from 'node:test';import assert from 'node:assert/strict';
import {planVariantBAssociations,associateDetectedVariants} from '../src/google-ads/auto-batch-variant-b.mjs';
const original='02/11 - Produto 04 (GM-NBB-US) 60% - U$ 110.00',variant='02/11 - Produto 04B (GM-NBB-US) 60% - U$ 110.00';
const ref={managerCustomerId:'1234567890',customerId:'0987654321',campaignId:'111',campaignName:original},target={managerCustomerId:'1234567890',customerId:'0987654321',campaignId:'222',mappingStatus:'mapped'};
const campaigns=[{id:'a',nome_mcc:original},{id:'b',nome_mcc:variant}],inventory=new Map([['b',target]]),batches=[{id:'lot',campaigns:[ref]}];
test('planeja somente variante B com vínculo original único e identidade segura',()=>{
 assert.equal(planVariantBAssociations(campaigns,inventory,batches).length,1);
 assert.equal(planVariantBAssociations(campaigns,inventory,[...batches,{id:'other',campaigns:[ref]}]).length,0);
 assert.equal(planVariantBAssociations(campaigns,inventory,[{id:'lot',campaigns:[{...ref,customerId:'1111111111'}]}]).length,0);
 assert.equal(planVariantBAssociations(campaigns,inventory,[{id:'lot',campaigns:[ref,{...target,campaignName:variant}]}]).length,0);
 assert.equal(planVariantBAssociations([...campaigns,{id:'c',nome_mcc:variant}],new Map([...inventory,['c',{...target,campaignId:'444'}]]),batches).length,0);
});
test('confirma antes de associar e não repete a consulta dentro da janela',async()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},locks={request:async(_n,opt,cb)=>typeof opt==='function'?opt({}):cb({})};let queries=0,writes=0;
 const args={database:{campanhas:campaigns},inventory,locks,storage,load:()=>({batches}),verify:async()=>{queries++;return[{campaignId:'222',campaignName:variant,adGroupId:'333',status:'ENABLED'}]},append:()=>{writes++}};
 assert.equal((await associateDetectedVariants(args)).associated,1);assert.equal((await associateDetectedVariants(args)).associated,0);assert.equal(queries,1);assert.equal(writes,1);
});
test('sem confirmação ou controle de espaço não associa',async()=>{
 const storage={getItem:()=>null,setItem:()=>{throw Error('quota')}},locks={request:async(_n,opt,cb)=>typeof opt==='function'?opt({}):cb({})};let queries=0,writes=0;
 const result=await associateDetectedVariants({database:{campanhas:campaigns},inventory,locks,storage,load:()=>({batches}),verify:async()=>{queries++},append:()=>{writes++}});
 assert.equal(result.associated,0);assert.equal(queries,0);assert.equal(writes,0);
});
