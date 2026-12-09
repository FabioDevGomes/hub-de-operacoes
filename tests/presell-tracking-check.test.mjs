import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { evaluatePresellTracking, recoverTrackingIdentities } from '../src/copy-ficha/presell-tracking-check.mjs';
const targets=[{accountId:'1',publicUrl:'https://one.example',productKey:'key1'},{accountId:'2',publicUrl:'https://two.example',productKey:'key2'}];
test('exige visita e clique para cada domínio e Track',()=>{const rows=[{presellHost:'one.example',productKey:'key1',pageViews:1,outboundClicks:1},{presellHost:'two.example',productKey:'key2',pageViews:1,outboundClicks:0},{presellHost:'two.example',productKey:'wrong',pageViews:0,outboundClicks:1}];assert.equal(evaluatePresellTracking(targets,rows).complete,false);rows.push({presellHost:'two.example',productKey:'key2',pageViews:0,outboundClicks:1});assert.equal(evaluatePresellTracking(targets,rows).complete,true);assert.throws(()=>evaluatePresellTracking([{publicUrl:'https://one.example'}],rows));});

test('recupera identidade ausente somente de Track existente e correspondente',()=>{
 const legacy=[{accountId:'1234567890',publicUrl:'https://one.example'}];
 const plan={accountId:'1234567890',hostname:'one.example',productKey:'produto-conta-7890',action:'reuse'};
 assert.equal(recoverTrackingIdentities(legacy,[plan])[0].productKey,plan.productKey);
 assert.equal(legacy[0].productKey,undefined);
 assert.throws(()=>recoverTrackingIdentities(legacy,[{...plan,action:'register'}]));
 assert.throws(()=>recoverTrackingIdentities(legacy,[{...plan,hostname:'other.example'}]));
 assert.throws(()=>recoverTrackingIdentities(legacy,[plan,plan]));
});
