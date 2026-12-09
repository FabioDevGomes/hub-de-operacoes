import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FRAMING_MODEL_REVISION, framingApprovalMatches, framingCss, normalizeFraming } from '../src/copy-ficha/presell-framing-state.mjs';

test('enquadramento normaliza limites sem converter ausência em zero', () => {
  assert.deepEqual(normalizeFraming({ desktopX:null, mobileY:'', desktopZoom:250, mobileZoom:40 }), {desktopX:50,desktopY:50,desktopZoom:250,mobileX:50,mobileY:50,mobileZoom:50});
  assert.equal(framingCss({desktopZoom:75,mobileZoom:50}).desktopZoom,75);
  assert.equal(framingCss({desktopZoom:75,mobileZoom:50}).mobileZoom,50);
  assert.equal(framingCss({mobileX:0}).mobileX,-50);
  assert.equal(framingCss({desktopY:100}).desktopY,50);
  assert.equal(normalizeFraming({desktopZoom:300,mobileZoom:301}).desktopZoom,300);
  assert.equal(normalizeFraming({desktopZoom:300,mobileZoom:301}).mobileZoom,300);
  assert.equal(normalizeFraming({desktopX:-100,mobileX:-101}).desktopX,-100);
  assert.equal(normalizeFraming({desktopX:-100,mobileX:-101}).mobileX,-100);
  assert.equal(normalizeFraming({desktopY:-100}).desktopY,0);
  assert.equal(framingCss({desktopX:-100}).desktopX,-150);
});
test('aprovação depende da imagem e de todos os controles', () => {
  const framing=normalizeFraming({desktopX:53});
  const saved={framing,imageIdentity:'image-a',modelRevision:FRAMING_MODEL_REVISION};
  assert.equal(framingApprovalMatches(saved,framing,'image-a'),true);
  assert.equal(framingApprovalMatches(saved,{...framing,mobileZoom:101},'image-a'),false);
  assert.equal(framingApprovalMatches(saved,framing,'image-b'),false);
  assert.equal(framingApprovalMatches(saved,framing,''),false);
  assert.equal(framingApprovalMatches({...saved,invalidated:true},framing,'image-a'),false);
  assert.equal(framingApprovalMatches({...saved,modelRevision:1},framing,'image-a'),false);
});

test('aprovação distingue imagens por dispositivo e aceita histórico de imagem única', () => {
 const framing=normalizeFraming({});const saved={framing,imageIdentity:'same',modelRevision:FRAMING_MODEL_REVISION};
 assert.equal(framingApprovalMatches(saved,framing,{desktop:'same',mobile:'same'}),true);
 assert.equal(framingApprovalMatches(saved,framing,{desktop:'same',mobile:'new'}),false);
 const pair={...saved,imageIdentities:{desktop:'same',mobile:'new'}};
 assert.equal(framingApprovalMatches(pair,framing,{desktop:'same',mobile:'new'}),true);
 assert.equal(framingApprovalMatches(pair,framing,{desktop:'new',mobile:'new'}),false);
});
