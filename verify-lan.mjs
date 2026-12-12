import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const origin=readFileSync('apps/mobile/.env.local','utf8').match(/^EXPO_PUBLIC_API_URL=(.+)$/m)[1].trim().replace(/\/+$/,'')
const base=origin+'/api/v1'
const ws=origin.replace(/^http/,'ws')+'/api/v1/events'
const health=await fetch(origin+'/health/ready')
assert.equal(health.status,200)
console.log(origin,'ready')
for(const from of ['http://127.0.0.1:5173','http://localhost:5174',origin.replace(':8000',':8081'),'https://untrusted.example']){
const r=await fetch(base+'/plans',{method:'OPTIONS',headers:{Origin:from,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type,idempotency-key'}})
assert.equal(r.headers.get('access-control-allow-origin'),from.includes('untrusted')?null:from)
console.log('Preflight',from,r.status)
}
const auth=await fetch(base+'/demo/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identity:'asha'})})
assert.equal(auth.status,200)
const {token}=await auth.json()
const ports=await fetch(base+'/chargers',{headers:{Authorization:'Bearer '+token}})
assert.equal(ports.status,200)
console.log('Authenticated ports',(await ports.json()).length)
const socket=new WebSocket(ws)
const timeout=setTimeout(()=>{socket.close();throw Error('No websocket ready frame')},10000)
socket.onopen=()=>socket.send(token)
socket.onmessage=({data})=>{assert.equal(JSON.parse(data).type,'ready');clearTimeout(timeout);console.log(ws,'ready');socket.close()}
