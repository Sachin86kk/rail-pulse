import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tracks,live,feedConfigured,authorizedTest} from './tracking.mjs';
const root=process.cwd();
const catalog=await fs.readFile(path.join(root,'data/catalog.json'));
const meta=JSON.parse(await fs.readFile(path.join(root,'data/meta.json'),'utf8'));
const html=await fs.readFile(path.join(root,'public/index.html'));
const sw="const CACHE='railpulse-v7';self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/manifest.webmanifest','/icon.svg','/api/catalog'])).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('railpulse-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{let u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin)return;if(e.request.mode==='navigate'||u.pathname==='/api/catalog'||/^\\/api\\/trains\\/\\d{5}$/.test(u.pathname)||['/manifest.webmanifest','/icon.svg'].includes(u.pathname))e.respondWith(fetch(e.request).then(r=>{if(r.ok){let copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request.mode==='navigate'?'/':e.request,copy)));}return r;}).catch(()=>caches.match(e.request.mode==='navigate'?'/':e.request).then(r=>r||new Response('Not cached',{status:503}))));});";
const icon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="36" fill="#087d86"/><rect x="48" y="30" width="96" height="120" rx="26" fill="white"/><rect x="61" y="46" width="70" height="44" rx="8" fill="#087d86"/><circle cx="72" cy="121" r="8" fill="#087d86"/><circle cx="120" cy="121" r="8" fill="#087d86"/><path d="M67 149L48 174M125 149L144 174" stroke="white" stroke-width="10" stroke-linecap="round"/></svg>';
const manifest={name:'RailPulse 3D',short_name:'RailPulse',start_url:'/',scope:'/',display:'standalone',background_color:'#f4f6f9',theme_color:'#087d86',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]};
const health={status:'ok',version:'0.7.0',officialRailFeed:'not_connected',thirdPartyLiveFeed:feedConfigured()?'railcore_private_evaluation':'not_connected',mode:'timetable_and_simulation',gpsUpload:false,...meta};
http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'geolocation=(self)','X-Frame-Options':'SAMEORIGIN'};
function send(body,type='text/plain; charset=utf-8',status=200,cache='no-cache'){res.writeHead(status,{...headers,'Content-Type':type,'Cache-Control':cache});res.end(req.method==='HEAD'?undefined:body);}
try{if(!['GET','HEAD'].includes(req.method))return send('Method not allowed','text/plain',405);
if(url.pathname==='/')return send(html,'text/html; charset=utf-8');
if(url.pathname==='/api/health')return send(JSON.stringify(health),'application/json',200,'no-store');
if(url.pathname==='/api/catalog')return send(catalog,'application/json',200,'public,max-age=3600');
const tr=url.pathname.match(/^\/api\/tracks\/(\d{5})\/(\d{1,3})$/);if(tr){let detail;try{detail=JSON.parse(await fs.readFile(path.join(root,'data/trains',tr[1]+'.json'),'utf8'));}catch{return send('{"status":"train_unavailable","ways":[]}','application/json',404);}let station=detail.stations[Number(tr[2])];if(!station)return send('{"status":"station_unavailable","ways":[]}','application/json',404);return send(JSON.stringify(await tracks(station.lat,station.lon)),'application/json',200,'no-store');}
const lv=url.pathname.match(/^\/api\/live\/(\d{5})$/);if(lv){if(req.method!=='GET'||!authorizedTest(req.headers['x-railpulse-test-access']))return send('{"status":"evaluation_access_required"}','application/json',403,'no-store');return send(JSON.stringify(await live(lv[1],url.searchParams.get('date')||'')),'application/json',200,'no-store');}
const m=url.pathname.match(/^\/api\/trains\/(\d{5})$/);if(m){try{return send(await fs.readFile(path.join(root,'data/trains',m[1]+'.json')),'application/json',200,'public,max-age=3600');}catch(e){if(e.code==='ENOENT')return send('{"error":"Train not found"}','application/json',404);throw e;}}
if(url.pathname==='/data-license')return send(await fs.readFile(path.join(root,'data/LICENSE-data.txt')),'text/plain; charset=utf-8');
if(url.pathname==='/sw.js')return send(sw,'application/javascript; charset=utf-8');
if(url.pathname==='/manifest.webmanifest')return send(JSON.stringify(manifest),'application/manifest+json');
if(url.pathname==='/icon.svg')return send(icon,'image/svg+xml');
return send('Not found','text/plain',404);
}catch(e){console.error(e);if(!res.headersSent)send('Internal server error','text/plain',500);else res.end();}
}).listen(Number(process.env.PORT||8080),'0.0.0.0',()=>console.log('RailPulse ready',meta.trainCount,meta.regions));