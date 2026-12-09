import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as image from '../src/product-diary/auction-image.mjs';

const context=vm.createContext({window:{}});
vm.runInContext(readFileSync(new URL('../src/product-diary/view.js',import.meta.url),'utf8'),context);
const {imageContext}=context.window.ProductDiaryView;

test('imagens mantêm associações corretas e Trends usa diretamente seu contexto',()=>{
  const campaign={accountId:'111',campaignId:'local-a',campaignName:'Oferta 01'},other={accountId:'222',campaignId:'local-b',campaignName:'Oferta 02',productKey:'oferta'};
  const action={customerId:'111',campaignId:'10',managerCustomerId:'999'},batches=[{campaigns:[{...action,campaignName:'Oferta 01'},{customerId:'222',campaignId:'20',managerCustomerId:'999',campaignName:'Oferta 02'}]}];
  const snapshot={analysisCurrent:campaign,imageCandidates:[other],campaignBatches:batches,googleAdsCampaignAction:action,productKey:'oferta'};
  const result=imageContext(snapshot,image,'trends');assert.equal(result.imageKind,'trends');assert.equal(result.relatedCampaigns.some(item=>item.campaignName==='Oferta 02'),true);assert.equal(imageContext({...snapshot,analysisCurrent:null},image,'trends'),null);
  const auction=imageContext(snapshot,image,'auction');assert.equal(auction.campaignName,'Oferta 01');assert.equal(auction.imageKind,undefined);
});
