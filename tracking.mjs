// RailPulse provider adapters. No passenger location leaves the device.
const trackCache=new Map(),pendingTracks=new Map(),liveCache=new Map();
let lastTrackRequest=0;
export function feedConfigured(){return Boolean(process.env.RAIL_LIVE_URL&&process.env.RAIL_LIVE_TOKEN);}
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
export async function live(number,date){
 if(!/^\d{5}$/.test(number)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return {status:'invalid_request'};
 if(!feedConfigured())return {status:'not_configured',position:null,delayMinutes:null,reason:'Authorized live railway provider not connected'};
 const key=number+':'+date,old=liveCache.get(key);if(old&&Date.now()-old.at<30000)return old.data;
 try{
 let url=new URL(process.env.RAIL_LIVE_URL);if(url.protocol!=='https:')throw Error('HTTPS required');url.searchParams.set('trainNumber',number);url.searchParams.set('runDate',date);
 const r=await fetch(url,{headers:{Authorization:'Bearer '+process.env.RAIL_LIVE_TOKEN,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('Provider error');let d=await r.json();
 if(String(d.trainNumber)!==number||d.runDate!==date)throw Error('Journey mismatch');
 let stamp=Date.parse(d.observedAt),age=Date.now()-stamp;if(!Number.isFinite(stamp)||age< -30000||age>300000)return {status:'stale',position:null,delayMinutes:null};
 const coord=typeof d.latitude==='number'&&typeof d.longitude==='number'&&d.latitude>=6&&d.latitude<=38&&d.longitude>=67&&d.longitude<=98;
 const delay=typeof d.delayMinutes==='number'&&Number.isFinite(d.delayMinutes)&&Math.abs(d.delayMinutes)<=1440?d.delayMinutes:null;
 const data={status:'reported',source:'Configured railway data provider',observedAt:new Date(stamp).toISOString(),position:coord?{latitude:d.latitude,longitude:d.longitude,accuracyMeters:typeof d.accuracyMeters==='number'&&d.accuracyMeters>=0?d.accuracyMeters:null,speedKmph:typeof d.speedKmph==='number'&&d.speedKmph>=0&&d.speedKmph<=250?d.speedKmph:null}:null,delayMinutes:delay,estimate:delay==null?null:{method:'carry-forward observed delay',delayMinutes:delay,confidence:'unvalidated baseline; not ML',note:'Future delays may change'}};
 if(liveCache.size>=500)liveCache.delete(liveCache.keys().next().value);liveCache.set(key,{at:Date.now(),data});return data;
 }catch(e){return {status:'provider_unavailable',position:null,delayMinutes:null};}
}