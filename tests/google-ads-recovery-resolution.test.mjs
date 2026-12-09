import test from 'node:test';import assert from 'node:assert/strict';import {normalizeRecoveryResolution} from '../src/google-ads/google-ads-recovery-resolution.mjs';
const attempt={attemptId:'a',state:'uncertain',startedAtUtc:'2026-12-08T19:00:00Z',completedAtUtc:'2026-12-08T19:01:00Z',errorMessage:'erro original'};
const resolution={attemptId:'a',campaignId:'123',campaignStatus:'ENABLED',checkedAtUtc:'2026-12-08T19:02:00Z'};
test('aceita uma resolução posterior mantendo a tentativa original',()=>{const attempts=[{...attempt}];assert.deepEqual(normalizeRecoveryResolution(resolution,attempts),resolution);assert.equal(attempts[0].state,'uncertain');assert.equal(attempts[0].errorMessage,'erro original');});
test('rejeita resolução de outra tentativa, data anterior e ID inválido',()=>{for(const change of [{attemptId:'b'},{checkedAtUtc:'2026-12-08T18:00:00Z'},{campaignId:'0'},{campaignStatus:'PAUSED'}])assert.equal(normalizeRecoveryResolution({...resolution,...change},[attempt]),undefined);assert.equal(normalizeRecoveryResolution(resolution,[attempt,{...attempt,attemptId:'b'}]),undefined)});

