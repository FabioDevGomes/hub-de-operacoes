import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
async function htmlPages(directory='src') {
  const found=[];
  for(const entry of await readdir(new URL('../'+directory+'/',import.meta.url),{withFileTypes:true})) {
    const path=directory+'/'+entry.name;
    if(entry.isDirectory())found.push(...await htmlPages(path));
    else if(entry.name.endsWith('.html') && (await read(path)).includes('</head>'))found.push(path);
  }
  return found;
}


