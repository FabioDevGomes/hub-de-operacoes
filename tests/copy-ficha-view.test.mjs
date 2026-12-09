import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {canApplyDetectedValue,collectAutoFilledFieldIds,restoreAutoFilledFieldIds} from '../src/copy-ficha/copy-ficha-view.mjs';
import {readClipboardText} from '../src/copy-ficha/copy-ficha-clipboard.mjs';

const empty={id:'copyProduct',value:'',dataset:{},classList:{add(){}}};
assert.equal(canApplyDetectedValue(empty,'Grounded Footwear'),true,'um campo vazio aceita a detecção');

const restoredAutomatic={id:'copyProduct',value:'Grounded Footwear',dataset:{autoFilled:'true'},classList:{add(){}}};
assert.equal(canApplyDetectedValue(restoredAutomatic,'Freedom'),true,'um valor previamente detectado e restaurado pode ser atualizado');

const manual={id:'copyProduct',value:'Nome digitado pelo usuário',dataset:{},classList:{add(){}}};
assert.equal(canApplyDetectedValue(manual,'Grounded Footwear'),false,'um valor manual divergente não é sobrescrito sem ação explícita');
assert.equal(canApplyDetectedValue(manual,'Nome digitado pelo usuário'),false,'um valor manual idêntico não perde sua origem');
assert.equal(canApplyDetectedValue(manual,'Grounded Footwear',{force:true}),true,'uma ação explícita pode substituir o valor manual');

const savedFields=[
  {id:'copyProduct',dataset:{autoFilled:'true'}},
  {id:'copyCountry',dataset:{}},
  {id:'copyLanguage',dataset:{autoFilled:'true'}},
  {dataset:{autoFilled:'true'}}
];
assert.deepEqual(collectAutoFilledFieldIds(savedFields),['copyProduct','copyLanguage'],'o rascunho persiste apenas campos automáticos identificáveis');

const restoredFields=[
  {id:'copyProduct',dataset:{},classList:{values:[],add(value){this.values.push(value)}}},
  {id:'copyCountry',dataset:{},classList:{values:[],add(value){this.values.push(value)}}}
];
restoreAutoFilledFieldIds(restoredFields,['copyProduct']);
assert.equal(restoredFields[0].dataset.autoFilled,'true','a restauração recupera a origem automática');
assert.deepEqual(restoredFields[0].classList.values,['is-autofilled'],'a restauração recupera o destaque de detecção');
assert.equal(restoredFields[1].dataset.autoFilled,undefined,'campos manuais continuam sem marcação automática');

assert.equal(await readClipboardText({readText:async()=>'Oferta copiada\nPreço promocional'}),'Oferta copiada\nPreço promocional','a leitura preserva todo o conteúdo copiado');
await assert.rejects(readClipboardText({readText:async()=>''}),error=>error.code==='clipboard-empty');
await assert.rejects(readClipboardText({}),error=>error.code==='clipboard-unavailable');
const clipboardDenied=Object.assign(new Error('denied'),{name:'NotAllowedError'});
await assert.rejects(readClipboardText({readText:async()=>{throw clipboardDenied}}),error=>error===clipboardDenied,'o bloqueio de permissão chega ao fallback da interface');

