'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8'),w={document:{}};vm.runInNewContext(read('lectura-foto-v1.js'),{window:w});
const giro=(a,b,l)=>[...w.AuxLectura.recorrido(a,b,l)];
test('cada tambor termina en la cifra leída y empieza en la anterior',()=>{
  assert.deepEqual(giro(29856,29990,2),[8,9]);assert.deepEqual(giro(29990,30010,3),[9,0]);assert.deepEqual(giro(100,100,0),[0]);
  for(const [a,b] of [[29856,29990],[29856,806936],[29856,29000],[999999,1000001]])for(let l=0;l<7;l++){const g=giro(a,b,l);assert.equal(g.at(-1),Math.floor(b/10**l)%10);assert.equal(g[0],Math.floor(a/10**l)%10);assert.ok(g.length<=20)}
});
test('si el km bajó, gira para atrás',()=>assert.deepEqual(giro(105,102,0),[5,4,3,2]));
test('respeta el movimiento reducido y está conectado en la app',()=>{
  for(const f of ['lectura-foto-v1.css','ticket-camera-v1.css'])assert.match(read(f),/prefers-reduced-motion: reduce/);
  assert.match(read('lectura-foto-v1.js'),/!quieto\(\)\) cinta\.animate/);
  const i=read('Index.html');assert.match(i,/\/lectura-foto-v1\.js\?v=/);assert.match(i,/\/lectura-foto-v1\.css\?v=/);
  assert.match(read('sw.js'),/'\/lectura-foto-v1\.js','\/lectura-foto-v1\.css'/);assert.match(read('package.json'),/node --check lectura-foto-v1\.js/);
});
