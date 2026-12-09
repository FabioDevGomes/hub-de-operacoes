import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hideRoutineD1Review, showCaptureHistoryRecord} from '../src/google-ads/google-ads-history-visibility.mjs';

test('oculta pausas manuais sem ocultar atualizações e pausas automáticas', () => {
  const record = Object.freeze({id:'1', completedAtUtc:'2026-12-06T10:40:00Z', eventType:'manual_pause'});
  assert.equal(showCaptureHistoryRecord(record), false);
  for (const eventType of ['automatic_pause', 'automatic_pause_observed', 'update', undefined]) {
    assert.equal(showCaptureHistoryRecord({...record, eventType}), true);
  }
  assert.equal(showCaptureHistoryRecord(null), false);
  assert.equal(showCaptureHistoryRecord({...record, id:''}), false);
  assert.equal(showCaptureHistoryRecord({...record, completedAtUtc:''}), false);
});

test('esconde somente revisão D-1 automática completa sem diferenças',()=>{
  const record={periodType:'D-1',executionMode:'automatic',executionPass:'reconciliation',status:'completed',comparedCampaignDateCount:12,captureDatesWithoutBaseline:0,diffRowCount:0,changedFieldCount:0,changes:[]};
  const complete={coverage:{complete:true}};
  assert.equal(hideRoutineD1Review(record,complete),true);
  for(const change of [{status:'failed'},{diffRowCount:1},{changedFieldCount:1},{captureDatesWithoutBaseline:1},{comparedCampaignDateCount:0},{executionPass:'initial'},{periodType:'D0'},{changes:[{}]}]) assert.equal(hideRoutineD1Review({...record,...change},complete),false);
  assert.equal(hideRoutineD1Review(record,{coverage:{complete:false}}),false);
  assert.equal(hideRoutineD1Review(record,null),false);
});
