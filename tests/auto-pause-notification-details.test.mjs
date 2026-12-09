import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context=vm.createContext({});
vm.runInContext(await readFile(new URL('../src/overview/auto-pause-notification-details.js',import.meta.url),'utf8'),context);
const details=context.HubAutoPauseNotificationDetails;
function element(tag,children=[],classes=[]){return {nodeType:1,tagName:tag.toUpperCase(),childNodes:children,classList:classes,children:[],append(child){this.children.push(child)}}}
function documentFor(nodes=[]){const elements=new Map();for(const id of ['autoPauseDetailsDialog','autoPauseDetailsTitle','autoPauseDetailsDescription','autoPauseDetailsList'])elements.set(id,{children:[],textContent:'',open:false,append(child){this.children.push(child)},replaceChildren(){this.children=[]},showModal(){this.open=true}});return{elements,getElementById:id=>elements.get(id),createDocumentFragment:()=>element('fragment'),createTextNode:text=>({nodeType:3,textContent:text}),createElement(tag){if(tag==='template')return{content:{childNodes:nodes},set innerHTML(value){this.value=value}};return element(tag)}}}

test('mostra dados antigos disponíveis sem inventar o conteúdo da confirmação',()=>{
  const doc=documentFor();details.open({campaignName:'Campanha',ruleLabel:'Regra escolhida'},doc);
  assert.match(doc.elements.get('autoPauseDetailsDescription').textContent,/não foram preservados/);
  assert.equal(doc.elements.get('autoPauseDetailsList').children[0].textContent,'Campanha · Regra: Regra escolhida');
  assert.equal(doc.elements.get('autoPauseDetailsDialog').open,true);
});
test('apresenta conteúdo salvo removendo elementos e atributos que não são de apresentação',()=>{
  const text={nodeType:3,textContent:'Campanha'},node=element('li',[text,element('script',[{nodeType:3,textContent:'malicioso'}])],['pause-comparison-item','untrusted']);
  const doc=documentFor([node]);details.open({details:{product:'Produto',candidatesHtml:'saved'}},doc);
  const copy=doc.elements.get('autoPauseDetailsList').children[0].children[0];
  assert.equal(copy.className,'pause-comparison-item');assert.equal(copy.children.length,1);assert.equal(copy.children[0].textContent,'Campanha');
  assert.equal(doc.elements.get('autoPauseDetailsTitle').textContent,'Pausa aplicada · Produto');
});

test('identifica a campanha pausada pelo vínculo e recusa nomes ambíguos',()=>{
  const records=[{id:'a',nome_mcc:'Campanha'},{id:'b',nome_mcc:'Campanha'}];
  const inventory=new Map([['a',{managerCustomerId:'1234567890',customerId:'1234567891',campaignId:'42'}],['b',{managerCustomerId:'1234567890',customerId:'1234567891',campaignId:'43'}]]);
  assert.equal(details.resolveCampaign({campaignName:'Campanha',id:'automatic-pause:1234567890:1234567891:42:2026-12-03'},records,inventory).campaignInternalId,'a');
  assert.equal(details.resolveCampaign({campaignName:'Campanha'},records,inventory),null);
  assert.equal(details.resolveCampaign({campaignName:'Campanha',campaignInternalId:'b'},records,inventory).campaignInternalId,'b');
});

test('identifica referência pelo ID Google Ads único e recusa ID ambíguo',()=>{
  const records=[{id:'a'},{id:'b'}];
  const inventory=new Map([['a',{campaignId:'42'}],['b',{campaignId:'43'}]]);
  assert.equal(details.resolveCampaign({campaignName:'Referência',referenceCampaignId:'43'},records,inventory).campaignInternalId,'b');
  inventory.set('a',{campaignId:'43'});
  assert.equal(details.resolveCampaign({campaignName:'Referência',referenceCampaignId:'43'},records,inventory),null);
  assert.equal(details.resolveCampaign({campaignName:'Referência',referenceCampaignId:'99'},records,inventory),null);
});

test('botão abre o Diário correto e fica desabilitado quando não há vínculo',()=>{
  const doc=documentFor();let opened=null;
  const button={};doc.elements.set('autoPauseDetailsOpenDiary',button);
  doc.elements.get('autoPauseDetailsDialog').close=function(){this.open=false};
  const diary={campaignName:'Pausada',campaignInternalId:'a'};
  details.open({campaignName:'Pausada'},doc,null,()=>diary,value=>{opened=value});
  assert.equal(button.disabled,false);button.onclick();assert.equal(opened,diary);assert.equal(doc.elements.get('autoPauseDetailsDialog').open,false);
  details.open({campaignName:'Pausada'},doc,null,()=>null,()=>{});
  assert.equal(button.disabled,true);assert.equal(button.onclick,null);
});
