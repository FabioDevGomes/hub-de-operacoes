import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';
const context=vm.createContext({window:{},Intl,Date});
vm.runInContext(await readFile(new URL('../src/product-diary/analysis-panel.js',import.meta.url),'utf8'),context);
const render=context.window.CampaignAnalysisPanel.analysisContext;
test('base mostra período, métricas, limite configurado e ressalva sobre resumo salvo',()=>{const text=render({dates:['2026-11-26','2026-11-20'],totals:{C:9,F:0,O:83.12},budget:{investment:83.12,limit:232.66,commissionTestPercent:50},updatedAt:'2026-11-26T20:00:00Z'});assert.match(text,/20\/11\/2026 a 26\/11\/2026/);assert.match(text,/Cliques: 9.*Conversões oficiais: 0/);assert.match(text,/35,7% utilizado/);assert.match(text,/50% da comissão/);assert.match(text,/17:00/);assert.match(text,/não foram registradas/)});
test('ausências não são apresentadas como zero ou regra inexistente',()=>{const text=render({dates:[],totals:{C:null,F:null,O:null}});assert.match(text,/Período do Diário indisponível/);assert.match(text,/Cliques: indisponíveis/);assert.match(text,/Limite atual indisponível/);assert.doesNotMatch(text,/regra inicial configurada/)});
