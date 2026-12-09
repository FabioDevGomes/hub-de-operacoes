import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPresellRequestInstruction,copyPresellRequestInstruction} from '../src/copy-ficha/presell-request-instruction.mjs';
test('mensagem identifica a entrega e o arquivo e mantém o escopo de revisão',()=>{const value=buildPresellRequestInstruction({deliveryId:'delivery-abc',requestPath:'C:\\dados\\request.json'});for(const piece of ['delivery-abc','C:\\dados\\request.json','HTML','tracking','Não publique'])assert.ok(value.includes(piece));assert.throws(()=>buildPresellRequestInstruction({deliveryId:'delivery-abc',requestPath:'x\ny'}))});
test('cópia informa sucesso ou falha sem perder a Request',async()=>{let seen='';assert.equal(await copyPresellRequestInstruction('texto',async v=>{seen=v}),true);assert.equal(seen,'texto');assert.equal(await copyPresellRequestInstruction('texto',async()=>{throw Error('bloqueado')}),false);assert.equal(await copyPresellRequestInstruction('texto'),false)});
