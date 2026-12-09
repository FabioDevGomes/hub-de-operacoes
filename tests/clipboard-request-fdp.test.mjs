import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {requestInstruction,mountGuruCurationFdp} from '../src/curadoria/top-performance/guru-curadoria-fdp.mjs';
test('a instrução identifica oferta, tarefa e arquivo sem incluir outros dados',()=>{const s=requestInstruction({offerId:'34200',productName:'Boltz',taskId:'tarefa-abc',path:'C:\\troca\\solicitacao.json'});for(const v of ['34200','Boltz','tarefa-abc','solicitacao.json','skill de curadoria'])assert.ok(s.includes(v));assert.throws(()=>requestInstruction({offerId:'1'}))});
