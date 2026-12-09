(function (root) {
  function confirmReplacement(dialog) {
    if (!dialog || dialog.open || typeof dialog.showModal !== 'function') return Promise.resolve(false);
    dialog.returnValue = '';
    return new Promise(resolve => {
      const onClose = () => resolve(dialog.returnValue === 'confirm');
      dialog.addEventListener('close', onClose, {once:true});
      try { dialog.showModal(); }
      catch { dialog.removeEventListener('close', onClose); resolve(false); }
    });
  }
  root.HubBaseImportConfirmation = Object.freeze({confirmReplacement});
})(globalThis);
