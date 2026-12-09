import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {guruMediaOfferUrl} from '../src/curadoria/gurumedia-offer-link.mjs';

assert.equal(guruMediaOfferUrl('30468'), 'https://stats.gurumedia.com/offers/30468');
assert.equal(guruMediaOfferUrl(30468), 'https://stats.gurumedia.com/offers/30468');
assert.equal(guruMediaOfferUrl(''), null);
assert.equal(guruMediaOfferUrl('../offers/other'), null);
assert.equal(guruMediaOfferUrl('30468?redirect=example.com'), null);

const [top,manager] = await Promise.all([
  readFile(new URL('../src/curadoria/top-performance/index.html',import.meta.url),'utf8'),
  readFile(new URL('../src/curadoria/gerentes/index.html',import.meta.url),'utf8')
]);
const ui = await readFile(new URL('../src/curadoria/gurumedia-offer-links-ui.mjs',import.meta.url),'utf8');
const sharedCss = await readFile(new URL('../src/curadoria/trends-sheet.css',import.meta.url),'utf8');
assert.ok(top.includes('gurumedia-offer-links-ui.mjs?view=top&v=20261203-alignment'),'link de oferta GuruMedia não está conectado com cache atualizado ao E-commerce GM');
assert.ok(manager.includes('gurumedia-offer-links-ui.mjs?view=manager'),'botão de oferta GuruMedia não está conectado à Lista de Gerente');
assert.ok(top.includes('id="topProductAgeActions"')&&manager.includes('id="managerProductAgeActions"'),'ponto de inserção abaixo de Produto novo/Produto antigo não está presente');
assert.ok(ui.includes('function ensureTopOfferActionTarget()')&&ui.includes("sheet?.querySelector('.trends-country-card')")&&ui.includes("headingRow.append(target)"),'o link não é movido para o canto direito do cabeçalho de países da ficha GuruMedia');
assert.ok(ui.indexOf("if (view === 'top') {") < ui.indexOf('let group = ageRow.nextElementSibling') && ui.includes('if (target && target.innerHTML !== html) target.innerHTML = html;\n    return;'),'a ficha principal deve manter o link no cabeçalho sem criar o grupo de ofertas');
assert.ok(ui.includes('style[data-gurumedia-offer-action]')&&ui.includes('#offerSheet .trends-country-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}'),'o alinhamento do novo destino é limitado à ficha GuruMedia e mantém a ação à direita');
assert.ok(ui.includes("document.querySelector('#sheetTitle')")&&ui.includes("document.querySelectorAll('#variantRows tr td:first-child')"),'IDs das ofertas não são lidos do contexto correto em cada tela');
assert.ok(ui.includes('target="_blank" rel="noopener noreferrer"')&&ui.includes('guruMediaOfferUrl(id)'),'atalho não abre a oferta correta em nova aba com proteção de navegação');
assert.ok(ui.includes("const linkClasses = view === 'top' ? 'trends-gurumedia-link trends-gurumedia-link-text' : 'btn trends-gurumedia-link'")&&ui.includes('class="${linkClasses}"'),'a ficha da Plataforma Guru Media usa um link e a Lista de Gerente preserva o acabamento de botão');
assert.ok(ui.includes('.trends-gurumedia-link.trends-gurumedia-link-text{display:inline;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;color:#9fc9ff;')&&ui.includes('text-decoration:underline')&&ui.includes('.trends-gurumedia-link.trends-gurumedia-link-text:focus-visible{outline:2px solid'),'atalho na ficha deve parecer um link sem perder indicação de foco por teclado');
assert.ok(ui.includes("const rows = document.querySelector('#rows')")&&ui.includes("row.querySelector('td[data-col=\"id\"]')")&&ui.includes('link.href = url')&&ui.includes('link.textContent = id')&&ui.includes("link.addEventListener('click', event => event.stopPropagation())")&&ui.includes('new MutationObserver(linkTopTableOfferIds).observe(topOfferRows, {childList:true})'),'E-commerce GM deve converter IDs da tabela em links após atualizações da lista sem acionar abertura da ficha');
assert.ok(ui.includes("link.setAttribute('aria-label', `Abrir oferta ${id} na GuruMedia`)")&&ui.includes("link.target = '_blank'")&&ui.includes("link.rel = 'noopener noreferrer'"),'link do ID GuruMedia deve ser acessível e abrir em nova aba isolada');
assert.ok(sharedCss.includes('.offer-id-link{color:#9fc9ff;text-decoration:none;font-variant-numeric:tabular-nums}')&&sharedCss.includes('.offer-id-link:hover,.offer-id-link:focus-visible{text-decoration:underline}'),'links de ID devem ter destaque e estado de interação visível');

console.log('GuruMedia offer URL and UI wiring ok');
