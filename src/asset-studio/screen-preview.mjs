const devices = {
  monitor: { slot: 'desktop', width: 1920, height: 1080, label: 'Monitor · 1920 × 1080' },
  notebook: { slot: 'desktop', width: 1366, height: 768, label: 'Notebook · 1366 × 768' },
  mobile: { slot: 'mobile', width: 393, height: 852, label: 'Celular · 393 × 852' },
  mobileSmall: { slot: 'mobile', width: 375, height: 667, label: 'Celular menor · 375 × 667' }
};

export function createScreenPreview(root, process) {
  const files = { desktop: null, mobile: null };
  const urls = { desktop: null, mobile: null };
  const revisions = { desktop: 0, mobile: 0 };
  const selector = root.querySelector('[data-screen-size]');
  const frame = root.querySelector('[data-screen-frame]');
  const message = root.querySelector('[data-screen-status]');
  const images = Object.fromEntries(['desktop', 'mobile'].map(slot => [slot, root.querySelector(`[data-processed="${slot}"]`)]));
  const statuses = Object.fromEntries(['desktop', 'mobile'].map(slot => [slot, root.querySelector(`[data-processed-status="${slot}"]`)]));
  const clear = slot => {
    revisions[slot]++;
    files[slot] = null;
    if (urls[slot]) URL.revokeObjectURL(urls[slot]);
    urls[slot] = null;
    images[slot].removeAttribute('src');
    images[slot].hidden = true;
    statuses[slot].textContent = 'Aguardando imagem.';
    render();
  };
  function render() {
    const device = devices[selector.value] || devices.monitor;
    frame.style.aspectRatio = `${device.width} / ${device.height}`;
    frame.style.maxWidth = device.slot === 'mobile' ? '140px' : '480px';
    frame.style.backgroundImage = urls[device.slot] ? `url("${urls[device.slot]}")` : '';
    message.textContent = urls[device.slot] ? `${device.label} · imagem ${device.slot === 'mobile' ? 'mobile' : 'desktop'}` : `Adicione a imagem ${device.slot === 'mobile' ? 'mobile' : 'desktop'} para visualizar.`;
  }
  selector.addEventListener('change', render);
  async function set(slot, file) {
    if (!images[slot] || files[slot] === file) return;
    clear(slot);
    if (!file) return;
    files[slot] = file;
    const revision = revisions[slot];
    statuses[slot].textContent = 'Gerando prévia…';
    try {
      const result = await process(slot, file);
      if (revisions[slot] !== revision || files[slot] !== file) return;
      urls[slot] = URL.createObjectURL(result.blob);
      images[slot].src = urls[slot];
      images[slot].hidden = false;
      statuses[slot].textContent = `${result.width} × ${result.height} · imagem processada`;
      render();
    } catch (error) {
      if (revisions[slot] === revision) statuses[slot].textContent = `Não foi possível gerar a prévia: ${error.message}`;
    }
  }
  render();
  return { set, clear };
}
