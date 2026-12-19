import fs from 'node:fs/promises';
const OUT='data';
const PRIMARY='https://raw.githubusercontent.com/prasenjit-27/Indian-Railway-Data/main/';
const FALLBACK='https://raw.githubusercontent.com/datameet/railways/master/';
async function get(base,file){
  const res=await fetch(base+file,{signal:AbortSignal.timeout(180000)});
  if(!res.ok)throw Error(file+' HTTP '+res.status);
  return res.json();
}
function region(zone){zone=String(zone||'').toUpperCase().replace(/[^A-Z]/g,'');return ({NR:'North',NWR:'North',NER:'North',NCR:'North',SR:'South',SWR:'South',SCR:'South',SCoR:'South',SCOR:'South',ER:'East',ECR:'East',SER:'East',ECOR:'East',WR:'West',WCR:'Central',CR:'Central',SECR:'Central',NFR:'North East',NEFR:'North East',KR:'West',MR:'Other'})[zone]||'Other';}
const num=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
const str=v=>v==null?'':String(v).trim();
const code=v=>str(v).toUpperCase();
const number=v=>str(v).padStart(5,'0');
function time(v){return v==null||['','None','null','--'].includes(String(v))?null:String(v);}
function stationsMap(rows){return new Map(rows.filter(s=>s.code).map(s=>[code(s.code),s]));}
function enrich(st,sm){let s=sm.get(code(st.code));return {...st,code:code(st.code),lat:num(s?.coordinates?.latitude),lon:num(s?.coordinates?.longitude),name:str(st.name||s?.name||st.code)};}
function compact(t){return {number:t.number,name:t.name,origin:t.origin,end:t.end,originCode:t.originCode,endCode:t.endCode,region:t.region,type:t.type,distance:t.distance,stationCodes:t.stations.map(s=>s.code+' '+s.name).join(' ')};}
async function primary(){
 const [st,raw]=await Promise.all([get(PRIMARY,'stations.json'),get(PRIMARY,'trains.json')]);
 if(!Array.isArray(st)||!Array.isArray(raw))throw Error('Unexpected primary schema');
 const sm=stationsMap(st);
 const trains=raw.map(t=>{const oc=code(t.source?.code),ec=code(t.destination?.code);return {number:number(t.trainNumber),name:str(t.trainName),origin:str(t.source?.name||oc),end:str(t.destination?.name||ec),originCode:oc,endCode:ec,region:region(sm.get(oc)?.zone),type:str(t.type),distance:num(t.overallDistanceKm),runningDays:t.runningDays||null,stations:(Array.isArray(t.completeOrderedRoute)?t.completeOrderedRoute:[]).slice().sort((a,b)=>(num(a.sequence)||0)-(num(b.sequence)||0)).map(s=>enrich({code:s.stationCode,name:s.stationName,arrival:time(s.arrivalTime),departure:time(s.departureTime),day:num(s.journeyDay),distance:num(s.distance)},sm))};});
 const license=await fetch(PRIMARY+'LICENSE',{signal:AbortSignal.timeout(30000)});if(!license.ok)throw Error('MIT license could not be retrieved');
 return {source:'prasenjit-27/Indian-Railway-Data (MIT; unofficial timetable snapshot)',url:'https://github.com/prasenjit-27/Indian-Railway-Data',license:await license.text(),stationCount:sm.size,trains};
}
async function fallback(){
 const [s,t,ss]=await Promise.all([get(FALLBACK,'stations.json'),get(FALLBACK,'trains.json'),get(FALLBACK,'schedules.json')]);
 if(!Array.isArray(s.features)||!Array.isArray(t.features)||!Array.isArray(ss))throw Error('Unexpected fallback schema');
 const sm=stationsMap(s.features.map(f=>({...f.properties,coordinates:{latitude:f.geometry?.coordinates?.[1],longitude:f.geometry?.coordinates?.[0]}})));
 let groups=new Map();for(let x of ss){let k=number(x.train_number);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x);}
 const trains=t.features.map(f=>{let p=f.properties||{},oc=code(p.from_station_code),ec=code(p.to_station_code),n=number(p.number);return {number:n,name:str(p.name),origin:str(p.from_station_name||oc),end:str(p.to_station_name||ec),originCode:oc,endCode:ec,region:region(sm.get(oc)?.zone||p.zone),type:str(p.type),distance:num(p.distance),runningDays:null,stations:(groups.get(n)||[]).map(x=>enrich({code:x.station_code,name:x.station_name,arrival:time(x.arrival),departure:time(x.departure),day:num(x.day),distance:num(x.distance)},sm))};});
 return {source:'DataMeet Indian Railways (CC0; historical timetable snapshot)',url:'https://github.com/datameet/railways',license:'CC0: https://creativecommons.org/publicdomain/zero/1.0/',stationCount:sm.size,trains};
}
let imported;try{imported=await primary();}catch(e){console.warn('Primary source failed:',e.message);imported=await fallback();}
const unique=new Map();for(let t of imported.trains){if(/^\d{5}$/.test(t.number)&&t.name&&t.origin&&t.end&&t.stations.length>=2)unique.set(t.number,t);}
const trains=[...unique.values()].sort((a,b)=>a.number.localeCompare(b.number));
if(trains.length<1000)throw Error('Import unexpectedly small: '+trains.length);
await fs.mkdir(OUT,{recursive:true});await fs.mkdir(OUT+'/trains',{recursive:true});
const meta={source:imported.source,url:imported.url,importedAt:new Date().toISOString(),stationCount:imported.stationCount,trainCount:trains.length,regions:Object.fromEntries([...new Set(trains.map(t=>t.region))].sort().map(r=>[r,trains.filter(t=>t.region===r).length]))};
for(let i=0;i<trains.length;i+=100)await Promise.all(trains.slice(i,i+100).map(t=>fs.writeFile(OUT+'/trains/'+t.number+'.json',JSON.stringify(t))));
await fs.writeFile(OUT+'/catalog.json',JSON.stringify({...meta,trains:trains.map(compact)}));
await fs.writeFile(OUT+'/meta.json',JSON.stringify(meta));await fs.writeFile(OUT+'/LICENSE-data.txt',imported.license);
console.log('Railway dataset imported:',JSON.stringify(meta));