import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync,mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startCentralReadOnly} from '../scripts/central-isolada/server.mjs';
import {startCentralFixture} from '../scripts/central-isolada/server-ficticio.mjs';
import {startCentralWrite} from '../scripts/central-isolada/server-escrita.mjs';

const hubPort=18821,centralPort=18822,origin=`http://127.0.0.1:${hubPort}`;
function call(path,{method='GET',headers={},body='',port=hubPort}={}){return new Promise((resolve,reject)=>{
 const req=http.request({hostname:'127.0.0.1',port,path,method,headers,agent:false},res=>{let text='';res.on('data',v=>text+=v);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}))});req.on('error',reject);req.end(body);
})}
async function ready(child,port=hubPort){for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error('Servidor de teste encerrou');try{if((await call('/api/presell/health',{port})).status===200)return}catch{}await new Promise(r=>setTimeout(r,100))}throw Error('Servidor de teste não iniciou')}




