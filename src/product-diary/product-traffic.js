(function(global){
  const prefix='hub:product-traffic:v1:', records=new Map();
  async function request(path,input){
    const response=await fetch('/central'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
    if(!response.ok){const error=new Error('Não foi possível acessar a base central.');error.code=response.status===409?'CONFLICT':'CENTRAL_ERROR';throw error}
    return response.json();
  }
  function announce(){global.dispatchEvent(new CustomEvent('hub:product-traffic-updated'))}
  async function load(){
    let offset=0,revision;const found=new Map();
    do{
      const data=await request('/transaction/read',{...(revision===undefined?{}:{expectedRevision:revision}),operations:[{type:'local_list',input:{prefix,offset,limit:100}}]});
      const row=data?.results?.[0];if(!Number.isSafeInteger(data?.revision)||row?.revision!==data.revision||!Array.isArray(row.records)||(revision!==undefined&&revision!==data.revision))throw Error('Leitura central incompleta.');
      revision=data.revision;
      for(const entry of row.records){let value;try{value=JSON.parse(entry.value)}catch{continue}if(!value?.productKey||!['found','none','low','good'].includes(value.status)||!Number.isFinite(Date.parse(value.at)))continue;const old=found.get(value.productKey);if(!old||(Number(value.revision)||0)>(Number(old.revision)||0)||((Number(value.revision)||0)===(Number(old.revision)||0)&&value.at>old.at))found.set(value.productKey,value)}
      offset=row.nextOffset;if(offset!==null&&(!Number.isInteger(offset)||offset<1))throw Error('Paginação central inválida.');
    }while(offset!==null);
    records.clear();for(const [key,value] of found)records.set(key,value);announce();return records;
  }
  async function save(productKey,status){
    if(!productKey||!['found','none','low','good'].includes(status))throw Error('Produto ou avaliação inválida.');
    const at=new Date().toISOString(),value={productKey,status,at},nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),key=prefix+nonce;
    for(let attempt=0;attempt<3;attempt++){try{
      const current=await request('/transaction/read',{operations:[{type:'local_get',input:{key}}]});const row=current?.results?.[0];
      if(!Number.isSafeInteger(current?.revision)||row?.revision!==current.revision||row.state!=='absent')throw Error('Chave central indisponível.');
      value.revision=current.revision;
      const saved=await request('/transaction',{expectedRevision:current.revision,operations:[{type:'local_put',input:{key,value:JSON.stringify(value),expectedState:'absent'}}]});
      if(!Number.isSafeInteger(saved?.revision)||saved.results?.length!==1)throw Error('Gravação central não confirmada.');
      records.set(productKey,value);announce();return value;
    }catch(error){if(error.code!=='CONFLICT'||attempt===2)throw error}}
  }
  global.HubProductTraffic={load,save,get:key=>records.get(key)||null};
  void load().catch(()=>{});
})(window);
