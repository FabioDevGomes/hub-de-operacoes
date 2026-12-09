import test from 'node:test';
import assert from 'node:assert/strict';
import {checkGuruMediaGoogleAdsSaleStatus} from '../src/tracking/tracking-service.mjs';

test('consulta somente a solicitação existente sem enviar evento',async()=>{
  const token='a'.repeat(64),admin='b'.repeat(64),saleKey='22313904-35a6-4f96-8abf-700b1a1595ea';
  let requests=0;
  const fetchImpl=async(_url,options)=>{requests++;assert.deepEqual(JSON.parse(options.body),{report_type:'google_ads_check_sale_status',sale_key:saleKey});return {ok:true,json:async()=>({ok:true,report_type:'google_ads_check_sale_status',has_submission:true,status:'accepted',error_code:null})}};
  assert.equal((await checkGuruMediaGoogleAdsSaleStatus(token,admin,saleKey,{fetchImpl})).status,'accepted');
  assert.equal(requests,1);
  assert.throws(()=>checkGuruMediaGoogleAdsSaleStatus(token,admin,'invalido',{fetchImpl}),/identificador/);
});
