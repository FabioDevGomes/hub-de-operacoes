import assert from 'node:assert/strict';
import { renderProductAgeButtons, renderResultButtons } from '../src/curadoria/trends-ui.mjs';

function fakeContainer(buttons) {
  return {
    innerHTML: '',
    querySelectorAll() { return buttons; },
  };
}

let selectedAge = '';
const ageButton = { dataset: { trendsProductAge: 'new' }, onclick: null };
const ageContainer = fakeContainer([ageButton]);
renderProductAgeButtons(ageContainer, 'new', value => { selectedAge = value; });
assert.match(ageContainer.innerHTML, /trends-country-action selected/);
assert.match(ageContainer.innerHTML, /aria-pressed="true"/);
ageButton.onclick();
assert.equal(selectedAge, 'new');

let selectedResult = '';
const resultButton = { dataset: { trendsResult: 'stable' }, onclick: null };
const resultContainer = fakeContainer([resultButton]);
renderResultButtons(resultContainer, 'stable', value => { selectedResult = value; });
assert.match(resultContainer.innerHTML, /trends-result-action stable selected/);
assert.match(resultContainer.innerHTML, /trends-result-action up/);
assert.match(resultContainer.innerHTML, /trends-result-action point_peak/);
assert.match(resultContainer.innerHTML, /Pico pontual/);
resultButton.onclick();
assert.equal(selectedResult, 'stable');

const lowButton = { dataset: { trendsResult: 'very_low_volume' }, onclick: null };
const lowContainer = fakeContainer([lowButton]);
renderResultButtons(lowContainer, 'very_low_volume', value => { selectedResult = value; }, { includeLowVolume: true });
assert.match(lowContainer.innerHTML, /data-trends-result="very_low_volume"[^>]*aria-pressed="true"/);
assert.match(lowContainer.innerHTML, /Baixo volume/);
assert.match(lowContainer.innerHTML, /Algum volume/);
lowButton.onclick();
assert.equal(selectedResult, 'very_low_volume');
assert.doesNotMatch(resultContainer.innerHTML, /Baixo volume/);

const affiliateButton = { dataset: { trendsResult: 'affiliate_traffic' }, onclick: null };
const affiliateContainer = fakeContainer([affiliateButton]);
renderResultButtons(affiliateContainer, 'affiliate_traffic', value => { selectedResult = value; }, { includeLowVolume: true });
assert.match(affiliateContainer.innerHTML, /data-trends-result="affiliate_traffic"[^>]*aria-pressed="true"[^>]*>Tráfego de afiliado/);
affiliateButton.onclick();
assert.equal(selectedResult, 'affiliate_traffic');
assert.doesNotMatch(resultContainer.innerHTML, /Tráfego de afiliado/);
const qualifiedButton = { dataset: { trendsResult: 'qualified_traffic' }, onclick: null };
const qualifiedContainer = fakeContainer([qualifiedButton]);
renderResultButtons(qualifiedContainer, 'qualified_traffic', value => { selectedResult = value; }, { includeLowVolume: true });
assert.match(qualifiedContainer.innerHTML, /data-trends-result="qualified_traffic"[^>]*aria-pressed="true"[^>]*>Tráfego qualificado/);
qualifiedButton.onclick();
assert.equal(selectedResult, 'qualified_traffic');
assert.doesNotMatch(resultContainer.innerHTML, /Tráfego qualificado/);

console.log('trends ui ok');
