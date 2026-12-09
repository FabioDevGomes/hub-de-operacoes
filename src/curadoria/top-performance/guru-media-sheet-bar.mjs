export function mountGuruMediaSheetBar(sheet) {
  const tabs=sheet?.querySelector('.tabs'),header=sheet?.querySelector('.sheet-top'),back=sheet?.querySelector('#closeSheet');
  if(!tabs||!header||!back)throw new Error('A barra da curadoria não pôde ser montada.');
  const bar=document.createElement('nav'),actions=document.createElement('div'),save=document.createElement('button');
  bar.className='sheet-tab-bar';bar.setAttribute('aria-label','Abas e ações da análise');
  actions.className='sheet-bar-actions';save.type='button';save.id='saveSheetButton';save.className='btn primary';save.textContent='Salvar';
  back.textContent='← Voltar à lista';actions.append(save,back);bar.append(tabs,actions);header.before(bar);
  return bar;
}
