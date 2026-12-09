import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGoogleAdsPresellCampaignHandoff} from '../src/google-ads/google-ads-presell-campaign-handoff.mjs';
import {resolveGoogleAdsPresellUrl} from '../src/google-ads/google-ads-presell-url-bridge.mjs';
import {prepareCampaignCentralClients} from '../src/google-ads/campanha-copia-central-start.mjs';

const target=(id,host)=>({accountId:id,accountName:id,publicUrl:`https://${host}/`,reviewedPublicUrl:`https://${host}/`,fingerprint:'A'.repeat(64),pageSourceMode:'agent',domain:host,status:'published',deploymentState:'success',hasPublished:true});
const job=()=>({id:'job-12345678',campaignDeliveryId:'delivery-1',product:'Produto',pageSourceMode:'agent',targets:[target('1234567890','a.example.com'),target('1234567891','b.example.net')]});
test('cada conta recebe sua própria URL e conta não selecionada não recebe URL',()=>{
  const handoff={...buildGoogleAdsPresellCampaignHandoff(job()).payload,id:'test-handoff-12345'};
  assert.equal(resolveGoogleAdsPresellUrl({handoff,accountId:'1234567890',campaignProduct:'Produto'}).url,'https://a.example.com/');
  assert.equal(resolveGoogleAdsPresellUrl({handoff,accountId:'1234567891',campaignProduct:'Produto'}).url,'https://b.example.net/');
  assert.equal(resolveGoogleAdsPresellUrl({handoff,accountId:'1234567892',campaignProduct:'Produto'}).ok,false);
});
test('bloqueia falha posterior, URL diferente da revisão e domínio diferente da publicação',()=>{
  for(const modified of [
    {status:'error',deploymentState:'failed',hasPublished:true},
    {status:'partial',deploymentState:'failed',hasPublished:true},
    {status:'pending',deploymentState:'pending',hasPublished:true},
    {publicUrl:'https://outra.example.com/'},
    {domain:'outro.example.com'},
  ]){const value=job();Object.assign(value.targets[0],modified);assert.equal(buildGoogleAdsPresellCampaignHandoff(value).ok,false,JSON.stringify(modified));}
});
test('bloqueia duas contas do agente com a mesma URL',()=>{
  const value=job();value.targets[1]={...value.targets[1],publicUrl:value.targets[0].publicUrl,reviewedPublicUrl:value.targets[0].reviewedPublicUrl,domain:value.targets[0].domain};
  assert.equal(buildGoogleAdsPresellCampaignHandoff(value).ok,false);
});
test('recepção central recusa transferência antiga depois que lote deixa de estar pronto ou URL muda',async()=>{
  const value=job(),payload={...buildGoogleAdsPresellCampaignHandoff(value).payload,id:'test-handoff-12345'};
  let current=value;
  const fetchImpl=async (_url,options)=>{const input=JSON.parse(options.body);return {ok:true,json:async()=>({revision:1,results:input.operations.map(({type})=>type==='delivery_get'?{revision:1,state:'present',value:{id:'delivery-1'}}:{revision:1,state:'present',value:JSON.stringify([current])})})}};
  const client=prepareCampaignCentralClients({fetchImpl}).handoffClient;
  assert.equal((await client.readDeliveryForHandoff(payload,'delivery-1')).id,'delivery-1');
  assert.equal(await client.readDeliveryForHandoff(payload,''),null);
  current=structuredClone(value);current.targets[0].status='error';current.targets[0].deploymentState='failed';
  await assert.rejects(client.readDeliveryForHandoff(payload,'delivery-1'));
  await assert.rejects(client.readDeliveryForHandoff(payload,''));
  current=structuredClone(value);current.targets[0].publicUrl='https://outra.example.com/';
  await assert.rejects(client.readDeliveryForHandoff(payload,'delivery-1'));
});

test('não aceita confirmação manual sem conta de hospedagem e pasta válidas',()=>{
  const value=job();Object.assign(value.targets[0],{status:'manual-verified',deploymentState:'manual-verified',hasPublished:false,username:'',directory:'',manualVerification:{status:'confirmed',domain:'a.example.com',username:'',directory:''}});
  assert.equal(buildGoogleAdsPresellCampaignHandoff(value).ok,false);
});
test('rejeita identificador de conta com caracteres estranhos',()=>{
  const value=job();value.targets[0].accountId='abc1234567890';
  assert.equal(buildGoogleAdsPresellCampaignHandoff(value).ok,false);
});

test('histórico de tentativa posterior com erro bloqueia sinal antigo de publicação',()=>{
  const value=job();value.targets[0].deploymentState='';value.targets[0].deploymentHistory=[{status:'success'},{status:'error'}];
  assert.equal(buildGoogleAdsPresellCampaignHandoff(value).ok,false);
});
