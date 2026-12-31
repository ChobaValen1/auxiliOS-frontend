// Mantiene el prefijo canónico y renueva todos los recursos después de integrar
// el flujo de remitos con los hotfixes productivos.
const CACHE_NAME='auxilios-v832-servicios';
// Tiene que ser igual a AUXILIOS_BUILD_ID (config.js): es la versión con la que la app pide sus archivos.
const BUILD_ID='servicios-v832-20261231';
const REVISAR_CADA_MS=10*60*1000;
const conVersion=ruta=>/\.(js|css)$/.test(ruta)?ruta+'?v='+BUILD_ID:ruta;
const PRECACHE_ASSETS=[
  '/driver-service-history-v1.js','/driver-service-history-v1.css',
  '/operator-services-map-v1.js','/operator-services-map-v1.css','/service-route-map.js','/service-route-map.css',
  '/dashboard-inicio-v1.js','/dashboard-inicio-v1.css','/dashboard-operador-v1.js','/dashboard-operador-v1.css',
  '/ui/completed-journey-services-v1.js',
  '/ui/efficiency-loader-v1.js','/ui/motion/efficiency-v1.js','/ui/motion/efficiency-v1.css',
  '/ui/history-tolls-list-v1.js','/ui/history-tolls-list-v1.css','/ui/history-detail-panel-v1.js','/ui/history-detail-panel-v1.css',
  '/runtime-config.js','/librerias-v1.js','/pantalla-activa-v1.js','/ui/motion/motion-v1.js','/ui/motion/motion-v1.css','/ui/tooltip-v1.js','/ui/tooltip-v1.css','/driver-account-v1.js','/driver-account-v1.css','/driver-mobile-v2.js','/driver-mobile-v2.css','/ui/count-v1.js','/ui/scroll-fab-v1.js','/ui/scroll-fab-v1.css','/ui/sort-flip-v1.js','/solo.html','/solo/solo-ui.js','/solo/solo.js','/solo/solo-ops.js','/solo/solo-pwa.js','/solo/solo-facturacion.js','/solo/solo-numeros.js','/solo/solo-offline.js','/solo/solo-config.js','/solo/solo.css','/solo-manifest.json','/assets/logo-auxilios-main.png',
  '/ui/service-price-calculator-v1.js','/ui/service-price-calculator-v1.css',
  '/ui/react-lazy-v1.js','/ui/customer-payment-v1.js','/ui/customer-payment-v1.css','/vendor/react-18.3.1.production.min.js','/vendor/d3-shape-3.2.1.min.js','/dashboard-compact-v1.js','/dashboard-compact-v1.css','/vendor/react-dom-18.3.1.production.min.js','/vendor/htm-3.1.1.umd.js',
  '/ui/service-improvements-v1.js','/ui/service-improvements-v1.css','/ui/export-picker-v1.js','/ui/export-picker-v1.css','/ui/drag-sort-v1.js','/ui/drag-sort-v1.css','/ui/theme-v1.js','/ui/theme-light-v1.css',
  '/sigma.css','/auxilios-emoji-mono-v1.css','/sigma.js','/company-documents.js','/fuel-admin-editor.js','/fuel-numbers-v1.js','/fuel-tickets-v1.js','/fuel-tickets-v1.css','/ticket-camera-v1.js','/ticket-camera-v1.css','/jornada-foto-v1.js','/lectura-foto-v1.js','/lectura-foto-v1.css','/carga-campos-v1.js','/carga-campos-v1.css','/historial-cargas-v1.js','/historial-cargas-v1.css','/carga-movimiento-v1.js','/carga-movimiento-v1.css','/outsourced-providers-v1.js','/outsourced-providers-v1.css','/outsourced-rates-v1.js','/outsourced-service-cost-v1.js','/operator-service-chain-v1.js','/operator-service-relay-v1.js','/operator-service-relay-v1.css','/driver-relay-v1.js','/driver-relay-v1.css','/operator-service-chain-badge-v1.js','/operator-service-chain-badge-v1.css','/operator-service-chain-v1.css','/outsourced-service-cost-v1.css','/outsourced-settlements-v1.js','/outsourced-settlements-v1.css','/payroll-matrix.js', '/payroll-view.js', '/payroll-export-v1.js',
  '/empresas-v2.js','/empresas-v2.css',
  '/billing-bases.js',
  '/service-types-catalog-v2.js','/tariff-types-catalog-v1.js',
  '/company-services-configuration-v4.js','/company-billing-parameters-v4.js','/company-tariffs-v4.js',
  '/configuration-center.css','/configuration-center.js',
  '/service-module-configuration.js','/service-module-configuration.css',
  
  '/jornadas-admin-tools-v1.css','/jornadas-admin-tools-v1.js',
  '/operator-services.css','/operator-services.js','/servicios-texto-v1.js','/servicios-columnas-v1.js','/servicios-anchos-v1.js','/servicios-buscador-v1.js','/servicio-horas-v1.js','/servicios-vista-v1.js','/servicios-movimiento-v1.js','/carga-automatica-v1.js','/direcciones-v1.js','/servicio-esqueleto-v1.js','/servicio-esqueleto-v1.css','/servicios-vista-v1.css','/servicios-detalle-v1.js','/servicios-remitos-v1.js','/pedidos-entrantes-v1.css','/pedidos-entrantes-v1.js','/extension-instalar-v1.css','/extension-instalar-v1.js','/private-service-v1.css','/private-service-v1.js','/private-payments-v1.css','/private-payments-v1.js','/private-view-v1.css','/private-view-v1.js','/fleet-control-v1.css','/fleet-control-v1.js','/fleet-truck-detail-v1.css','/fleet-truck-detail-v1.js','/maintenance-v2.css','/maintenance-v2.js','/fuel-fleet-v1.css','/fuel-fleet-v1.js','/maintenance-resumen-v3.css','/maintenance-flota-v3.css','/maintenance-config-v1.css','/maintenance-config-v1.js','/maintenance-resumen-v3.js','/fleet-type-plans-v1.js','/truck-doc-reader-v1.js',
  '/auxilios-filters-v1.css','/auxilios-filters-v1.js','/auxilios-date-inputs-v1.css','/auxilios-date-inputs-v1.js','/remitos-admin-panel-v1.css','/remitos-admin-panel-v1.js','/remitos-filtros-sheet-v1.css','/remitos-filtros-sheet-v1.js','/remito-pdf-v2.js','/remitos-calidad-v1.css','/remitos-calidad-v1.js','/operator-billing.css','/operator-billing.js','/operator-billing-export.js','/excel-export.js','/fuel-efficiency-v1.js',
  '/operator-invoices.css','/operator-invoices.js','/billing-breakdown-v1.js','/table-columns-v1.js','/ui/table-sort-v1.js','/ui/table-sort-v1.css','/ui/truck-types-v1.js','/ui/trucks/grua.jpg','/ui/trucks/pickup.jpg','/ui/trucks/uml.jpg','/address-parts-v1.js','/km-rounding-v1.js','/operator-intake-match-v1.js',
  '/operator-service-workspace-reactive-v1.css','/operator-service-workspace-reactive-v1.js',
  '/operator-service-commercial-addons-v1.css','/operator-service-commercial-addons-v1.js',
  '/toll-route-detection-v1.js',
  '/finish-time-v1.js',
  '/driver-draft-route.js','/operator-service-bridge.css','/operator-service-bridge.js',
  '/ui/tokens.css','/ui/components.css','/ui/ax.js','/ui/icons.svg','/ui/app-v1.css','/ui/app-v1.js','/operaciones-ax-v1.css','/jornadas-ax-v1.css','/shell-ax-v1.css','/facturacion-ax-v1.css','/facturas-ax-v1.css','/camion-ax-v1.css','/remitos-ax-v1.css','/empresas-ax-v1.css','/configuracion-ax-v1.css','/dashboard-ax-v1.css','/driver-summary-ax-v1.css','/driver-summary-v1.js','/sueldos-ax-v1.css','/grilla-ax-v1.css','/grilla-v2.css','/documentos-ax-v1.css','/registro-ax-v1.css','/camion-modales-ax-v1.css','/chofer-servicios-ax-v1.css','/servicio-form-ax-v1.css','/estado-servicio-ax-v1.css','/remito-chofer-ax-v1.css','/remito-chofer-ax-v1.js',
  '/operator-service-lifecycle.css','/operator-service-lifecycle.js',
  '/toll-management.css','/toll-management.js','/toll-map-v1.css','/toll-map-v1.js',
  '/rendition-journey-source-v1.js',
  '/remito-addons-v2.css','/remito-addons-v2.js','/private-collection-v1.css','/private-collection-v1.js',
  '/remito-mobile-flow-v3.css','/remito-mobile-flow-v3.js','/driver-fit-v1.css','/remito-delivery-feedback.js','/remito-delivery-feedback.css',
  '/driver-km-v1.js','/driver-km-v1.css',
  '/operator-remito-review-v2.css','/operator-remito-review-v2.js','/remito-tercerizado-operador-v1.css','/remito-tercerizado-operador-v1.js',
  '/supabase.js','/offline.js','/alertas-v1.js','/alertas-v1.css','/sonidos-v1.js','/sonidos-v1.css','/avisos-push-v1.js','/avisos-push-v1.css','/asistente-v1.js','/asistente-v1.css','/assets/ayuda/bot-cuerpo.webp','/assets/ayuda/bot-ojos.webp','/assets/ayuda/bot-brazo.webp','/assets/ayuda/bajar.svg','/ui/motion/asistente-v1.js','/manifest.json',
  '/assets/icons/icon-192.png','/assets/icons/icon-512.png'
];

