import {captureHeader} from './gurumedia-scopes.mjs?v=1';
const BADGE_LINES=/^(?:new|top|best|brand\s*ok)(?:\s*(?:new|top|best|brand\s*ok))*$/i;
const COUNTRY_LINE=/^([A-Z]{2}(?:\s*,\s*[A-Z]{2})*)(?:\s*\+\s*(\d+))?$/;
const PAYOUT_LINE=/^\$\s*([\d.,]+)$/;
const HUB_COUNTRY_LINE=/^([A-Z]{2})\1$/;
const HUB_MORE_LINE=/^\+(\d+)\s+more$/i;
const LANGUAGES=['French','German','Italian','Spanish','Portuguese','Swedish','Finnish','Dutch','Norwegian','Danish','English'];
export const WORLD_LOCATION='WORLD';
export function locationLabel(code){return String(code||'').toUpperCase()===WORLD_LOCATION?'Mundo':String(code||'')}

export function normalize(value=''){return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
export function decodeText(value=''){return String(value).replace(/&#x([0-9a-f]+);/gi,(_,hex)=>String.fromCodePoint(parseInt(hex,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/\\_/g,'_').trim()}
export function badgeFlags(value=''){const folded=normalize(value);return {new:folded.includes('new'),top:folded.includes('top'),best:folded.includes('best'),brandOk:/brand\s*ok/.test(folded)}}
export function declaredOfferCount(raw=''){const header=captureHeader(linesFrom(raw));if(header.declaredCount!==null)return header.declaredCount;const text=linesFrom(raw).join('\n'),match=text.match(/(?:^|\n)\s*(\d+)\s+results\s*(?:\n|$)/i)||text.match(/Showing\s+(\d+)\s+of\s+\d+\s+offers/i);return match?Number(match[1]):null}
export function parseMoney(value){const clean=String(value||'').replace(/[^\d.,-]/g,'');if(!clean)return null;const normalized=clean.includes(',')&&!clean.includes('.')?clean.replace(',','.'):clean.replace(/,/g,'');const number=Number(normalized);return Number.isFinite(number)?number:null}
function thumbnailFor(block,id){const escaped=id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),url=block.match(new RegExp(`https?:\\/\\/[^\\s)\\]]*${escaped}[^\\s)\\]]*`,'i'))?.[0];return url||null}
function structuredDetails(rawDetails=''){
  const text=decodeText(rawDetails),lower=text.toLowerCase(),language=LANGUAGES.find(item=>new RegExp(`\\b${item}\\s+page\\b`,'i').test(text))||null;
  const ctc=text.match(/\bCTC\s*((?:AU|CA|US)?\$)\s*([\d.,]+)/i),variant=text.match(/\bV\s*(\d+)\b/i);
  return {rawDetails:text,pageLanguage:language,variant:variant?`V${variant[1]}`:null,ctcValue:ctc?parseMoney(ctc[2]):null,ctcCurrency:ctc?(ctc[1].toUpperCase()==='AU$'?'AUD':'USD'):null,flags:{acceptsPaypal:/accepts paypal/i.test(text),presellPage:/presell page/i.test(text),directCheckout:/direct checkout link/i.test(text),higherCpa:/higher cpa/i.test(text),lowCtc:/\blow(?:er)? ctc\b/i.test(text)}};
}
function linesFrom(raw=''){
  return String(raw).replace(/\r/g,'').split('\n').map(line=>decodeText(line).replace(/\*\*/g,'').replace(/^#{1,6}\s+|^[-*]\s+/,'').trim()).flatMap(line=>{
    // Ctrl+A can place GEO and payout in the same line: "FR, BE, CH$60".
    const compact=line.match(/^([A-Z]{2}(?:\s*,\s*[A-Z]{2})*(?:\s*\+\s*\d+)?)\s*(\$\s*[\d.,]+)$/);
    return compact?[compact[1],compact[2]]:[line];
  });
}
function offerHubCountries(content=[]){const countries=[],seen=new Set();let additionalCountryCount=0;for(const line of content){const match=line.match(HUB_COUNTRY_LINE);if(match&&!seen.has(match[1])){seen.add(match[1]);countries.push(match[1])}const more=line.match(HUB_MORE_LINE);if(more)additionalCountryCount=Number(more[1])}return {countriesVisible:countries,additionalCountryCount}}
function parseOfferHub(lines,declaredCount){
  const anchors=[];for(let index=0;index<lines.length;index++){const match=lines[index].match(/^#(\d+)$/);if(match)anchors.push({index,offerId:match[1]})}
  const offers=[],issues=[],seen=new Set();
  for(let position=0;position<anchors.length;position++){
    const anchor=anchors[position],end=anchors[position+1]?.index??lines.length,content=lines.slice(anchor.index+1,end).filter(Boolean),productName=content[0]||'',badgeText=content.filter(line=>BADGE_LINES.test(line)).join(' '),badges=badgeFlags(badgeText),category=content.find(line=>/^[^/]+\s*\/\s*[^/]+$/.test(line))||null,{countriesVisible,additionalCountryCount}=offerHubCountries(content);
    if(seen.has(anchor.offerId)){issues.push({offerId:anchor.offerId,reason:'ID repetido na colagem'});continue}seen.add(anchor.offerId);
    if(!productName)issues.push({offerId:anchor.offerId,reason:'Produto ausente'});
    offers.push({offerId:anchor.offerId,productName,productKey:normalize(productName),thumbnailUrl:null,badges,countriesVisible,additionalCountryCount,fullCountries:null,payout:{value:null,currency:'USD',raw:''},rawDetails:'',pageLanguage:null,variant:null,ctcValue:null,ctcCurrency:null,flags:{acceptsPaypal:false,presellPage:false,directCheckout:false,higherCpa:false,lowCtc:false},category,sourceFormat:'offer-hub',availableFields:{payout:false,rawDetails:false,thumbnailUrl:false,countries:true,badges:true,badgeBrandOk:false,category:true},sourceOrder:position+1});
  }
  if(declaredCount!==null&&declaredCount!==offers.length)issues.unshift({reason:`A fonte declara ${declaredCount} ofertas, mas ${offers.length} foram interpretadas.`});
  return {offers,declaredCount,parsedCount:offers.length,issues,valid:offers.length>0&&declaredCount===offers.length,sourceFormat:'offer-hub'};
}
function parseDailyInfo(lines){
  lines=lines.filter(Boolean);
  const countIndex=lines.findIndex((line,index)=>/^offers added today$/i.test(line)&&/^\d+$/.test(lines[index-1]||''));
  const declaredCount=countIndex<0?null:Number(lines[countIndex-1]);
  const dateText=lines.find(line=>/^\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}$/i.test(line));
  const date=dateText?new Date(dateText+' 00:00:00 UTC'):null;
  const listDate=date&&!Number.isNaN(date.getTime())?date.toISOString().slice(0,10):null;
  const start=lines.findIndex((line,index)=>index>countIndex&&/^\d+ categories? · \d+ brands? · \d+ countries?$/i.test(line));
  const anchors=[];
  for(let i=Math.max(0,start+1);i<lines.length;i++)if(/^\d{4,}$/.test(lines[i])&&lines[i+1]&&lines[i-2]&&lines[i-1])anchors.push(i);
  const offers=[],issues=[],seen=new Set();
  for(let i=0;i<anchors.length;i++){
    const at=anchors[i],id=lines[at],name=lines[at+1],category=lines[at-1],next=anchors[i+1],end=next?next-(lines[next-2]===lines[next+1]?2:1):lines.length,block=lines.slice(at+2,end),countries=block.filter(x=>/^[A-Z]{2}$/.test(x)),extra=block.find(x=>/^\+\d+$/.test(x));
    if(seen.has(id)){issues.push({offerId:id,reason:'ID repetido na colagem'});continue}seen.add(id);
    offers.push({offerId:id,productName:name,productKey:normalize(name),thumbnailUrl:null,badges:badgeFlags(''),countriesVisible:[...new Set(countries)],additionalCountryCount:extra?Number(extra.slice(1)):0,fullCountries:null,payout:{value:null,currency:'USD',raw:''},...structuredDetails(block.filter(x=>!/^[A-Z]{2}$/.test(x)&&!/^\+\d+$/.test(x)&&!/^GURUMEDIA$/i.test(x)&&!/^CLICK ANY CARD/i.test(x)).join(' · ')),category,sourceFormat:'gurumedia-info',infoOrigin:true,availableFields:{payout:false,rawDetails:false,thumbnailUrl:false,countries:true,badges:false,badgeBrandOk:false,category:true},sourceOrder:i+1});
  }
  if(!listDate)issues.push({reason:'Data da lista não reconhecida.'});
  if(declaredCount===null||declaredCount!==offers.length)issues.push({reason:`A fonte declara ${declaredCount??'quantidade desconhecida'} ofertas, mas ${offers.length} foram interpretadas.`});
  if(start<0)issues.push({reason:'Cabeçalho da lista não reconhecido.'});
  return {offers,declaredCount,parsedCount:offers.length,issues,valid:!!listDate&&start>=0&&declaredCount===offers.length&&offers.length>0&&!issues.length,captureScope:'daily-info',scopeLabel:'GuruMedia.info · lista diária',sourceFormat:'gurumedia-info',listDate};
}
export function parseTopPerformers(raw=''){
  const lines=linesFrom(raw);if(lines.some(line=>/^Daily Added Offers$/i.test(line)))return parseDailyInfo(lines);const declaredCount=declaredOfferCount(raw),header=captureHeader(lines);if(lines.some(line=>/^#\d+$/.test(line))&&lines.some(line=>/^Full Details\s*→?$/.test(line)))return {...parseOfferHub(lines,declaredCount),captureScope:'offer-hub',scopeLabel:'Offer Hub'};const scope=header.scope,sourceFormat=scope?.key==='ecommerce'?'gurumedia-ecommerce':scope?.key==='top-performers'?'top-performers':'gurumedia-category',anchors=[];
  for(let index=0;index<lines.length;index++){const match=lines[index].match(/^(.+?)#(\d+)$/);if(match)anchors.push({index,anchorName:match[1].trim(),offerId:match[2]})}
  const offers=[],issues=[],seen=new Set();
  for(let position=0;position<anchors.length;position++){
    const anchor=anchors[position],end=anchors[position+1]?.index??lines.length,block=lines.slice(anchor.index,end),previous=lines.slice(0,anchor.index).filter(Boolean).reverse(),badgeLines=[];for(const line of previous){if(!BADGE_LINES.test(line))break;badgeLines.push(line)}const badgeText=badgeLines.join(' '),badges=badgeFlags(badgeText);
    if(seen.has(anchor.offerId)){issues.push({offerId:anchor.offerId,reason:'ID repetido na colagem'});continue}seen.add(anchor.offerId);
    const content=block.slice(1).filter(Boolean),productName=content[0]&&!/^https?:/i.test(content[0])?content[0]:anchor.anchorName;
    const countryIndex=content.findIndex(line=>COUNTRY_LINE.test(line)),payoutIndex=content.findIndex(line=>PAYOUT_LINE.test(line));
    const countryMatch=countryIndex>=0?content[countryIndex].match(COUNTRY_LINE):null,payoutMatch=payoutIndex>=0?content[payoutIndex].match(PAYOUT_LINE):null;
    const detailStart=Math.max(0,content.indexOf(productName)+1),detailEnd=Math.min(countryIndex<0?content.length:countryIndex,payoutIndex<0?content.length:payoutIndex),rawDetails=content.slice(detailStart,detailEnd).filter(line=>!/^https?:/i.test(line)).join(' - ').trim(),details=structuredDetails(rawDetails);
    const countriesVisible=countryMatch?countryMatch[1].split(',').map(code=>code.trim()).filter(Boolean):[],additionalCountryCount=countryMatch?.[2]?Number(countryMatch[2]):0,payoutValue=payoutMatch?parseMoney(payoutMatch[1]):null;
    if(!productName)issues.push({offerId:anchor.offerId,reason:'Produto ausente'});if(payoutValue===null)issues.push({offerId:anchor.offerId,reason:'Payout ausente'});
    offers.push({offerId:anchor.offerId,productName,productKey:normalize(productName),thumbnailUrl:thumbnailFor(block.join('\n'),anchor.offerId),badges,countriesVisible,additionalCountryCount,fullCountries:null,payout:{value:payoutValue,currency:'USD',raw:payoutMatch?.[0]||''},...details,category:scope?.category||null,sourceFormat,availableFields:{payout:true,rawDetails:true,thumbnailUrl:true,countries:true,badges:true,category:!!scope?.category},sourceOrder:position+1});
  }
  if(declaredCount!==null&&declaredCount!==offers.length)issues.unshift({reason:`A fonte declara ${declaredCount} ofertas, mas ${offers.length} foram interpretadas.`});
  if(!scope)issues.unshift({reason:'Categoria/lista da coleta não reconhecida. Copie também o título e a quantidade de ofertas.'});
  return {offers,declaredCount,parsedCount:offers.length,issues,valid:!!scope&&offers.length>0&&declaredCount===offers.length,captureScope:scope?.key||null,scopeLabel:scope?.label||null,sourceFormat};
}
export function snapshotFromOffer(offer,{collectionId,capturedAt}){return {snapshotId:`${collectionId}::${offer.offerId}`,collectionId,capturedAt,offerId:offer.offerId,sourceOrder:offer.sourceOrder,productName:offer.productName,productKey:offer.productKey,payout:structuredClone(offer.payout),countriesVisible:[...offer.countriesVisible],additionalCountryCount:offer.additionalCountryCount,badges:{...offer.badges},rawDetails:offer.rawDetails,thumbnailUrl:offer.thumbnailUrl,pageLanguage:offer.pageLanguage,variant:offer.variant,ctcValue:offer.ctcValue,ctcCurrency:offer.ctcCurrency,flags:{...offer.flags},category:offer.category||null,sourceFormat:offer.sourceFormat||'top-performers',availableFields:{...(offer.availableFields||{})}}}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b)}
export function fieldChanges(current,previous,collectionId,capturedAt){if(!previous)return[];const available=current.availableFields||{},oldBadges=available.badgeBrandOk===false?{new:!!previous.badges?.new,top:!!previous.badges?.top}:previous.badges,newBadges=available.badgeBrandOk===false?{new:!!current.badges?.new,top:!!current.badges?.top}:current.badges,fields=[['payout',previous.payout?.value,current.payout?.value,available.payout!==false],['countriesVisible',previous.countriesVisible,current.countriesVisible,available.countries!==false],['additionalCountryCount',previous.additionalCountryCount,current.additionalCountryCount,available.countries!==false],['badges',oldBadges,newBadges,available.badges!==false],['rawDetails',previous.rawDetails,current.rawDetails,available.rawDetails!==false],['thumbnailUrl',previous.thumbnailUrl,current.thumbnailUrl,available.thumbnailUrl!==false],['category',previous.category,current.category,available.category===true]];return fields.filter(([,oldValue,newValue,isAvailable])=>isAvailable&&!same(oldValue,newValue)).map(([field,oldValue,newValue])=>({offerId:current.offerId,field,oldValue,newValue,collectionId,capturedAt}))}
export function compareCollections(current=[],previous=[],knownOfferIds=[]){
  const prev=new Map(previous.map(item=>[item.offerId,item])),now=new Map(current.map(item=>[item.offerId,item])),known=new Set(knownOfferIds),entries=[],changes=[];
  for(const item of current){const before=prev.get(item.offerId),wasKnown=known.has(item.offerId);let movement='new',positionDelta=null;if(before){positionDelta=before.sourceOrder-item.sourceOrder;movement=positionDelta>0?'up':positionDelta<0?'down':'same'}else if(wasKnown)movement='returned';const itemChanges=fieldChanges(item,before,item.collectionId,item.capturedAt);changes.push(...itemChanges);entries.push({offerId:item.offerId,movement,previousOrder:before?.sourceOrder??null,currentOrder:item.sourceOrder,positionDelta,changes:itemChanges})}
  for(const item of previous)if(!now.has(item.offerId))entries.push({offerId:item.offerId,movement:'exited',previousOrder:item.sourceOrder,currentOrder:null,positionDelta:null,changes:[]});
  const count=movement=>entries.filter(item=>item.movement===movement).length,changed=field=>changes.filter(item=>item.field===field).length;
  return {entries,changes,summary:{new:count('new'),remained:count('up')+count('down')+count('same'),up:count('up'),down:count('down'),same:count('same'),exited:count('exited'),returned:count('returned'),payoutChanges:changed('payout'),countryChanges:changed('countriesVisible')+changed('additionalCountryCount'),badgeChanges:changed('badges')}};
}
export function mergeOffer(existing,offer,{collectionId,capturedAt,movement,positionDelta=null}){const merged={...existing,...offer,firstSeenAt:existing?.firstSeenAt||capturedAt,lastSeenAt:capturedAt,presentInLatestCollection:true,latestCollectionId:collectionId,latestSourceOrder:offer.sourceOrder,latestMovement:movement,positionDelta},available=offer.availableFields||{};if(existing&&available.payout===false)merged.payout=existing.payout;if(existing&&available.rawDetails===false){for(const key of['rawDetails','pageLanguage','variant','ctcValue','ctcCurrency','flags'])merged[key]=existing[key]}if(existing&&available.thumbnailUrl===false)merged.thumbnailUrl=existing.thumbnailUrl;if(existing&&available.badges===false)merged.badges=existing.badges;else if(existing&&available.badgeBrandOk===false)merged.badges={...offer.badges,brandOk:!!existing.badges?.brandOk};if(existing&&available.category===false)merged.category=existing.category;if(existing&&offer.sourceFormat==='gurumedia-info'&&existing.fullCountries)merged.fullCountries=existing.fullCountries;return merged}
export function markExited(existing,{collectionId,capturedAt}){return {...existing,presentInLatestCollection:false,latestCollectionId:collectionId,latestMovement:'exited',lastMovementAt:capturedAt}}
export function latestSeenIndex(offers=[],snapshots=[]){const index=new Map();for(const offer of offers){const offerId=String(offer?.offerId||''),capturedAt=offer?.lastSeenAt;if(offerId&&capturedAt)index.set(offerId,capturedAt)}for(const snapshot of snapshots){const offerId=String(snapshot?.offerId||''),capturedAt=snapshot?.capturedAt;if(!offerId||!capturedAt)continue;const current=index.get(offerId);if(!current||String(capturedAt)>String(current))index.set(offerId,capturedAt)}return index}
export function appendDecision(current,status,notes,capturedAt=new Date().toISOString()){const statuses=[...new Set((Array.isArray(status)?status:[status]).map(value=>String(value??'').trim()).filter(Boolean))];if(!statuses.length)statuses.push('Não definido');const primaryStatus=statuses[0],history=[...(current?.history||[]),{status:primaryStatus,statuses:[...statuses],notes,capturedAt}];return {offerId:current?.offerId,currentStatus:primaryStatus,currentStatuses:statuses,notes,updatedAt:capturedAt,history}}
export function groupOffers(offers=[]){const groups=new Map();for(const offer of offers){const group=groups.get(offer.productKey)||{productKey:offer.productKey,productName:offer.productName,offers:[]};group.offers.push(offer);groups.set(offer.productKey,group)}return [...groups.values()]}
export function movementLabel(value,delta){return value==='new'?'Nova':value==='returned'?'Retornou':value==='exited'?'Saiu':value==='up'?`↑ ${Math.abs(delta||0)}`:value==='down'?`↓ ${Math.abs(delta||0)}`:'= 0'}
export function offerCountryCodes(offer={}){return [...new Set([...(Array.isArray(offer.countriesVisible)?offer.countriesVisible:[]),...(Array.isArray(offer.manualCountries)?offer.manualCountries:[])].map(value=>String(value??'').trim().toUpperCase()).filter(value=>/^[A-Z]{2}$/.test(value)))]}
