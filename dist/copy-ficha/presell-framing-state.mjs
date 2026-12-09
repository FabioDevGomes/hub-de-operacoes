export const DEFAULT_FRAMING = Object.freeze({desktopX:50,desktopY:50,desktopZoom:100,mobileX:50,mobileY:50,mobileZoom:100});
export const FRAMING_MODEL_REVISION = 3;
export function normalizeFraming(value={}) {
  return Object.fromEntries(Object.entries(DEFAULT_FRAMING).map(([key,fallback]) => {
    const number = typeof value[key] === 'number' || (typeof value[key] === 'string' && value[key].trim()) ? Number(value[key]) : NaN;
    return [key,Number.isFinite(number)?Math.max(key.endsWith('Zoom')?50:key.endsWith('X')?-100:0,Math.min(key.endsWith('Zoom')?300:100,Math.round(number))):fallback];
  }));
}
export function framingCss(value={}) {
  const v=normalizeFraming(value);
  return {desktopX:v.desktopX-50,desktopY:v.desktopY-50,mobileX:v.mobileX-50,mobileY:v.mobileY-50,desktopZoom:v.desktopZoom,mobileZoom:v.mobileZoom};
}
export function framingApprovalMatches(approval, state, imageIdentity) {
  if (!imageIdentity || !approval || approval.modelRevision !== FRAMING_MODEL_REVISION || approval.invalidated === true || !approval.framing) return false;
  const ids=typeof imageIdentity === 'string' ? {desktop:imageIdentity,mobile:imageIdentity} : imageIdentity;
  const savedIds=approval.imageIdentities || {desktop:approval.imageIdentity,mobile:approval.imageIdentity};
  if (!ids?.desktop || !ids?.mobile || ids.desktop !== savedIds.desktop || ids.mobile !== savedIds.mobile) return false;
  const current=normalizeFraming(state);
  const saved=normalizeFraming(approval.framing);
  return Object.keys(DEFAULT_FRAMING).every(key => current[key] === saved[key]);
}
