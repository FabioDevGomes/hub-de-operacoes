import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';

const sandbox=vm.createContext({window:{}});
vm.runInContext(await readFile(new URL('../src/overview-domain.js',import.meta.url),'utf8'),sandbox);
const domain=sandbox.window.OverviewDomain;
vm.runInContext(await readFile(new URL('../src/tested-products/domain.js',import.meta.url),'utf8'),sandbox);
const testedDomain=sandbox.window.TestedProductsDomain;
const template=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
const functionText=template.slice(template.indexOf('    function databaseCampaign(value){'),template.indexOf('    function campaignRows(){'));
const campaigns=[{id:'1',nome_mcc:'Campanha A',conta_id:'1111111111',mcc_id:'9999999999'},{id:'2',nome_mcc:'Campanha A',conta_id:'2222222222',mcc_id:'9999999999'},{id:'2',nome_mcc:'Campanha B',conta_id:'3333333333'},{id:'3',nome_mcc:'Campanha C',conta_id:'3333333333'}];

for(const mode of ['api','manifest'])test(`busca indexada preserva resultado anterior em ${mode}`,()=>{
  const byId=new Map();for(const campaign of campaigns)if(!byId.has(String(campaign.id)))byId.set(String(campaign.id),campaign);
  const context={database:{campanhas:campaigns},storedCampaignsById:byId,storedForCampaign:domain.storedCampaignLookup(campaigns,mode)};
  const runtime=vm.createContext({state:{googleAdsSourceMode:mode},derivedContext:()=>context});vm.runInContext(functionText,runtime);
  const cases=['Campanha A','  Campanha A  ','inexistente',{nome_campanha_exato:'Campanha A'},{nome_campanha_exato:'Campanha A',_account:'111-111-1111',mcc_id:'9999999999'},{nome_campanha_exato:'Campanha A',_account:'2222222222'},{nome_campanha_exato:'Campanha A',_account:'1111111111',mcc_id:'8888888888'},{nome_campanha_exato:'Campanha A',_storedCampaignId:'2'},{nome_campanha_exato:'Campanha C',_storedCampaignId:'missing'},{nome_campanha_exato:'Campanha B',campaignInternalId:'2'},null];
  for(const value of cases){const source=value&&typeof value==='object'?value:{nome_mcc:String(value||'')};const id=value&&typeof value==='object'?String(value._storedCampaignId||value.campaignInternalId||''):'';const expected=(mode==='api'&&id?campaigns.find(item=>String(item.id)===id):null)||domain.storedCampaignForSource(campaigns,source,mode);assert.equal(runtime.databaseCampaign(value),expected,JSON.stringify(value))}
});

test('índice de datas preserva primeira ocorrência e fallback por nome exato',()=>{
  const rows=[{nome_mcc:'01/02 - Produto',data_inicio_confirmada:'2024-02-01'},{nome_mcc:'01/02 - Produto',data_inicio_confirmada:'2025-02-01'},{nome_mcc:'03/04 - Outro',data_inicio_ano_inferido:2023},{nome_mcc:' 05/06 - Espaço',data_inicio_ano_inferido:2020}];
  const database={campanhas:rows},dates={d0:'2026-11-30',d1:'2026-11-29'},campaignByName=new Map();for(const item of rows){const key=String(item.nome_mcc||'').toLocaleLowerCase('pt-BR');if(!campaignByName.has(key))campaignByName.set(key,item)}
  for(const name of ['01/02 - Produto','01/02 - PRODUTO','03/04 - Outro','05/06 - Espaço','07/08/25 - Nova','sem data'])assert.deepEqual(testedDomain.campaignIdentity(name,{database,dates,campaignByName}),testedDomain.campaignIdentity(name,{database,dates}));
  assert.equal(testedDomain.campaignIdentity('01/02 - Produto',{database,dates,campaignByName}).dateSort,'2024-02-01');
  assert.equal(testedDomain.campaignIdentity('03/04 - Outro',{database,dates,campaignByName}).dateSort,'2023-04-03');
  assert.equal(testedDomain.campaignIdentity('05/06 - Espaço',{database,dates,campaignByName}).dateSort,'2026-06-05');
});
