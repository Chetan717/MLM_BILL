import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../src/Admin.jsx',import.meta.url),'utf8');
const server=readFileSync(new URL('../worker/index.js',import.meta.url),'utf8');
test('accounts page uses server search, filter, keyset cursor and bounded size',()=>{
 assert.match(ui,/ServerAccountsView/);assert.match(ui,/Filter accounts by status/);
 assert.match(ui,/Search accounts by name or mobile/);assert.match(ui,/searchParams\.set\('cursor'/);
 assert.match(ui,/\[10,25,50\]/);assert.doesNotMatch(server,/ORDER BY t\.created_at DESC LIMIT 500/);
});
test('manual payments are loaded only when its tab is opened, not on admin startup',()=>{
 assert.match(ui,/section==='Manual Payments'&&<ServerPaymentsView/);
 assert.doesNotMatch(ui,/Promise\.all\(\[request\('\/api\/admin\/accounts'\),request\('\/api\/admin\/overview'\),request\('\/api\/admin\/payments'/);
});
test('safe delete requires exact customer confirmation and server disables sessions',()=>{
 assert.match(ui,/Type the exact account name to confirm deletion/);
 assert.match(server,/DELETE FROM sessions WHERE user_id IN/);
 assert.match(server,/UPDATE users SET active=0,mobile=NULL/);
 assert.match(server,/INSERT INTO license_events/);
});
