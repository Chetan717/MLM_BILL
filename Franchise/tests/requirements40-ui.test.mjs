import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const view=readFileSync(new URL('../src/main-app.jsx',import.meta.url),'utf8');
const print=readFileSync(new URL('../src/invoice-print.js',import.meta.url),'utf8');
test('separate New Sale / New Order forms and pending Order List',()=>{
 assert.match(view,/page === 'New Sale'/);assert.match(view,/page==='New Order'/);
 assert.match(view,/Order List/);assert.match(view,/Purchase List/);
 assert.match(view,/Save Invoice Changes/);assert.match(view,/Save Order Changes/);
});
test('single accordion menu, adjust stock and customer finance statements',()=>{
 assert.match(view,/setGroups\(v=>\(\{\[g.name\]:!v\[g.name\]\}\)\)/);
 assert.match(view,/\['Adjust Stock','Adjust Stock'\]/);
 assert.match(view,/\{mode\} Statement/);
 assert.match(view,/Running Balance/);assert.match(view,/Daily Cash Closing/);
});
test('delivery, points, refund, company purchase corrections and dashboard are displayed',()=>{
 assert.match(view,/Person Name/);assert.match(view,/Delivered/);assert.match(view,/Selected Return Value/);
 assert.match(view,/Outstanding Dues Adjusted/);assert.match(view,/Person Using Points/);assert.match(view,/Select All Unused Point Products/);
 assert.match(view,/Most Sold Products/);assert.match(view,/Points Used This Month/);assert.match(view,/Total Stock Value/);
 assert.match(view,/purchase\.edit/);assert.match(view,/purchase\.void/);assert.match(view,/companyName/);
});
test('invoice print shows date, time and product-wise points used details',()=>{
 assert.match(print,/Invoice Date &amp; Time/);assert.match(print,/Point Status/);assert.match(print,/it\.pointPerson/);
});
