import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCopyFeedback,loadCopyFeedback} from '../src/google-ads/campaign-copy-feedback.mjs';
import {buildCopyFdpInstruction,copyCopyFdpInstruction} from '../src/google-ads/campaign-copy-request-instruction.mjs';
import {GOOGLE_ADS_CAMPAIGN_DRAFTS_STORAGE_KEY as KEY} from '../src/google-ads/google-ads-campaign-drafts-storage.mjs';
const fixture=(id,deliveryId='delivery-'+id)=>({id,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-11-01T00:00:00Z',values:{
 __hub_campaign_delivery_source:{deliveryId,productName:'Produto '+id,countries:['US'],affiliateUrl:'SECRET'},
 brand_bidding:'brand_bidding',headline:Array.from({length:12},(_,i)=>'Título '+i),
 description:Array.from({length:5},(_,i)=>'Descrição '+i),
 __hub_copy_headline_active:Array.from({length:12},(_,i)=>i<10),
 __hub_copy_description_active:Array.from({length:5},(_,i)=>i<3)}});
const storage=raw=>({getItem:key=>{assert.equal(key,KEY);return raw}});
test('inclui seleção salva anterior e não inclui o rascunho atual ou campos alheios',()=>{
 const drafts=[fixture('1'),fixture('2')], before=JSON.stringify(drafts);
 const result=buildCopyFeedback(drafts,{currentDraftId:'2'});
 assert.equal(result.avaliacoes.length,1);
 assert.equal(result.avaliacoes[0].titulos.mantidos.length,10);
 assert.deepEqual(result.avaliacoes[0].titulos.desativados,['Título 10','Título 11']);
 assert.deepEqual(result.avaliacoes[0].descricoes.desativados,['Descrição 3','Descrição 4']);
 assert.doesNotMatch(JSON.stringify(result),/SECRET/);assert.equal(JSON.stringify(drafts),before);
});
test('ignora incompletos, marcas inválidas e textos vazios',()=>{
 const a=fixture('a'),b=fixture('b'),c=fixture('c'),d=fixture('d');
 a.values.__hub_copy_headline_active[0]=false;b.values.__hub_copy_description_active[0]='true';c.values.description[4]='';delete d.values.__hub_copy_headline_active;
 assert.deepEqual(buildCopyFeedback([a,b,c,d]).avaliacoes,[]);
});
test('limita aos cinco rascunhos mais recentes e evita duplicar a mesma entrega',()=>{
 const list=Array.from({length:8},(_,i)=>{const d=fixture(String(i));d.updatedAt='2026-11-'+String(i+1).padStart(2,'0')+'T00:00:00Z';return d;});
 list.push({...fixture('new','delivery-7'),updatedAt:'2026-11-20T00:00:00Z'});
 const result=buildCopyFeedback(list);
 assert.equal(result.avaliacoes.length,5);assert.equal(result.avaliacoes[0].produto,'Produto new');assert.ok(!result.avaliacoes.some(x=>x.produto==='Produto 7'));
});
test('leitura local aproveita armazenamento existente e não bloqueia request sem histórico',async()=>{
 const values={schemaVersion:1,activeDraftId:'',drafts:[fixture('a')]};
 const result=await loadCopyFeedback({storage:storage(JSON.stringify(values))});
 assert.equal(result.feedback.avaliacoes.length,1);assert.equal(result.warning,false);
 assert.deepEqual(await loadCopyFeedback({storage:storage('quebrado')}),{feedback:null,warning:true});
 const empty=await loadCopyFeedback({storage:storage(null)});assert.deepEqual(empty.feedback.avaliacoes,[]);
});
test('modo central lê a chave central correta e respeita erro ou revisão incoerente',async()=>{
 const data={schemaVersion:1,activeDraftId:'',drafts:[fixture('central')]};
 const fetchImpl=async(url,opts)=>{assert.equal(url,'/central/transaction/read');assert.equal(JSON.parse(opts.body).operations[0].input.key,KEY);return {ok:true,json:async()=>({revision:2,results:[{revision:2,state:'present',value:JSON.stringify(data)}]})}};
 const result=await loadCopyFeedback({central:true,fetchImpl,storage:storage(null)});
 assert.equal(result.feedback.avaliacoes[0].produto,'Produto central');
 const failed=await loadCopyFeedback({central:true,fetchImpl:async()=>({ok:false})});assert.equal(failed.warning,true);
 const invalid=await loadCopyFeedback({central:true,fetchImpl:async()=>({ok:true,json:async()=>({revision:2,results:[{revision:1,state:'absent'}]})})});assert.equal(invalid.warning,true);
});


