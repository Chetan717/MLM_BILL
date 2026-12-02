import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=(p)=>readFileSync(new URL(p,import.meta.url),'utf8');
test('Franchise sign in requires mobile + password and not login email',()=>{
 const frame=read('../src/Franchise.jsx');assert.match(frame,/Mobile Number<input type="tel"/);assert.ok(frame.includes('pattern="[6-9][0-9]{9}"'));assert.match(frame,/post\('\/api\/login',\{mobile,password\}\)/);assert.doesNotMatch(frame,/Email Address<input/);
});
test('Staff login creation uses mobile instead of email',()=>{
 const app=read('../src/main-app.jsx');assert.match(app,/Staff Login Mobile/);assert.match(app,/staff.create',\{name:draft.name,mobile:draft.mobile/);assert.doesNotMatch(app,/Staff Login Email/);
});
