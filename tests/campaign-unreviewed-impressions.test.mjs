import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eligible,mount} from '../src/google-ads/campaign-unreviewed-impressions.mjs';

test('usa impressões acumuladas e ignora campanhas já analisadas',()=>{
  const rows=[{campaignInternalId:'a',campaignName:'Campanha A',impressions:9},{campaignInternalId:'b',campaignName:'Campanha B',impressions:15},{campaignInternalId:'c',campaignName:'Campanha C',impressions:30}],observations=[{campanha_id:'c',eventos:[{tipo:'google_ads_search_terms_analysis',acao:'review_search_terms'}]}];
  assert.deepEqual(eligible(rows,observations,10).map(x=>x.campaignInternalId),['b']);
});

test('exibe uma vez por campanha, preserva alerta aberto e respeita avisos anteriores',()=>{
  const originals=Object.fromEntries(['document','window','localStorage'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])),saved=new Map([['hub:unreviewed-impressions:seen',JSON.stringify({legacy:true})]]),listeners={},windowListeners={},nodes=[];
  let focused=false;const data={rows:[{campaignInternalId:'legacy',campaignName:'Antiga',impressions:20},{campaignInternalId:'a',campaignName:'Campanha A',impressions:10}],observations:[]};
  const makeBanner=()=>{const parts={p:{textContent:''},'[data-open]':{style:{}},'[data-dismiss]':{style:{}}};return {style:{},offsetHeight:100,setAttribute(){},querySelector:key=>parts[key],querySelectorAll:()=>[parts['[data-open]'],parts['[data-dismiss]']],remove(){this.removed=true},parts}};
  try{
    globalThis.localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
    globalThis.document={visibilityState:'visible',hasFocus:()=>focused,createElement:makeBanner,querySelector:()=>null,body:{append(node){nodes.push(node)}},addEventListener(type,fn){listeners[type]=fn},dispatchEvent(){}};
    globalThis.window={innerHeight:800,addEventListener(type,fn){windowListeners[type]=fn}};
    mount(()=>data);assert.equal(nodes.length,0,'aba sem foco não consome o aviso');focused=true;windowListeners.focus();assert.equal(nodes.length,1);assert.match(nodes[0].parts.p.textContent,/Campanha A/);
    data.rows[1].impressions=20;listeners['hub:unreviewed-refresh']();assert.equal(nodes.length,1,'atualização mantém o aviso aberto');
    nodes[0].parts['[data-dismiss]'].onclick();assert.equal(nodes[0].removed,true);data.rows[1].impressions=30;listeners['hub:unreviewed-refresh']();assert.equal(nodes.length,1,'não reaparece após mais impressões');
    assert.deepEqual(JSON.parse(saved.get('hub:unreviewed-impressions:seen')),{legacy:true,a:true});
    mount(()=>data);assert.equal(nodes.length,1,'a marca persiste em nova montagem');
  }finally{for(const [key,descriptor] of Object.entries(originals)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}}
});