const view=(await Promise.all(['copy-ficha-view.mjs','copy-ficha-template.mjs','copy-ficha-draft.mjs','copy-ficha-workflow.mjs'].map(path=>readFile(new URL('../src/copy-ficha/'+path,import.meta.url),'utf8')))).join('\n');
const copyCss=await readFile(new URL('../src/copy-ficha/copy-ficha.css',import.meta.url),'utf8');
for(const id of ['copyAnalyze','copyGenerateQuestions','copyReadFichaClipboard','copyGenerateFicha'])assert.ok(view.includes('id="'+id+'" class="copy-ficha-btn primary btn hub-white-button"'),'a ação azul adota o padrão branco: '+id);
assert.equal((view.match(/hub-white-button/g)||[]).length,4,'as quatro ações primárias recebem o padrão');
assert.ok(view.includes('id="copyReset" class="copy-ficha-btn danger"')&&view.includes('id="copyQuestionsCopy" class="copy-ficha-btn"'),'ações neutras e Nova coleta conservam seu formato');
const clipboardActions=view.match(/<div class="copy-ficha-clipboard-row">([\s\S]*?)<\/div>/)?.[1]||'';
assert.ok(clipboardActions.indexOf('id="copyReset"')>=0&&clipboardActions.indexOf('id="copyReset"')<clipboardActions.indexOf('id="copyAnalyze"')&&clipboardActions.indexOf('id="copyAnalyze"')<clipboardActions.indexOf('id="copyClipboardStatus"'),'Nova coleta e Analisar oferta ficam na mesma faixa, nessa ordem, antes do texto informativo');
assert.ok(copyCss.includes('.copy-ficha-clipboard-row{display:grid;grid-template-columns:max-content max-content minmax(0,1fr)')&&copyCss.includes('@media(max-width:620px){.copy-ficha-clipboard-row{grid-template-columns:max-content max-content}.copy-ficha-clipboard-status{grid-column:1/-1}}'),'os botões continuam na mesma linha também em telas estreitas e o aviso pode ocupar a linha seguinte');
assert.ok(copyCss.includes('.copy-ficha-btn.hub-white-button{padding:8px 12px;font-size:inherit}')&&!copyCss.includes('#fffaf0'),'preservar a geometria sem copiar o acabamento compartilhado');
const publishedTemplate=await readFile(new URL('../dist/copy-ficha/copy-ficha-template.mjs',import.meta.url),'utf8');
assert.ok(publishedTemplate.includes('primary btn hub-white-button'),'publicar os botões padronizados');
const publishedClipboardActions=publishedTemplate.match(/copy-ficha-clipboard-row"><button id="copyReset"[\s\S]*?<\/div>/)?.[0]||'';
assert.ok(publishedClipboardActions.indexOf('id="copyReset"')<publishedClipboardActions.indexOf('id="copyAnalyze"')&&publishedClipboardActions.indexOf('id="copyAnalyze"')<publishedClipboardActions.indexOf('id="copyClipboardStatus"'),'a distribuição publica a ordem Nova coleta, Analisar oferta e aviso informativo');
const outputCss=await readFile(new URL('../src/copy-ficha/copy-ficha-output.css',import.meta.url),'utf8');
assert.ok(!view.includes('Resultados')&&!view.includes('copyFichaJson')&&!view.includes('copyDownloadFicha'),'a restauração das perguntas não reintroduz resultados de anúncios ou download JSON');
assert.ok(view.includes('copyGenerateQuestions')&&view.includes('copyOfferQuestions')&&view.includes('Perguntas e respostas da oferta')&&view.includes("by(root,'copyGenerateQuestions').onclick=()=>generateQuestions(root,toast)"),'a tela restaura o botão independente e o quadro editável de perguntas e respostas');
assert.match(view,/<h2>3\. Conteúdo obrigatório da ficha<\/h2>/,'o conteúdo obrigatório passa a ser o item 3');
assert.ok(view.includes('id="copyPresellStatus"')&&view.includes('id="copyPresellReport"')&&view.includes('id="copyWarnings"'),'o item 3 mantém o status e os relatórios de validação da Presell');
assert.ok(view.includes('skipFavicon:delivery?.assetStudioWork?.skipFavicon===true')&&view.includes('copyAssetFaviconStatus')&&view.includes('não verifica assets/03.png'),'a Ficha recebe o estado do Asset Studio sem repetir a validação de assets');
assert.ok(view.includes('async function generateFichaAndCreatePresell(')&&view.includes('createFromStructuredContent(inputValue(root,\'copyFichaSource\'),payload(root),'),'a ação única valida o conteúdo estruturado antes de criar a Presell');
assert.ok(!view.includes('function generate(root,')&&!view.includes('Gerar copy')&&!view.includes('generateAssets'),'a tela não gera mais copy de anúncios');
assert.ok(view.includes('confirmedDiscountAmount:inputValue(root,\'copyDiscountAmount\')')&&view.includes('copyDiscountAmount:draft.confirmedDiscountAmount'),'o valor associado ao percentual é salvo e restaurado no rascunho');
assert.match(view,/if\(\['copyProductPrice','copyDiscount','copyDiscountAmount','copyCurrency','copyCountry','copyLanguage','copyGuarantee','copyGuaranteeStatus','copyFreeShipping'(?:,'[^']+')*\]\.includes\(event\.target\.id\)\)saveDraft\(root\)/,'editar campos da oferta, prazo/estado da garantia ou frete persiste imediatamente o rascunho');
assert.ok(view.includes('id="copyDiscountAmount"')&&view.includes('id="copyDiscountAmountLabel"')&&view.includes('Valor do desconto (${currency})')&&view.includes('clearAutoDiscountAmount(root)'),'a interface exibe o campo de economia com moeda dinâmica e invalida valor automático ao trocar a moeda');
assert.ok(copyCss.includes('.copy-ficha-discount-pair{grid-column:span 2')&&copyCss.includes('padding:6px 7px;font-size:.78rem')&&copyCss.includes('@media(max-width:620px){.copy-ficha-discount-pair{grid-column:auto}}'),'percentual e valor ficam compactos, alinhados e responsivos');
assert.ok(!view.includes('copyAssetsTabs')&&!view.includes('copyAssetsPanel')&&!outputCss.includes('.copy-ficha-tabs'),'as abas de ativos de anúncios foram removidas da tela');
assert.match(view,/autoFilledFields:collectAutoFilledFieldIds\(/,'o salvamento inclui a origem dos campos preenchidos automaticamente');
assert.match(view,/restoreAutoFilledFieldIds\(root\.querySelectorAll\('input,select,textarea'\),draft\.autoFilledFields\)/,'a abertura do rascunho restaura a origem dos campos');
assert.match(view,/if\(Array\.isArray\(previous\.packages\)\)draft\.packages=previous\.packages/,'a remoção do quadro não apaga dados legados do rascunho salvo');
assert.ok(view.includes("applyDetected(root,'copyDiscount',result.highestPercent,{force:true})")&&view.includes('result.highestSavingsAmount'),'a análise substitui o percentual antigo pelo maior identificado e preenche o valor associado a ele');
assert.ok(view.includes('result.highestSavingsPercentMismatch')&&view.includes('o cartão anuncia'),'a análise alerta quando o valor derivado pelos preços diverge do percentual anunciado');
assert.ok(!view.includes('Pacotes para a ficha')&&!view.includes('copyPackages')&&!view.includes('copyAddPackage')&&!view.includes('copy-ficha-package'),'a interface remove os quadros e campos de pacote da ficha');
assert.ok(!view.includes('packages:[]')&&!view.includes('copyPackages'),'os pacotes não são usados na geração das perguntas nem da ficha');
assert.match(view,/Usar sugestão de produto:/,'uma detecção divergente oferece ação explícita sem substituir o valor manual');
assert.match(view,/useSuggestion\.onclick=\(\)=>useProductSuggestion\(/,'o botão aplica a sugestão escolhida');
assert.match(view,/by\(root,'copyAnalyze'\)\.onclick=\(\)=>analyzeClipboard\(root\)/,'a leitura do clipboard só começa após clique explícito em Analisar oferta');
assert.match(view,/text=await readClipboardText\(\);[\s\S]*?by\(root,'copyRawText'\)\.value=text;[\s\S]*?analyze\(root\)/,'o clique captura o texto e chama a análise existente');
assert.match(view,/by\(root,'copyAnalyzeManual'\)\.onclick=\(\)=>analyzeManualText\(root\)/,'a colagem manual continua disponível como alternativa');
assert.match(view,/copyManualPastePanel'\)\.hidden=false/,'o campo manual só aparece como fallback após falha de leitura');
assert.ok(view.includes('updatePendingHighlights(root,{fields:error?.fields})')&&view.includes('error.blockers||[error.message]'),'a ficha destaca os campos obrigatórios quando não pode ser gerada');
assert.ok(!view.includes('a ficha ainda contém confirmações ou campos sem preencher.'),'não deve voltar a exibir o bloqueio genérico sem apontar a pendência');

console.log('copy-ficha-view.test.mjs: ok');
