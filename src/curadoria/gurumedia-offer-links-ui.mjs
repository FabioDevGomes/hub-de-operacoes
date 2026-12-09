import {guruMediaOfferUrl} from './gurumedia-offer-link.mjs';
import * as Storage from './top-performance/top-performance-storage.mjs';

const view = new URL(import.meta.url).searchParams.get('view');
const sheet = document.querySelector(view === 'top' ? '#offerSheet' : '#productSheet');

function offerIds() {
  if (view === 'top') {
    const title = document.querySelector('#sheetTitle')?.textContent || '';
    return [title.match(/#(\d+)\s*$/)?.[1]].filter(Boolean);
  }
  if (view === 'manager') {
    return [...document.querySelectorAll('#variantRows tr td:first-child')]
      .map(cell => cell.textContent.trim())
      .filter(id => /^\d+$/.test(id));
  }
  return [];
}

function linkTopTableOfferIds() {
  if (view !== 'top') return;
  const rows = document.querySelector('#rows');
  if (!rows) return;
  for (const row of rows.querySelectorAll('tr[data-offer]')) {
    const cell = row.querySelector('td[data-col="id"]'), id = String(row.dataset.offer || '').trim(), url = guruMediaOfferUrl(id);
    if (!cell || !url || cell.querySelector('[data-gurumedia-offer-link]')) continue;
    const link = document.createElement('a');
    link.className = 'offer-id-link';
    link.dataset.gurumediaOfferLink = '';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `Abrir oferta ${id} na GuruMedia`);
    link.textContent = id;
    link.addEventListener('click', event => event.stopPropagation());
    cell.replaceChildren(link);
  }
}

function ensureTopOfferActionTarget() {
  const card = sheet?.querySelector('.trends-country-card');
  const heading = card?.querySelector('h2');
  if (!card || !heading) return null;

  let headingRow = card.querySelector('.trends-country-heading');
  if (!headingRow) {
    headingRow = document.createElement('div');
    headingRow.className = 'trends-country-heading';
    card.insertBefore(headingRow, heading);
    headingRow.append(heading);
  }

  let target = headingRow.querySelector('#topGuruMediaOfferAction');
  if (!target) {
    target = document.createElement('div');
    target.id = 'topGuruMediaOfferAction';
    target.className = 'trends-country-offer-action';
    headingRow.append(target);
  }

  if (!document.querySelector('style[data-gurumedia-offer-action]')) {
    const style = document.createElement('style');
    style.dataset.gurumediaOfferAction = '';
    style.textContent = '#offerSheet .trends-country-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}#offerSheet .trends-country-heading h2{margin:0}#offerSheet .trends-country-offer-action{display:flex;justify-content:flex-end;min-width:0}#offerSheet .trends-country-offer-action .trends-gurumedia-links{justify-content:flex-end}#offerSheet .trends-country-offer-action .trends-gurumedia-link.trends-gurumedia-link-text{display:inline;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;color:#9fc9ff;font-family:inherit;font-size:inherit;font-weight:400;line-height:inherit;text-decoration:underline}#offerSheet .trends-country-offer-action .trends-gurumedia-link.trends-gurumedia-link-text:hover{color:#c4e0ff}#offerSheet .trends-country-offer-action .trends-gurumedia-link.trends-gurumedia-link-text:focus-visible{outline:2px solid rgba(101,169,255,.55);outline-offset:3px}@media(max-width:560px){#offerSheet .trends-country-heading{align-items:flex-start;flex-wrap:wrap}#offerSheet .trends-country-offer-action{margin-left:auto}}';
    document.head.append(style);
  }

  return target;
}

function renderOfferLinks() {
  const actions = document.querySelector(view === 'top' ? '#topProductAgeActions' : '#managerProductAgeActions');
  const ageRow = actions?.closest('.trends-product-age');
  if (!ageRow) return;

  if (view === 'top') {
    const original = offerIds()[0];
    const target = ensureTopOfferActionTarget();
    if (!target || !original) return;
    if (target.dataset.offerId !== original) {
      target.dataset.offerId = original;
      target.dataset.loaded = '';
      target.replaceChildren();
      Storage.getByKey(Storage.STORES.offers, original).then(record => {
        if (target.dataset.offerId !== original) return;
        target.dataset.overrideId = /^\d+$/.test(String(record?.offerLinkOverrideId||'')) ? String(record.offerLinkOverrideId) : '';
        target.dataset.loaded = 'true';
        renderOfferLinks();
      }).catch(() => { if(target.dataset.offerId === original){target.dataset.loaded='true';renderOfferLinks()} });
      return;
    }
    if (!target.dataset.loaded) return;
    if (target.querySelector('[data-offer-link-editor][open]')) return;
    const selected = target.dataset.overrideId || original;
    if (target.dataset.renderedId === selected && target.querySelector('[data-edit-offer-link]')) return;
    target.dataset.renderedId = selected;
    target.innerHTML = '<div class="trends-gurumedia-links"><a class="trends-gurumedia-link trends-gurumedia-link-text" target="_blank" rel="noopener noreferrer"></a><button class="btn" type="button" data-edit-offer-link>Editar</button></div><dialog data-offer-link-editor><form method="dialog"><h2>Editar ID da oferta</h2><label>ID para abrir na GuruMedia <input class="control" inputmode="numeric" pattern="[0-9]*" maxlength="20" data-offer-link-input></label><p class="sub">Deixe vazio para usar o ID original.</p><p class="sub" data-offer-link-error role="status"></p><button class="btn" value="cancel">Cancelar</button> <button class="btn primary" value="save">Salvar</button></form></dialog>';
    const link=target.querySelector('a');link.href=guruMediaOfferUrl(selected);link.textContent='Abrir oferta #'+selected;link.setAttribute('aria-label','Abrir oferta '+selected+' na GuruMedia');
    const dialog=target.querySelector('dialog'),input=target.querySelector('[data-offer-link-input]'),error=target.querySelector('[data-offer-link-error]');
    target.querySelector('[data-edit-offer-link]').onclick=()=>{input.value=target.dataset.overrideId||'';error.textContent='';dialog.showModal();input.focus()};
    dialog.querySelector('form').addEventListener('submit',async event=>{if(event.submitter?.value!=='save')return;event.preventDefault();const value=input.value.trim();if(value&&!/^\d+$/.test(value)){error.textContent='Informe apenas números.';return}try{await Storage.saveOfferObservation(original,value,'offerLinkOverrideId');if(target.dataset.offerId!==original)return;target.dataset.overrideId=value;target.dataset.renderedId='';dialog.close();renderOfferLinks()}catch{error.textContent='Não foi possível salvar o ID.'}});
    return;
  }

  let group = ageRow.nextElementSibling;
  if (!group?.classList.contains('trends-gurumedia-offers')) {
    group = document.createElement('div');
    group.className = 'trends-gurumedia-offers';
    ageRow.after(group);
  }

  const ids = [...new Set(offerIds())].filter(id => guruMediaOfferUrl(id));
  const linkClasses = view === 'top' ? 'trends-gurumedia-link trends-gurumedia-link-text' : 'btn trends-gurumedia-link';
  const links = ids.map(id => `<a class="${linkClasses}" href="${guruMediaOfferUrl(id)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir oferta ${id} na GuruMedia">Abrir oferta #${id}</a>`).join('');
  const target = view === 'top' ? ensureTopOfferActionTarget() : null;
  const linksHtml = `<div class="trends-gurumedia-links">${links}</div>`;
  const groupHtml = ids.length
    ? `<span>Oferta(s) específica(s) na GuruMedia</span>${target ? '' : linksHtml}`
    : '';
  const targetHtml = ids.length && target ? linksHtml : '';

  if (group.innerHTML !== groupHtml) group.innerHTML = groupHtml;
  if (target && target.innerHTML !== targetHtml) target.innerHTML = targetHtml;
}

if (sheet && (view === 'top' || view === 'manager')) {
  renderOfferLinks();
  new MutationObserver(renderOfferLinks).observe(sheet, {childList:true,characterData:true,subtree:true});
}

const topOfferRows = view === 'top' ? document.querySelector('#rows') : null;
if (topOfferRows) {
  linkTopTableOfferIds();
  new MutationObserver(linkTopTableOfferIds).observe(topOfferRows, {childList:true});
}
