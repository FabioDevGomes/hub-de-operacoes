import {deliveryPendingSteps} from '../top-performance/guru-media-andamento.mjs?v=product-name-1';
import {clickBankImageCandidates} from './clickbank-image-keyword-candidates.mjs?v=1';
import {commissionUsdForOffer} from './clickbank-top-offers-domain.mjs?v=6';
export function clickBankProgressContext(item,meta={},trend={},images={},decision={}) {
 return {offer:{...meta,offerId:item.offerKey,infoOrigin:true,payout:{currency:'USD',value:commissionUsdForOffer(item,meta)}},trend:{...trend,salesPageType:meta.salesPageType,pageDraft:trend.pageDraft?{...trend.pageDraft,salesPageType:meta.salesPageType}:undefined},images:{...images,negativeKeywordCandidates:clickBankImageCandidates(images)},decision,offers:[]};
}
export function clickBankPendingSteps(item,meta,trend,images,decision){return deliveryPendingSteps(clickBankProgressContext(item,meta,trend,images,decision))}
