import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildGa4PresellReports,parseGa4PresellReports} from '../src/tracking/ga4-report-domain.mjs';
test('filtro isola domínio exato e período para cada relatório',()=>{
  const {requests}=buildGa4PresellReports({hostname:'SHOP.EXAMPLE.COM',startDate:'2026-12-01',endDate:'2026-12-03'});
  assert.equal(requests.length,2);
  for(const report of requests){assert.equal(report.dimensionFilter.filter.stringFilter.value,'shop.example.com');assert.equal(report.dimensionFilter.filter.stringFilter.matchType,'EXACT');assert.equal(report.dateRanges[0].endDate,'2026-12-03')}
  assert.throws(()=>buildGa4PresellReports({hostname:'https://shop.example.com/',startDate:'2026-12-01',endDate:'2026-12-03'}));
  assert.throws(()=>buildGa4PresellReports({hostname:'shop.example.com',startDate:'2026-02-30',endDate:'2026-12-03'}));
});
test('lê métricas sem confundir cliques, sessões e avanço',()=>{
 const result=parseGa4PresellReports({reports:[{rows:[{metricValues:[{value:'10'},{value:'6'},{value:'12'}]}]},{rows:[{dimensionValues:[{value:'mobile'}],metricValues:[{value:'8'}]}]}]});
 assert.deepEqual(result,{sessions:10,engagedSessions:6,pageViews:12,byDevice:[{device:'mobile',sessions:8}],thresholded:false});
 assert.throws(()=>parseGa4PresellReports({reports:[{}, {rows:[{dimensionValues:[{value:'mobile'}],metricValues:[{value:'oops'}]}]}]}));
 assert.throws(()=>parseGa4PresellReports({reports:[{metadata:{dataLossFromOtherRow:true}},{}]}));
});
