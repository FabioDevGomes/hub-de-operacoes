(function (root) {
  let pending = false;
  function show(message, kind, options = {}) {
    if (pending) return Promise.resolve(kind === 'confirm' ? false : undefined);
    pending = true;
    const result = new Promise(resolve => {
      if (!root.document?.body) { resolve(kind === 'confirm' ? false : undefined); return; }
      const dialog = root.document.createElement('dialog');
      dialog.className = 'hub-internal-dialog' + (options.wide ? ' hub-internal-dialog--wide' : '');
      dialog.setAttribute('aria-labelledby', 'hub-internal-dialog-title');
      dialog.setAttribute('aria-describedby', 'hub-internal-dialog-message');
      const title = root.document.createElement('h2');
      title.id = 'hub-internal-dialog-title';
      title.textContent = kind === 'alert' ? 'Aviso' : 'Confirmar ação';
      const content = root.document.createElement('p');
      content.id = 'hub-internal-dialog-message';
      content.textContent = String(message ?? '');
      const actions = root.document.createElement('div');
      actions.className = 'hub-internal-dialog-actions';
      if (kind === 'confirm') {
        const cancel = root.document.createElement('button');
        cancel.type = 'button'; cancel.className = 'btn'; cancel.textContent = 'Cancelar';
        cancel.addEventListener('click', () => dialog.close('cancel')); actions.append(cancel);
        cancel.autofocus = true;
      }
      const accept = root.document.createElement('button');
      accept.type = 'button'; accept.className = 'btn primary';
      accept.textContent = kind === 'alert' ? 'Entendi' : 'Confirmar';
      accept.addEventListener('click', () => dialog.close('confirm')); actions.append(accept);
      dialog.append(title, content, actions); root.document.body.append(dialog);
      dialog.addEventListener('close', () => { const accepted = dialog.returnValue === 'confirm'; dialog.remove(); resolve(kind === 'confirm' ? accepted : undefined); }, {once:true});
      try { dialog.showModal(); } catch { dialog.remove(); resolve(kind === 'confirm' ? false : undefined); }
    });
    return result.finally(() => { pending = false; });
  }
  root.HubDialogs = Object.freeze({confirm:(message,options)=>show(message,'confirm',options),alert:message=>show(message,'alert')});
})(globalThis);
