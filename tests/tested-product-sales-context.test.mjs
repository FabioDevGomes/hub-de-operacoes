import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const sandbox=vm.createContext({window:{}});
vm.runInContext(await readFile(new URL('../src/tested-products/domain.js',import.meta.url),'utf8'),sandbox);

test('montagem compartilhada inclui campanhas pausadas ausentes do manifesto',()=>{
  const manifest={campanhas:[{nome_campanha_exato:'Ativa'}]};
  const storedCampaigns=[{id:'p',nome_mcc:'Pausada',status:'pausada'}];
  const result=sandbox.window.TestedProductsDomain.buildCampaignStates({manifest,storedCampaigns,storedForCampaign:()=>null,campaignDatabase:{manifestOperationalStates:()=>new Map()},sourceMode:'api',apiOperationalCampaignStatus:()=>null,valueOf:x=>x?.value});
  assert.equal(result.current[0]._status,'ativa');assert.equal(result.paused[0]._status,'pausada');assert.equal(result.paused[0]._storedCampaignId,'p');
});

test('estado API compartilhado prioriza snapshot completo e preserva ausência',()=>{
  const get=sandbox.window.TestedProductsDomain.apiOperationalCampaignStatus;
  const args={sourceMode:'api',storedLookup:()=>({id:'c'}),statusIndex:{statuses:new Map([['c','PAUSED']]),statusesByName:new Map()}};
  assert.equal(get({nome_campanha_exato:'Produto',google_ads_current_configuration:{campaignStatus:'ENABLED'}},args),'pausada');
  assert.equal(get({nome_campanha_exato:'Produto'},{...args,sourceMode:'mcc'}),null);
});

test('seleção compartilhada evita duplicar campanha pausada proveniente de snapshot',()=>{
  const context={campaigns:[{nome_campanha_exato:'Oferta',_account:'1234567890'}],database:{campanhas:[{nome_mcc:'Oferta',conta_id:'1234567890',apiSnapshotOnly:true,status:'pausada'}]}};
  const digits=value=>String(value||'').replace(/\D/g,'');
  const rows=sandbox.window.TestedProductsDomain.campaignRows({context,sourceMode:'api',customerIdDigits:digits,overviewDomain:{apiSnapshotOnlyCampaignRows:()=>[{nome_campanha_exato:'Oferta',_status:'pausada'}]}});
  assert.equal(rows.length,1);assert.equal(rows[0]._status,'pausada');
});

test('identificação compartilhada preserva nomes especiais de produtos testados',()=>{
  const get=sandbox.window.TestedProductsDomain.testedProductName;
  assert.equal(get({nome_mcc:'28/11 - TrackVita 03 (GM-BB-US) 50% - U$ 65.00'}),'TrackVita');
  assert.equal(get({nome_exibicao:'MedicGLP 01'}),'MagicGLP');
  assert.equal(get({nome_exibicao:'Cozy Cove Pro Heater 11B'}),'Cozy Cove Pro Heater 11B');
});

test('contexto compartilhado mantém datas ordenadas e ajustes sem modificar a base',()=>{
  const base={diario:[{campanha_id:'a',data:'2026-11-28'},{campanha_id:'a',data:'2026-11-27'}]},manifest={campanhas:[]};
  const before=JSON.stringify(base),snapshots={rows:[{campaignName:'A'}],dates:['2026-11-28']},adjustments=new Map([['a',{pendingConversions:2}]]);
  const context=sandbox.window.TestedProductsDomain.buildSalesContext({database:base,manifest,exchangeRate:5,overviewDomain:{authoritativeMccSnapshots:(m,options)=>{assert.equal(m,manifest);assert.equal(options.exchangeRate,5);return snapshots}},campaignDatabase:{salesAdjustmentMap:db=>{assert.equal(db,base);return adjustments}}});
  assert.equal(context.latestSnapshots,snapshots);
  assert.equal(context.salesAdjustments,adjustments);
  assert.deepEqual(Array.from(context.dailyByCampaign.get('a'),row=>row.data),['2026-11-27','2026-11-28']);
  assert.equal(JSON.stringify(base),before);
});