test('botão Request existente incorpora escolhas salvas ao payload FDP', async()=>{
 const {readFile}=await import('node:fs/promises'),vm=await import('node:vm');
 const source=await readFile(new URL('../src/google-ads/google-ads-campaign-creation-view.mjs',import.meta.url),'utf8');
 const start=source.indexOf("  copyFdpRequestButton.addEventListener('click'");
 const end=source.indexOf("  copyFdpResponseButton.addEventListener('click'",start);
 assert.ok(start>=0 && end>start);
 let handler, request;
 const contextData={id_entrega:'delivery-current',id_rascunho:'draft-current',oferta:{offerKey:'1',platformCode:'GM',brandBidding:'brand_bidding'},destinos:[{conta_id:'123',url_presell:'https://example.test'}],paises:'US',palavras_chave:'x',palavras_negativas:''};
 const saved=storage(JSON.stringify({schemaVersion:1,activeDraftId:'',drafts:[fixture('historico')]}));
 const sandbox=vm.createContext({buildCopyFdpInstruction,copyCopyFdpInstruction:async()=>true,copyFdpRequestButton:{addEventListener:(_,fn)=>handler=fn},copyFdpResponseButton:{},copyFdpContext:()=>contextData,curationBrandBiddingInputs:[{checked:true,value:'brand_bidding'}],loadCopyFeedback:args=>loadCopyFeedback({...args,storage:saved}),centralDraft:null,copyFdpPost:async(path,data)=>{request={path,data};return {id_request:'abc',caminho:'request.json'}},copyFdpKey:()=> 'key',window:{localStorage:{getItem:()=>null,setItem:()=>{}}},renderCopyFdpTimes:()=>{},copyFdpStatus:{}});
 vm.runInContext(source.slice(start,end),sandbox);
 await handler();
 assert.equal(request.path,'/api/campaign-copy-fdp/request');
 assert.equal(request.data.dados.feedback_copy.avaliacoes[0].produto,'Produto historico');
 assert.equal(request.data.dados.feedback_copy.avaliacoes[0].titulos.desativados.length,2);
 assert.equal(request.data.dados.id_entrega,'delivery-current');
 assert.match(sandbox.copyFdpStatus.textContent,/Request FDP criado/);
});

test('Request continua sendo criado quando histórico não pode ser lido', async()=>{
 const {readFile}=await import('node:fs/promises'),vm=await import('node:vm');
 const source=await readFile(new URL('../src/google-ads/google-ads-campaign-creation-view.mjs',import.meta.url),'utf8');
 const start=source.indexOf("  copyFdpRequestButton.addEventListener('click'");
 const end=source.indexOf("  copyFdpResponseButton.addEventListener('click'",start);
 let handler, request;
 const contextData={id_entrega:'delivery-current',id_rascunho:'draft-current',oferta:{offerKey:'1',platformCode:'GM'},destinos:[{conta_id:'123',url_presell:'https://example.test'}]};
 const sandbox=vm.createContext({buildCopyFdpInstruction,copyCopyFdpInstruction:async()=>true,copyFdpRequestButton:{addEventListener:(_,fn)=>handler=fn},copyFdpResponseButton:{},copyFdpContext:()=>contextData,curationBrandBiddingInputs:[{checked:true,value:'brand_bidding'}],loadCopyFeedback:async()=>({feedback:null,warning:true}),centralDraft:null,copyFdpPost:async(path,data)=>{request=data;return {id_request:'abc',caminho:'request.json'}},copyFdpKey:()=> 'key',window:{localStorage:{getItem:()=>null,setItem:()=>{}}},renderCopyFdpTimes:()=>{},copyFdpStatus:{}});
 vm.runInContext(source.slice(start,end),sandbox);await handler();
 assert.equal(request.dados.feedback_copy,undefined);assert.match(sandbox.copyFdpStatus.textContent,/Histórico de escolhas indisponível/);
});

test('mensagem usa o caminho da request e preserva o escopo de revisão',()=>{
 const message=buildCopyFdpInstruction({requestPath:'C:/produto/request.json',deliveryId:'delivery-1',product:'Produto'});
 assert.match(message,/C:\/produto\/request\.json/);assert.match(message,/Produto: Produto/);assert.match(message,/feedback/);assert.match(message,/Não crie nem publique campanhas/);
 assert.throws(()=>buildCopyFdpInstruction({requestPath:'',deliveryId:'delivery-1'}),/incompleta/);
});
test('cópia relata sucesso ou falha sem alterar o request',async()=>{
 let copied='';assert.equal(await copyCopyFdpInstruction('texto',async text=>{copied=text}),true);assert.equal(copied,'texto');
 assert.equal(await copyCopyFdpInstruction('texto',async()=>{throw Error('bloqueado')}),false);
 assert.equal(await copyCopyFdpInstruction('texto',undefined),false);
});
test('falha de clipboard exibe mensagem manual sem repetir a criação do Request',async()=>{
 const {readFile}=await import('node:fs/promises'),vm=await import('node:vm');
 const source=await readFile(new URL('../src/google-ads/google-ads-campaign-creation-view.mjs',import.meta.url),'utf8');
 const start=source.indexOf("  copyFdpRequestButton.addEventListener('click'");
 const end=source.indexOf("  copyFdpResponseButton.addEventListener('click'",start);
 let handler,calls=0,appended=null;
 const ctx={id_entrega:'delivery-1',id_rascunho:'draft-1',oferta:{productName:'Produto',offerKey:'1',platformCode:'GM'}};
 const sandbox=vm.createContext({buildCopyFdpInstruction,copyCopyFdpInstruction,copyFdpRequestButton:{addEventListener:(_,fn)=>handler=fn},copyFdpResponseButton:{},copyFdpContext:()=>ctx,curationBrandBiddingInputs:[{checked:true,value:'brand_bidding'}],loadCopyFeedback:async()=>({feedback:null,warning:false}),centralDraft:null,copyFdpPost:async()=>{calls++;return {id_request:'id',caminho:'C:/p/request.json'}},copyFdpKey:()=> 'key',window:{localStorage:{getItem:()=>null,setItem:()=>{}}},renderCopyFdpTimes:()=>{},copyFdpStatus:{append:element=>appended=element},document:{createElement:()=>({style:{},setAttribute(){}})}});
 vm.runInContext(source.slice(start,end),sandbox);await handler();
 assert.equal(calls,1);assert.match(sandbox.copyFdpStatus.textContent,/Request FDP criado/);assert.match(sandbox.copyFdpStatus.textContent,/copiar automaticamente/);
 assert.match(appended.value,/C:\/p\/request\.json/);assert.equal(appended.readOnly,true);
});
