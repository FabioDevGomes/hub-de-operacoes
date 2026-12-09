import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';

test('preparador transmite contexto e grava resultado sem sobrescrever',async()=>{
 const root=await mkdtemp(join(tmpdir(),'hub-exchange-cli-'));const id='a'.repeat(32);
 const snapshot={deliveryId:'delivery-test',affiliateUrl:'https://example.org/',platform:'gurumedia',framing:{values:{desktopX:50},imageIdentity:'b'.repeat(64)},targets:[{accountId:'1234567890',accountName:'Teste',publicUrl:'https://shop.example.com',hpanelDomain:'example.com',productKey:'teste-7890'}]};
 const path=join(root,`contexto-${id}.json`);await writeFile(path,JSON.stringify({schemaVersion:1,exchangeId:id,snapshot}));
 const calls=[];const server=createServer(async(req,res)=>{let data='';for await(const b of req)data+=b;const body=JSON.parse(data);calls.push({url:req.url,body});res.setHeader('content-type','application/json');if(req.url.endsWith('preflight'))res.end(JSON.stringify({ready:true,framingChecked:true,affiliateLinkChecked:true,fingerprint:'X'}));else res.end(JSON.stringify({ready:true,pages:[{ready:true,accountId:'1234567890',hpanelDomain:'example.com',publicUrl:'https://shop.example.com',sourceDirectory:'test',fingerprint:'A'.repeat(64)}]}));});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 try {const run=()=>new Promise(resolve=>{const c=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',join(process.cwd(),'scripts','presell-exchange-prepare.ps1'),'-ContextPath',path,'-SourceDirectory',root,'-Port',String(server.address().port)]);let output='';c.stderr.on('data',d=>output+=d);c.on('close',code=>resolve({code,output}));});
  const first=await run();assert.equal(first.code,0,first.output);const result=JSON.parse(await readFile(join(root,`resultado-${id}.json`),'utf8'));assert.equal(result.pages[0].productKey,'teste-7890');assert.equal(calls.length,2);assert.equal(calls[1].body.confirmed,true);const second=await run();assert.notEqual(second.code,0);assert.equal(calls.length,2);
 } finally {await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});}
});
