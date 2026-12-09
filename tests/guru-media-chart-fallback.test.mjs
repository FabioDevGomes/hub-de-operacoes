import test from 'node:test';
import assert from 'node:assert/strict';
import {chartMode} from '../src/curadoria/top-performance/guru-media-chart-state.mjs';
import {andamento} from '../src/curadoria/top-performance/guru-media-andamento.mjs';
import {GURU_MEDIA_DECISION_OPTIONS} from '../src/curadoria/top-performance/guru-media-decision-options.mjs';
const item=(status,date)=>({status,date,capturedAt:date});
test('imagem ilustrativa só para dados insuficientes atuais e sem captura salva',()=>{assert.equal(chartMode({},{}),'empty');assert.equal(chartMode({},{assessments:[item('no_data','2026-01-01')]}),'illustration');assert.equal(chartMode({},{assessments:[item('no_data','2026-01-01'),item('up','2026-01-02')]}),'empty');assert.equal(chartMode({trendsChartImage:new Blob(['real'])},{assessments:[item('no_data','2026-01-01')]}),'saved')});
test('progresso aceita ilustração sem sobrescrever captura e opção está disponível',()=>{const rows=andamento({trend:{assessments:[item('no_data','2026-01-01')]}});assert.equal(rows.find(x=>x.nome==='Google Trends').estado,'Concluída');assert.ok(GURU_MEDIA_DECISION_OPTIONS.some(x=>x.value==='Coleta de imagens'))});
