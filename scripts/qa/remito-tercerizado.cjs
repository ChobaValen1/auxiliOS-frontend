// QA del remito del tercerizado en un celular simulado, con la base y la cámara inventadas.
// Uso: node scripts/qa/remito-tercerizado.cjs <carpeta de salida> [dark|light] [ancho] [alto]
const http=require('http'),fs=require('fs'),path=require('path');
const {chromium}=require(process.env.PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||'qa-remito-tercerizado'),tema=process.argv[3]||'dark',W=+(process.argv[4]||390),H=+(process.argv[5]||844);
fs.mkdirSync(out,{recursive:true});
const tipos={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml'};
const token='a'.repeat(32),servicio={state:'open',service_number:'75021',plate:'AB123CD',vehicle:'Fiat Cronos 1.3',origin:'Av. Ejemplo 1234, San Justo',destination:'Calle Prueba 567, Ramos Mejía',customer_name:'',provider_name:'Grúas Ejemplo',correction:null};
(async()=>{
  const srv=http.createServer((q,r)=>{let p=decodeURI(q.url.split('?')[0]);if(p.startsWith('/t/'))p='/remito-tercerizado.html';
    if(p==='/runtime-config.js'){r.setHeader('content-type','text/javascript');return r.end("window.AUXILIOS_RUNTIME={supabaseUrl:location.origin+'/sb',supabaseKey:'k'}")}
    const f=path.join(root,p);if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end()}r.setHeader('content-type',tipos[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f))}).listen(0);
  const url='http://localhost:'+srv.address().port;
  const b=await chromium.launch({executablePath:process.env.CHROME||undefined,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const errores=[],fallas=[],ok=(c,t)=>{console.log((c?'✓ ':'✗ ')+t);if(!c)fallas.push(t)};
  const nuevo=async(video)=>{const c=await b.newContext({viewport:{width:W,height:H},deviceScaleFactor:2,hasTouch:true,isMobile:true,permissions:['camera'],...(video?{recordVideo:{dir:out,size:{width:W,height:H}}}:{})});
    await c.addInitScript(t=>localStorage.setItem('auxilios.theme',t),tema);const p=await c.newPage();p.on('pageerror',e=>errores.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errores.push(m.text())});return{c,p}};
  const base=(p,estado,envio)=>Promise.all([p.route('**/rest/v1/rpc/get_outsourced_remito_v1',r=>r.fulfill({json:estado})),p.route('**/functions/v1/remito-tercerizado',envio||(r=>r.abort()))]);
  const foto=(p,n)=>p.screenshot({path:path.join(out,`${n}-${tema}-${W}.png`)});
  const desborde=p=>p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
  const firmar=async p=>{const q=await p.locator('.rt-firma canvas').boundingBox();await p.mouse.move(q.x+50,q.y+q.height*.6);await p.mouse.down();for(let i=0;i<=46;i++)await p.mouse.move(q.x+50+i*(q.width-120)/46,q.y+q.height*(.5-.24*Math.sin(i/3.1)*Math.cos(i/11)));await p.mouse.up()};

  const {c,p}=await nuevo(true);let envios=[];
  await base(p,servicio,async r=>{envios.push(r.request().postDataBuffer().toString('latin1'));await new Promise(x=>setTimeout(x,1100));return envios.length===1?r.abort():r.fulfill({json:{ok:true,numero:'REM-1'}})});
  await p.goto(url+'/t/'+token);await p.waitForSelector('#rt-cliente');await p.waitForTimeout(1500);await foto(p,'1-datos');ok(!await desborde(p),'paso 1 sin desborde');
  ok(await p.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),'paso 1 entra sin deslizar');
  await p.tap('[data-a=seguir]');await p.waitForTimeout(500);ok(await p.locator('.rt-campo.mal').count()===1,'sin nombre no avanza');await foto(p,'1-falta-nombre');
  await p.locator('#rt-cliente').pressSequentially('Cliente Ejemplo',{delay:45});await p.locator('#rt-documento').pressSequentially('30.111.222',{delay:45});ok(await p.inputValue('#rt-documento')==='30111222','el DNI queda sólo con números');
  await p.waitForTimeout(400);await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-visor');await p.waitForTimeout(1700);await foto(p,'2-foto');
  await p.tap('.rt-pie [data-a=foto]');await p.waitForSelector('.tcam[data-lista]');await p.waitForTimeout(900);await foto(p,'2-camara');
  await p.tap('[data-t=sacar]');await p.waitForSelector('.tcam[data-modo=revisar]');await p.waitForTimeout(700);ok((await p.textContent('.tcam-guia'))==='¿Se lee la patente?','la revisión pregunta por la patente');await foto(p,'2-revisar');
  await p.tap('[data-t=usar]');await p.waitForSelector('.rt-visor.con-foto img');await p.waitForTimeout(900);await foto(p,'2-tick');await p.waitForTimeout(1500);await foto(p,'2-lista');ok(await p.locator('.rt-lista:has-text("Foto cargada")').isVisible(),'la foto queda con el tick');ok(await p.locator('.rt-visor').count()===1,'cerrar la cámara no cambia de paso');
  await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-firma');await p.waitForTimeout(1300);ok(await p.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),'paso 3 entra sin deslizar');ok(!await desborde(p),'paso 3 sin desborde');
  await p.tap('[data-a=enviar]');await p.waitForTimeout(600);ok((await p.textContent('.rt-estado')).includes('firma del cliente')&&!envios.length,'sin firma no envía');
  await firmar(p);await p.waitForTimeout(500);await foto(p,'3-firma');
  await p.goBack();await p.waitForSelector('.rt-visor.con-foto');await p.waitForTimeout(700);await p.goForward();await p.waitForSelector('.rt-firma.firmada');await p.waitForTimeout(900);ok(true,'Atrás vuelve un paso y la firma se conserva');
  await p.tap('[data-a=enviar]');await p.waitForTimeout(600);await foto(p,'3-enviando');await p.waitForSelector('text=Reintentar');ok((await p.textContent('.rt-estado')).includes('quedó guardado'),'si falla avisa y conserva todo');await foto(p,'3-sin-senal');
  await p.reload();await p.waitForSelector('#rt-cliente');ok(await p.inputValue('#rt-cliente')==='Cliente Ejemplo','al reabrir recupera los datos');await p.waitForTimeout(700);
  await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-visor.con-foto');await p.waitForTimeout(800);await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-firma.firmada');await p.waitForTimeout(900);
  await p.tap('[data-a=enviar]');await p.waitForSelector('.rt-exito');await p.waitForTimeout(1900);await foto(p,'4-enviado');
  const op=s=>s.match(/name="operacion"\r\n\r\n([\w-]+)/)[1];ok(envios.length===2&&op(envios[0])===op(envios[1]),'el reintento usa el mismo número de envío');ok(/"presente":true/.test(envios[1])&&envios[1].includes('image/jpeg')&&envios[1].includes('firma.png'),'van datos, foto y firma');
  ok(!await p.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('remito-terc'))),'al enviar no queda nada en el teléfono');
  const video=p.video();await c.close();fs.renameSync(await video.path(),path.join(out,`recorrido-${tema}-${W}.webm`));

  {const {c,p}=await nuevo();let e='';await base(p,{...servicio,customer_name:'Cliente Con Un Nombre Bastante Largo De Prueba',vehicle:'Mercedes-Benz Sprinter 515 CDI Furgón 4325',origin:'Autopista Provincial Ejemplo Kilómetro 45, Colectora Sur, General Rodríguez, Buenos Aires',correction:'La patente no se lee en la foto'},r=>{e=r.request().postDataBuffer().toString('latin1');return r.fulfill({json:{ok:true}})});
    await p.goto(url+'/t/'+token);await p.waitForSelector('#rt-cliente');await p.waitForTimeout(1300);await foto(p,'5-corregir');ok(!await desborde(p),'textos largos sin desborde');
    await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-visor');await p.setInputFiles('#rt-galeria',path.join(root,'assets/logo-auxilios-main.png'));await p.waitForSelector('.con-foto');await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-firma');await p.waitForTimeout(900);
    await firmar(p);await p.tap('[data-a=enviar]');await p.waitForSelector('.rt-campo.mal');ok((await p.textContent('.rt-campo.mal')).includes('Falta el DNI'),'si firma el cliente, vuelve a pedir el DNI');await p.waitForTimeout(700);
    await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-visor');await p.waitForTimeout(700);await p.tap('[data-a=seguir]');await p.waitForSelector('.rt-firma');await p.waitForTimeout(900);await p.tap('[data-t=ausente]');await p.waitForTimeout(500);ok((await p.textContent('#rt-firmante'))==='Grúas Ejemplo'&&await p.locator('.firmada').count()===0,'cliente ausente: firma el tercerizado y se borra la firma anterior');
    await firmar(p);await foto(p,'6-ausente');await p.tap('[data-a=enviar]');await p.waitForSelector('.rt-exito');ok(/"presente":false/.test(e),'sin cliente se envía sin DNI');await c.close();}
  for(const s of ['expired','sent','closed','reassigned','nada']){const {c,p}=await nuevo();await base(p,s==='nada'?null:{state:s,service_number:'1'});await p.goto(url+'/t/'+token);await p.waitForSelector('.rt-aviso p');await p.waitForTimeout(700);if(s==='expired'||s==='sent')await foto(p,'7-'+s);ok(await p.locator('input:visible').count()===0,'link '+s+': '+await p.textContent('.rt-aviso h1'));await c.close();}
  ok(!errores.length,'sin errores de consola '+errores.join(' | '));
  await b.close();srv.close();if(fallas.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1)});
