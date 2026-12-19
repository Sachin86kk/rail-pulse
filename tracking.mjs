import { timingSafeEqual } from 'node:crypto';
const trackCache=new Map(),pendingTracks=new Map(),liveCache=new Map();
let lastTrackRequest=0;
export function feedConfigured(){return Boolean(process.env.RAILCORE_KEY);}
export async function tracks(lat,lon){
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<6||lat>38||lon<67||lon>98)return {status:'invalid_station',ways:[]};
 // Fixed small, rounded geographic window; never fetch a full national extract from public Overpass.
 const y=Math.round(lat*100)/100,x=Math.round(lon*100)/100,key=y+','+x,now=Date.now();
 if(trackCache.has(key)&&now-trackCache.get(key).at<86400000)return trackCache.get(key).data;
 if(pendingTracks.has(key))return pendingTracks.get(key);
 if(pendingTracks.size||now-lastTrackRequest<3000)return {status:'busy',ways:[]};
 lastTrackRequest=now;
 const work=(async()=>{try{
 const q='[out:json][timeout:15];way["railway"="rail"]('+(y-.035)+','+(x-.035)+','+(y+.035)+','+(x+.035)+');out geom;';
 const res=await fetch('https://overpass.private.coffee/api/interpreter',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'RailPulse/0.4 (public railway map; small on-demand station windows)'},body:new URLSearchParams({data:q}),signal:AbortSignal.timeout(22000)});
 if(!res.ok)throw Error('Upstream '+res.status);
 const body=await res.json();const ways=(body.elements||[]).filter(e=>e.type==='way'&&Array.isArray(e.geometry)).slice(0,500).map(e=>e.geometry.slice(0,2500).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(p=>[p.lon,p.lat])).filter(a=>a.length>1);
 const data={status:ways.length?'ok':'no_geometry',source:'OpenStreetMap contributors',license:'ODbL',center:[x,y],ways,observedAt:new Date().toISOString()};
 if(trackCache.size>=100)trackCache.delete(trackCache.keys().next().value);trackCache.set(key,{at:Date.now(),data});return data;
 }catch(e){return {status:'upstream_unavailable',ways:[]};}finally{pendingTracks.delete(key);}})();pendingTracks.set(key,work);return work;
}
let providerPending=false,lastProviderCall=0,dayBudget={day:'',count:0},monthBudget={month:'',count:0};
export function authorizedTest(value){const expected=process.env.RAILPULSE_TEST_ACCESS;if(!expected||typeof value!=='string')return false;const a=Buffer.from(value),b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);}
export async function live(number,date){
 if(!/^\d{5}$/.test(number)||!(/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date))return {status:'invalid_request'};
 if(!feedConfigured())return {status:'not_configured',position:null};
 const key=number+':'+date,old=liveCache.get(key);if(old&&Date.now()-old.at<60000)return {...old.data,cached:true};
 const now=Date.now(),day=new Date(now+19800000).toISOString().slice(0,10),month=day.slice(0,7);
 if(dayBudget.day!==day)dayBudget={day,count:0};if(monthBudget.month!==month)monthBudget={month,count:0};
 if(dayBudget.count>=20||monthBudget.count>=400)return {status:'evaluation_limit'};
 if(providerPending||now-lastProviderCall<3000)return {status:'retry_later'};
 providerPending=true;lastProviderCall=now;dayBudget.count++;monthBudget.count++;
 try{
 const url=new URL('https://ir.railcore.tech/v1/trains/'+number+'/live');url.searchParams.set('date',date);
 const r=await fetch(url,{headers:{'X-RailCore-Key':process.env.RAILCORE_KEY,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(18000)});
 if(!r.ok){const status=({401:'provider_auth_failed',403:'provider_scope_denied',404:'no_run',429:'provider_quota_or_rate_limit',503:'provider_unavailable'})[r.status]||'provider_error';return {status,httpStatus:r.status};}
 const body=await r.json(),d=body.data;if(body.success!==true||!d||String(d.train_number)!==number||d.journey_date!==date)return {status:'provider_response_mismatch'};
 const stamp=Date.parse(d.last_reported_at||d.freshness?.last_reported_at||''),age=Number.isFinite(stamp)?Math.max(0,(Date.now()-stamp)/1000):null;
 const coord=typeof d.latitude==='number'&&typeof d.longitude==='number'&&d.latitude>=6&&d.latitude<=38&&d.longitude>=67&&d.longitude<=98;
 const delay=typeof d.delay_minutes==='number'&&Number.isFinite(d.delay_minutes)?d.delay_minutes:null;
 const speed=(d.speed_basis==='estimated'||d.speed_basis==='stationary')&&typeof d.speed_kmph==='number'&&d.speed_kmph>=0&&d.speed_kmph<=250?d.speed_kmph:null;
 const data={status:'reported',source:'RailCore',journeyDate:d.journey_date,trainStatus:String(d.status||'UNKNOWN'),statusText:String(d.status_text||d.status||'Status unavailable').slice(0,300),currentStation:d.current_station_name||d.current_station_code||null,currentStationCode:typeof d.current_station_code==='string'?d.current_station_code:null,nextStation:d.approaching_station_name||d.next_stop?.station_name||d.next_station_code||null,nextStationCode:typeof (d.next_stop?.station_code||d.next_station_code)==='string'?(d.next_stop?.station_code||d.next_station_code):null,observedAt:Number.isFinite(stamp)?new Date(stamp).toISOString():null,fetchedAt:new Date().toISOString(),reportAgeSeconds:age,freshness:d.freshness?.state||null,confidence:d.confidence||null,position:coord&&age!==null&&age<=900?{latitude:d.latitude,longitude:d.longitude,speedKmph:speed,speedBasis:d.speed_basis||null}:null,delayMinutes:delay,progressPercent:typeof d.progress_percent==='number'&&d.progress_percent>=0&&d.progress_percent<=100?d.progress_percent:null,distanceCoveredKm:typeof d.distance_covered_km==='number'&&d.distance_covered_km>=0?d.distance_covered_km:null,eta:d.eta_destination_at||null,estimate:delay==null?null:{delayMinutes:delay,method:'last reported delay'},cancellation:d.cancellation?.status||null};
 if(liveCache.size>=200)liveCache.delete(liveCache.keys().next().value);liveCache.set(key,{at:Date.now(),data});return data;
 }catch(e){return {status:'provider_unavailable'};}finally{providerPending=false;}
}
