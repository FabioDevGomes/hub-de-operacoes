import { test } from 'node:test';
import assert from 'node:assert/strict';
import { campaignImpressionNotificationMessage } from '../src/google-ads/campaign-impression-notification.mjs';

test('aviso pendente mostra a data da captura e não confunde a data no nome com hoje', () => {
  const message = campaignImpressionNotificationMessage({date:'2026-12-02', campaignName:'01/12 - Boltz Retro Device 10', impressions:12});
  assert.equal(message, 'Em 02/12/2026 (D0 da conta), 01/12 - Boltz Retro Device 10 registrou 12 impressões.');
  assert.doesNotMatch(message, /Hoje/);
});
