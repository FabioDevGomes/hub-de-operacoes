import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeWaterReminderEntry} from '../src/meu-tempo/meu-tempo-storage.mjs';

test('lembrete cria lançamentos de um copo e meio copo usando o volume configurado',()=>{
  const item={id:'item-agua',name:'Água',type:'number',inputUnit:'water_unit',categoryId:'saude',productive:false};
  const now=new Date(2026,10,26,15,30);
  const full=makeWaterReminderEntry(1,now,item,400),half=makeWaterReminderEntry(0.5,now,item,400);
  assert.equal(full.value,400); assert.equal(half.value,200);
  assert.equal(half.date,'2026-11-26'); assert.equal(half.createdAt,now.toISOString());
  assert.equal(half.source,'manual'); assert.equal(half.itemNameSnapshot,'Água');
  assert.equal(half.categoryIdSnapshot,'saude'); assert.notEqual(full.id,half.id);
  assert.equal(makeWaterReminderEntry(0.5,now,item,undefined).value,175);
});

test('lembrete rejeita item ausente, volume inválido e quantidades não oferecidas',()=>{
  const item={id:'item-agua',name:'Água',type:'number',inputUnit:'water_unit'},now=new Date();
  assert.throws(()=>makeWaterReminderEntry(1,now,null,350));
  assert.throws(()=>makeWaterReminderEntry(1,now,item,0));
  assert.throws(()=>makeWaterReminderEntry(2,now,item,350));
});
