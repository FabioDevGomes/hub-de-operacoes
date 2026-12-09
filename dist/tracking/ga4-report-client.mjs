import {buildGa4PresellReports,parseGa4PresellReports} from './ga4-report-domain.mjs';
import {readTrackingHubToken} from './tracking-token-storage.mjs?v=3';

export async function fetchGa4ViaTracking({hostname,startDate,endDate,storage,fetchImpl=globalThis.fetch,signal}={}){
 buildGa4PresellReports({hostname,startDate,endDate});
 const {token}=readTrackingHubToken({storage});if(!token)throw Error('Configure o token do Hub em Configurações globais do Tracking.');
 let response;try{response=await fetchImpl('https://track.travenzo.shop/ga4-report.php',{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({hostname,start_date:startDate,end_date:endDate}),signal})}catch(error){if(error?.name==='AbortError')throw error;throw Error('Não foi possível conectar ao servidor de relatórios GA4.')}
 let data;try{data=await response.json()}catch{throw Error('O servidor retornou uma resposta ilegível.')}
 if(!response.ok||data?.ok!==true){const messages={api_unavailable:'O serviço GA4 ainda não está instalado no servidor.',invalid_configuration:'Configure o ID da propriedade GA4 no servidor.',ga4_access_denied:'O Google recusou o acesso de leitura à propriedade GA4.',ga4_quota:'O limite de consultas do GA4 foi atingido.',domain_not_registered:'Esta pré-sell não está cadastrada no Tracker.',not_authorized:'O token do Hub não foi aceito pelo servidor.'};throw Error(messages[data?.error]||'Não foi possível consultar o relatório GA4.')}
 return parseGa4PresellReports(data);
}

// The caller supplies a short-lived token; credentials are never persisted here.
export async function fetchGa4PresellReport({propertyId,hostname,startDate,endDate,getAccessToken,fetchImpl=globalThis.fetch,signal}={}){
 const id=String(propertyId||'').trim();
 if(!/^[1-9]\d{0,19}$/.test(id))throw Error('ID da propriedade GA4 inválido.');
 const payload=buildGa4PresellReports({hostname,startDate,endDate});
 if(typeof getAccessToken!=='function'||typeof fetchImpl!=='function')throw Error('A conexão de leitura do Analytics não está configurada.');
 const token=await getAccessToken();
 if(typeof token!=='string'||!token.trim()||/[\r\n]/.test(token))throw Error('Autorização do Analytics indisponível.');
 let response;
 try{response=await fetchImpl(`https://analyticsdata.googleapis.com/v1beta/properties/${id}:batchRunReports`,{method:'POST',headers:{Authorization:`Bearer ${token.trim()}`,'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit',cache:'no-store',redirect:'error',signal})}catch(error){if(error?.name==='AbortError')throw error;throw Error('Não foi possível conectar ao Google Analytics.');}
 if(!response?.ok){const status=Number(response?.status);if(status===401||status===403)throw Error('O Google Analytics recusou a autorização de leitura da propriedade.');if(status===429)throw Error('O limite de consultas do Analytics foi atingido. Tente novamente mais tarde.');throw Error(`Não foi possível consultar o Analytics (HTTP ${status||'desconhecido'}).`)}
 let data;try{data=await response.json()}catch{throw Error('O Google Analytics retornou um relatório ilegível.')}
 return parseGa4PresellReports(data);
}
