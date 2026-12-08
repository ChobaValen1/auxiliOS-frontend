const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const EXT=/\.(html|js|css|ts|tsx|json|sql|md)$/;
function walk(dir,out){for(const e of fs.readdirSync(dir,{withFileTypes:true})){
 if(['node_modules','.git','uploads'].includes(e.name))continue;
 const p=path.join(dir,e.name);
 if(e.isDirectory())walk(p,out);else if(EXT.test(e.name)&&!/\.min\./.test(e.name))out.push(p);}}
test('ningún archivo tiene marcas de conflicto de git',()=>{
 const files=[];walk('.',files);const bad=[];
 for(const f of files){const t=fs.readFileSync(f,'utf8');if(/^(<<<<<<<|>>>>>>>) \S+/m.test(t)||/^=======$/m.test(t)&&/^<<<<<<< /m.test(t))bad.push(f);}
 assert.deepEqual(bad,[]);
});