self.addEventListener('install',event=>event.waitUntil(
  caches.open(CACHE_NAME)
    .then(cache=>cache.addAll(PRECACHE_ASSETS.map(conVersion)))
    .then(()=>self.skipWaiting())
));

self.addEventListener('activate',event=>event.waitUntil(
  caches.keys()
    .then(keys=>Promise.all(keys.filter(key=>key!==CACHE_NAME).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim())
));

self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);

  if(
    url.origin!==self.location.origin||
    url.pathname==='/browser-map-config.json'||
    url.hostname.includes('supabase.co')||
    url.hostname.includes('railway.app')||
    url.pathname.startsWith('/api/')||
    url.pathname.startsWith('/uploads/')||
    // Páginas públicas del remito (links de WhatsApp al cliente y al tercerizado): no son la app, no se cachean como Index.html.
    url.pathname.startsWith('/r/')||url.pathname==='/remito.html'||
    url.pathname.startsWith('/t/')||url.pathname.startsWith('/remito-tercerizado')
  ) return;

  // La aplicación/HTML siempre intenta red primero. Así un nuevo preview no queda
  // oculto por el Index.html de un deploy anterior. La caché queda sólo como fallback offline.
  if(event.request.mode==='navigate'||url.pathname==='/'||url.pathname==='/Index.html'){
    event.respondWith(
      fetch(event.request)
        .then(response=>{
          if(response?.status===200){
            const copy=response.clone();
            caches.open(CACHE_NAME).then(cache=>cache.put('/Index.html',copy));
          }
          return response;
        })
        .catch(()=>caches.match('/Index.html'))
    );
    return;
  }

  const esModulo=url.pathname.endsWith('.js')||url.pathname.endsWith('.css');

  // Un archivo pedido con su versión no cambia hasta la próxima: sale de lo guardado, sin esperar a la red.
  // Si la copia tiene más de 10 minutos se revisa por detrás, así una corrección sin cambio de versión llega en la carga siguiente.
  if(esModulo&&url.searchParams.has('v')){
    event.respondWith(caches.open(CACHE_NAME).then(async cache=>{
      const guardado=await cache.match(event.request);
      const traer=()=>fetch(event.request).then(response=>{
        if(response?.status===200)return cache.put(event.request,response.clone()).then(()=>response,()=>response);
        return response;
      });
      if(!guardado)return traer().catch(async()=>await caches.match(event.request,{ignoreSearch:true})||Response.error());
      if(!(Date.now()-Date.parse(guardado.headers.get('date'))<REVISAR_CADA_MS))event.waitUntil(traer().catch(()=>{}));
      return guardado;
    }));
    return;
  }

  // Config y los módulos sin versión usan red primero para reflejar el commit actual.
  if(
    url.pathname==='/config.js'||
    esModulo
  ){
    event.respondWith(
      fetch(event.request)
        .then(response=>{
          if(response?.status===200){
            const copy=response.clone();
            caches.open(CACHE_NAME).then(cache=>cache.put(event.request,copy));
          }
          return response;
        })
        .catch(()=>caches.match(event.request,{ignoreSearch:true}))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request)
      .then(cached=>cached||fetch(event.request).then(response=>{
        if(response?.status===200){
          const copy=response.clone();
          caches.open(CACHE_NAME).then(cache=>cache.put(event.request,copy));
        }
        return response;
      }))
  );
});

