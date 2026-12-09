export const CARD_IMAGE_INPUT_MAX = 5 * 1024 * 1024;
export const CARD_IMAGE_TARGET = 200000;
export const CARD_IMAGE_LIMIT = 500000;
export const CARD_IMAGE_EDGE = 800;
export const CARD_IMAGE_PIXELS = 24000000;

export function inspectImageHeader(buffer, type) {
  const b=new Uint8Array(buffer), v=new DataView(buffer); let width=0,height=0;
  if(type==='image/png' && b.length>=24 && [137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x) && String.fromCharCode(...b.slice(12,16))==='IHDR'){width=v.getUint32(16);height=v.getUint32(20);}
  else if(type==='image/jpeg' && b[0]===255 && b[1]===216){let i=2;while(i+9<b.length){if(b[i++]!==255)break;let marker=b[i++];while(marker===255)marker=b[i++];if(marker===216||marker===1||(marker>=208&&marker<=215))continue;if(marker===217||marker===218)break;if(i+2>b.length)break;const n=v.getUint16(i);if(n<2||i+n>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){height=v.getUint16(i+3);width=v.getUint16(i+5);break;}i+=n;}}
  else if(type==='image/webp' && b.length>=30 && String.fromCharCode(...b.slice(0,4))==='RIFF' && String.fromCharCode(...b.slice(8,12))==='WEBP'){
    const chunk=String.fromCharCode(...b.slice(12,16));
    if(chunk==='VP8X'){width=1+b[24]+(b[25]<<8)+(b[26]<<16);height=1+b[27]+(b[28]<<8)+(b[29]<<16);}
    else if(chunk==='VP8L'&&b[20]===47){const n=v.getUint32(21,true);width=(n&16383)+1;height=((n>>>14)&16383)+1;}
    else if(chunk==='VP8 '&&b[23]===157&&b[24]===1&&b[25]===42){width=v.getUint16(26,true)&16383;height=v.getUint16(28,true)&16383;}
  }
  if(!width||!height||width*height>CARD_IMAGE_PIXELS)throw Error('Imagem inválida ou com dimensões muito grandes.');
  return {width,height};
}

// Decoding and encoding are injectable so failure and boundary cases can be tested without a browser.
export async function optimizeCardImage(file, {decode, encode}) {
  if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || !Number.isFinite(file.size) || file.size <= 0 || file.size > CARD_IMAGE_INPUT_MAX) throw Error('Selecione PNG, JPEG ou WebP de até 5 MiB.');
  const image = await decode(file);
  try {
    const width = image.width, height = image.height;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || width * height > CARD_IMAGE_PIXELS) throw Error('Dimensões da imagem inválidas ou muito grandes.');
    const scale = Math.min(1, CARD_IMAGE_EDGE / width, CARD_IMAGE_EDGE / height);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    let result;
    for (const quality of [0.85, 0.75, 0.65]) {
      result = await encode(image, targetWidth, targetHeight, quality);
      if (!result || result.type !== 'image/webp' || !Number.isFinite(result.size) || result.size <= 0) throw Error('Não foi possível gerar uma imagem WebP válida.');
      if (result.size <= CARD_IMAGE_TARGET) break;
    }
    if (result.size > CARD_IMAGE_LIMIT) throw Error('A imagem otimizada supera 500 KB; ajuste a imagem antes de salvar.');
    return {blob:result, width:targetWidth, height:targetHeight, bytes:result.size, aboveTarget:result.size > CARD_IMAGE_TARGET};
  } finally { image.close?.(); }
}

export async function optimizeCardImageInBrowser(file) {
  if(!file || file.size>CARD_IMAGE_INPUT_MAX) throw Error('Selecione PNG, JPEG ou WebP de até 5 MiB.');
  inspectImageHeader(await file.arrayBuffer(),file.type);
  return optimizeCardImage(file, {
    decode: value => createImageBitmap(value),
    encode: (image, width, height, quality) => new Promise((resolve,reject) => {
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');if(!ctx){reject(Error('Não foi possível preparar a imagem.'));return;}
      ctx.drawImage(image,0,0,width,height);canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Falha ao otimizar a imagem.')),'image/webp',quality);
    })
  });
}
