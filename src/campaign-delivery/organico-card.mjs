export function mountOrganicCardPreview(root, delivery, type) {
  const section=root.querySelector('#organicCardPreview'), input=root.querySelector('#organicCardDescription'), title=root.querySelector('#organicCardProduct'), output=root.querySelector('#organicCardText'), destination=root.querySelector('#organicCardDestination');
  if(!section || !input || !title || !output || !destination || !delivery?.productName) return false;
  title.textContent=String(delivery.productName);
  const messages={robusta:'Planejado: abrir a página robusta na vitrine.',modal:'Planejado: abrir a página modal orgânica própria.'};
  destination.textContent=messages[type] || 'Destino do cartão ainda precisa ser definido.';
  const update=()=>{output.textContent=input.value.trim() || 'Sua descrição aparecerá aqui.'};
  input.addEventListener('input',update); update(); section.hidden=false; return true;
}
