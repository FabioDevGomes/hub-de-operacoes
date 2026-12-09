import test from 'node:test';
import assert from 'node:assert/strict';
import {observationForDay,persistentObservationLines} from '../src/meu-tempo/meu-tempo-view.mjs';

test('linhas marcadas são herdadas sem copiar observações do dia',()=>{
  const days=[{date:'2026-12-03',observations:'--- primeira\nnota do dia\n--- segunda'}];
  assert.equal(persistentObservationLines(days[0].observations),'--- primeira\n--- segunda');
  assert.equal(observationForDay(days,{},'2026-12-04','2026-12-03'),'--- primeira\n--- segunda');
});
test('preserva anotações existentes e respeita a remoção salva',()=>{
  const days=[{date:'2026-12-03',observations:'--- lembrete\ntexto'},{date:'2026-12-04',observations:'nota já existente'}];
  assert.equal(observationForDay(days,{},'2026-12-04','2026-12-04'),'nota já existente\n--- lembrete');
  assert.equal(observationForDay(days,{observationFirstLines:{'2026-12-04':''}},'2026-12-05','2026-12-04'),'');
  assert.equal(observationForDay(days,{},'2026-12-04','2026-12-05'),'nota já existente');
});
