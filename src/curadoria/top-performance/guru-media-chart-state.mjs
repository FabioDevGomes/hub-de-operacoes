import {sharedChartSource} from './guru-media-shared-chart.mjs?v=1';
export function chartMode(offer={},trend={},offers=[]) {
  if (sharedChartSource(offer,offers,'trendsChartImage') || sharedChartSource(offer,offers,'trendsChartImage2')) return 'saved';
  const latest = [...(trend.assessments||[])].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')) || String(b.capturedAt||'').localeCompare(String(a.capturedAt||'')))[0];
  return latest?.status === 'no_data' ? 'illustration' : 'empty';
}
