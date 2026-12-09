import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fetchGa4PresellReport,fetchGa4ViaTracking} from '../src/tracking/ga4-report-client.mjs';
const options={propertyId:'12345',hostname:'example.com',startDate:'2026-12-01',endDate:'2026-12-03',getAccessToken:async()=> 'temporary-token'};
test('consulta pontual envia token no cabeçalho e filtra a pré-sell',async()=>{
 let call;const result=await fetchGa4PresellReport({...options,fetchImpl:async(url,init)=>{call={url,init};return {ok:true,json:async()=>({reports:[{rows:[{metricValues:[{value:'5'},{value:'2'},{value:'6'}]}]},{rows:[]}]})}}});
 assert.equal(result.sessions,5);assert.equal(call.url,'https://analyticsdata.googleapis.com/v1beta/properties/12345:batchRunReports');
 assert.equal(call.init.headers.Authorization,'Bearer temporary-token');assert.equal(call.url.includes('temporary-token'),false);assert.equal(call.init.credentials,'omit');
 assert.equal(JSON.parse(call.init.body).requests[0].dimensionFilter.filter.stringFilter.value,'example.com');
});
test('ponte usa token do Hub e não consulta quando ele está ausente',async()=>{
 let called=false;const input={hostname:'example.com',startDate:'2026-12-01',endDate:'2026-12-03'};
 await assert.rejects(fetchGa4ViaTracking({...input,storage:{getItem:()=>null},fetchImpl:async()=>{called=true}}),/token/);assert.equal(called,false);
 const result=await fetchGa4ViaTracking({...input,storage:{getItem:()=> 'a'.repeat(64)},fetchImpl:async(url,init)=>{assert.equal(url,'https://track.travenzo.shop/ga4-report.php');assert.equal(init.headers.Authorization,'Bearer '+'a'.repeat(64));return {ok:true,json:async()=>({ok:true,reports:[{rows:[]},{rows:[]}]})}}});
 assert.equal(result.sessions,0);
});
test('não consulta sem propriedade válida e não expõe segredos em falhas',async()=>{
 let called=false;await assert.rejects(fetchGa4PresellReport({...options,propertyId:'../bad',fetchImpl:async()=>{called=true}}));assert.equal(called,false);
 await assert.rejects(fetchGa4PresellReport({...options,fetchImpl:async()=>{throw Error('temporary-token')}}),e=>!e.message.includes('temporary-token'));
 await assert.rejects(fetchGa4PresellReport({...options,fetchImpl:async()=>({ok:false,status:403})}),/autorização/);
});
