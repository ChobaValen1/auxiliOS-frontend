const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('sigma.js','utf8');
function fn(name){const p=source.indexOf('function '+name+'(');assert.ok(p>=0);return (source.slice(p-6,p)==='async '?'async ':'')+source.slice(p,source.indexOf('\n}',p)+2);}
test('loading indicator persists across overlapping requests and clears on errors',async()=>{
 const status={hidden:true},pending=[];const c=vm.createContext({document:{getElementById:()=>status},_cargarViewRendimientoDatos:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))});
 vm.runInContext('let _metricsLoadingCount=0;'+fn('_cargarViewRendimiento'),c);
 const first=c._cargarViewRendimiento(),second=c._cargarViewRendimiento();assert.equal(status.hidden,false);
 pending[0].resolve();await first;assert.equal(status.hidden,false);pending[1].reject(Error('network'));await assert.rejects(second);assert.equal(status.hidden,true);
});
