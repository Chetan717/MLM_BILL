import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
const env={
 ASSETS:{fetch:async req=>new Response('app static asset: '+new URL(req.url).pathname)},
 BACKEND:{fetch:async req=>new Response(JSON.stringify({url:req.url,cookie:req.headers.get('cookie')}),{headers:{'content-type':'application/json','set-cookie':'mlm_session=TOKEN; HttpOnly; Secure; SameSite=Lax; Path=/'}})}
};
test('separate franchise frontend serves assets',async()=>{let r=await worker.fetch(new Request('https://app.example.com/'),env);assert.equal(await r.text(),'app static asset: /')});
test('franchise API forwarded with request host and credentials',async()=>{let r=await worker.fetch(new Request('https://app.example.com/api/me',{headers:{cookie:'mlm_session=abc'}}),env);let j=await r.json();assert.equal(j.url,'https://app.example.com/api/me');assert.equal(j.cookie,'mlm_session=abc');assert.match(r.headers.get('set-cookie'),/HttpOnly/)});
test('admin API and bootstrap blocked on franchise domain',async()=>{for(const path of ['/api/admin/accounts','/api/bootstrap','/api/admin']){const r=await worker.fetch(new Request('https://app.example.com'+path),env);assert.equal(r.status,404)}});
test('no binding fails closed',async()=>{const r=await worker.fetch(new Request('https://app.example.com/api/me'),{ASSETS:env.ASSETS});assert.equal(r.status,503)});
