import test from 'node:test';
import assert from 'node:assert/strict';
import { retainQuotaEventsForDisplay } from '../src/google-ads/google-ads-quota-observability-storage.mjs';
import { summarizeGoogleAdsQuotaTelemetry } from '../src/google-ads/google-ads-quota-observability-domain.mjs';

test('limita detalhes a 24 horas sem alterar a visão de 24 horas nem os totais', () => {
 const now=Date.parse('2026-12-05T12:00:00Z');
 const events=[{operation:'accounts',atUtc:'2026-12-04T11:59:59Z',outcome:'success'}, {operation:'accounts',atUtc:'2026-12-04T12:00:00Z',outcome:'success'}, {operation:'accounts',atUtc:'2026-12-05T11:00:00Z',outcome:'failed'}, {operation:'accounts',atUtc:'inválida',outcome:'success'}];
 const snapshot={recent:events,totals:{accounts:{attempts:12,successes:10,failures:2}}};
 const retained=retainQuotaEventsForDisplay(events,now);
 assert.equal(retained.length,3);
 assert.deepEqual(summarizeGoogleAdsQuotaTelemetry({...snapshot,recent:retained},'24h',now),summarizeGoogleAdsQuotaTelemetry(snapshot,'24h',now));
 assert.deepEqual(summarizeGoogleAdsQuotaTelemetry({...snapshot,recent:retained},'total',now),summarizeGoogleAdsQuotaTelemetry(snapshot,'total',now));
 assert.equal(events.length,4);
 assert.throws(()=>retainQuotaEventsForDisplay(events,NaN));
});
