import * as DecisionUI from '../decision-ui.mjs?v=curation-decision-start-delivery-2';
import {GURU_MEDIA_DECISION_OPTIONS} from '../top-performance/guru-media-decision-options.mjs?v=11';

export function normalizePageClassification(value){return value==='review'||value==='cookies'||value==='vsl'?value:null}
export function pageClassificationLabel(value){const normalized=normalizePageClassification(value);return normalized==='cookies'?'cookies':normalized==='review'?'review':normalized==='vsl'?'VSL':''}
const MARKET_SCOPES=new Set(['world','one-country','some-countries']);
export function normalizeMarketScope(value){return MARKET_SCOPES.has(value)?value:null}
export function marketScopeLabel(value){const normalized=normalizeMarketScope(value);return normalized==='world'?'Mundo':normalized==='one-country'?'Um país':normalized==='some-countries'?'Alguns países':''}

export const DEFAULT_DECISION=DecisionUI.DEFAULT_DECISION;
export const CURATION_OPTIONS=Object.freeze([
  ...GURU_MEDIA_DECISION_OPTIONS,
  Object.freeze({value:'Precisa solicitar acesso',tone:'request-sent'})
]);
export const OPTIONS=Object.freeze([
  ...CURATION_OPTIONS,
  Object.freeze({value:'Solicitação Enviada',tone:'review'}),
  Object.freeze({value:'Precisa de aprovação',tone:'review'})
]);

export function normalizeDecision(value){return DecisionUI.normalizeDecision(value,OPTIONS)}
export function rowClass(value){
  const normalized=normalizeDecision(value);
  if(normalized==='Solicitação Enviada'||normalized==='Precisa de aprovação')return 'decision-row-request';
  return DecisionUI.rowClass(normalized,OPTIONS);
}
export function buttonHtml(value,attribute,identity){return DecisionUI.buttonHtml(value,attribute,identity,OPTIONS)}
export function openDecisionPicker(settings){return DecisionUI.openDecisionPicker({...settings,options:OPTIONS})}