/* Avisos con la app cerrada (avisos-push-v1.js).
   Chofer: con AuxiliOS a la vista suena la Campana de la app y la notificación va muda, para que no suenen las dos.
   Operador: si alguna pestaña contesta que ya avisa ella, el cartel va mudo, o no va si la pestaña está a la vista. */
const ventanasApp=()=>self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l.filter(v=>!v.url||/^\/(index\.html)?$/i.test(new URL(v.url).pathname)));
const yaAvisa=v=>new Promise(listo=>{
  const c=new MessageChannel(),t=setTimeout(()=>listo(false),700);
  c.port1.onmessage=e=>{clearTimeout(t);listo(e.data===true);};
  try{v.postMessage({tipo:'ya-avisas'},[c.port2]);}catch(_){clearTimeout(t);listo(false);}
});
self.addEventListener('push',event=>{
  let d={};
  try{d=event.data.json()||{};}catch(_){/* sin datos: aviso genérico */}
  event.waitUntil(ventanasApp().then(async ventanas=>{
    const operador=d.para==='operador';
    const avisan=operador?(await Promise.all(ventanas.map(yaAvisa))).some(Boolean):false;
    const aLaVista=ventanas.some(v=>v.visibilityState==='visible');
    if(avisan&&aLaVista)return;
    return self.registration.showNotification(d.titulo||'AuxiliOS',{
      body:d.texto||'Tenés novedades en tus servicios.',
      icon:'/assets/icons/icon-192.png',
      tag:d.id||'auxilios',renotify:true,
      ...(operador?{data:{servicio:d.servicio||''}}:{}),
      ...((operador?avisan:aLaVista)?{silent:true}:{vibrate:[250,120,250]})
    });
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const servicio=event.notification.data?.servicio||'';
  event.waitUntil(ventanasApp().then(async ventanas=>{
    const v=ventanas[0];
    if(!v)return self.clients.openWindow(servicio?'/?servicio='+encodeURIComponent(servicio):'/');
    v.postMessage({tipo:'abrir-servicios',servicio});
    return v.focus();
  }));
});
