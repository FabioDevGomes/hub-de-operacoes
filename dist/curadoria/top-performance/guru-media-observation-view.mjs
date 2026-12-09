import {mountOfferChartView} from './guru-media-chart-view.mjs?v=17';

// Observações anteriores permanecem nos registros; a tela exibe somente o gráfico.
export function mountGuruMediaObservationView({root,getOffer,getOffers,getTrend,onSaved}) {
  let loadedId='';let queue=Promise.resolve();
  const persist=action=>{const next=queue.then(action);queue=next.catch(()=>{});return next};
  const charts=mountOfferChartView({target:root.querySelector('.trends-search-row'),getOffer,getOffers,getTrend,onSaved,persist});
  function load(offer){const id=String(offer?.offerId||'');if(id===loadedId)return;loadedId=id;charts.load(offer)}
  return {load,refreshChart(){const offer=getOffer();if(offer)charts.load(offer)}};
}
