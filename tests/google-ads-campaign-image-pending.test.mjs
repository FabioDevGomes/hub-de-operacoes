import {test} from 'node:test';
import assert from 'node:assert/strict';
import {imageUploadCandidates,pendingImageUploadTasks} from '../src/google-ads/google-ads-campaign-image-pending.mjs';

test('inclui imagem nova salva na prévia mesmo quando a imagem antiga foi pré-selecionada',()=>{
  const old={imageSha256:'old',fileName:'antiga',width:1000,height:1000,file:new Blob(['old'])};
  const added={imageSha256:'new',fileName:'nova',width:330,height:330,blob:new Blob(['new']),localSaved:true};
  const images=imageUploadCandidates([old],[added]);
  const uploads=[{customerId:'a',imageSha256:'old',status:'uploaded',campaignIds:['1']}];
  const tasks=pendingImageUploadTasks([{customerId:'a',campaignIds:['1']}],images,uploads);
  assert.deepEqual(tasks.map(task=>task.image.fileName),['nova']);
  assert.ok(tasks[0].image.file instanceof Blob);
});

test('envia apenas a imagem nova e as campanhas sem confirmação, por conta',()=>{
  const targets=[{customerId:'a',campaignIds:['1','2']},{customerId:'b',campaignIds:['3','4']}];
  const images=[{imageSha256:'old',fileName:'antiga'}, {imageSha256:'new',fileName:'nova'}];
  const uploads=[
    {customerId:'a',imageSha256:'old',status:'uploaded',campaignIds:['1','2'],width:1200,height:628},
    {customerId:'b',imageSha256:'old',status:'uploaded',campaignIds:['3','4'],width:1200,height:628},
    {customerId:'a',imageSha256:'new',status:'uploaded',campaignIds:['1']},
    {customerId:'b',imageSha256:'new',status:'failed',campaignIds:['3','4']},
  ];
  assert.deepEqual(pendingImageUploadTasks(targets,images,uploads).map(({account,image})=>[account.customerId,account.campaignIds,image.fileName]),[
    ['a',['2'],'nova'],['b',['3','4'],'nova'],
  ]);
  assert.deepEqual(targets[0].campaignIds,['1','2']);
});

test('combina confirmações parciais, rejeita falhas como confirmação e não duplica a mesma imagem',()=>{
  const target=[{customerId:'a',campaignIds:['1','2']}],image={imageSha256:'abc'};
  const uploads=[{customerId:'a',imageSha256:'abc',status:'uploaded',campaignIds:['1']},{customerId:'a',imageSha256:'abc',status:'uploaded',campaignIds:['2']}];
  assert.equal(pendingImageUploadTasks(target,[image,image],uploads).length,0);
  assert.deepEqual(pendingImageUploadTasks(target,[image,image],[uploads[0],{...uploads[1],status:'failed'}])[0].account.campaignIds,['2']);
});
