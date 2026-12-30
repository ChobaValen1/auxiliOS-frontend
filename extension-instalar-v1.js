/* AuxiliOS · Instalar la extensión de Chrome que trae los pedidos de los portales.
   El botón de arriba aparece sólo si falta o quedó vieja; en el menú del usuario está siempre.
   La versión la dice la propia extensión (auxilios-puente.js). VERSION tiene que ser la del manifest: lo revisa un test. */
(function (global) {
  'use strict';
  const VERSION = '0.9.2', ZIP = '/descargas/auxilios-extension.zip';
  const PORTALES = [
    ['SOS', 'https://traficoweb.redsos.com.ar/Trafico.aspx', 'Dejá abierta la pantalla de Tráfico.'],
    ['Cardinal', 'https://portal.dosalinfinito.com.ar/', 'Dejá abierto el Asignador.'],
    ['IKE', 'https://providers.nexus-365.com/services', 'Dejá abiertos los Servicios viales en una pestaña aparte.'],
    ['24siete', 'https://24siete.claimservices.com.ar/asistencias/prestador', 'Dejá abiertas las Asistencias.'],
    ['Wayla', 'https://empresas.wayla.net/trips', 'Dejá abiertas las Asistencias en curso.']
  ];
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const rol = () => (global.OperatorServices && global.OperatorServices.role ? global.OperatorServices.role() : '');
  /* undefined = todavía no contestó; '' = hay una anterior a la 0.6.0, que no dice su versión. */
  let instalada, listo = false;

  function comparar(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  }
  const estado = v => (v === undefined ? 'falta' : !v || comparar(v, VERSION) < 0 ? 'vieja' : 'lista');
  /* Chrome, Edge y otros de la misma familia, en computadora. En el celular no hay extensiones. */
  const sirve = ua => /Chrome\//.test(ua) && !/Android|Mobile|iPhone|iPad/.test(ua);

  function pintar() {
    if (typeof document === 'undefined') return;
    const puede = ['administracion', 'operador'].includes(rol()) && sirve(navigator.userAgent) && matchMedia('(min-width: 721px)').matches, e = estado(instalada);
    let b = document.getElementById('ext-boton');
    const barra = document.querySelector('.topbar-right');
    if (puede && listo && e !== 'lista' && barra) {
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'ext-boton'; b.addEventListener('click', abrir); barra.prepend(b); }
      const html = `${ico('download')}<span>${e === 'vieja' ? 'Actualizar extensión' : 'Instalar extensión'}</span>`;
      if (b.__html !== html) { b.innerHTML = html; b.__html = html; }
    } else if (b) b.remove();
    const pie = document.querySelector('#nav-avatar-popup .nav-avatar-popup-logout');
    let m = document.getElementById('ext-menu');
    if (puede && pie) {
      if (!m) { m = document.createElement('button'); m.type = 'button'; m.id = 'ext-menu'; m.className = 'ext-menu'; m.addEventListener('click', () => { document.getElementById('nav-avatar-popup').classList.remove('open'); abrir(); }); pie.before(m); }
      const t = e === 'lista' ? 'Extensión de Chrome' : e === 'vieja' ? 'Actualizar extensión' : 'Instalar extensión';
      if (m.textContent !== t) m.textContent = t;
    } else if (m) m.remove();
    const d = document.getElementById('ext-dialogo');
    if (d && d.open && d.dataset.estado !== e) cuerpo(d, e);
  }

  function cuerpo(d, e) {
    d.dataset.estado = e;
    const titulo = { falta: 'Instalar la extensión', vieja: 'Actualizar la extensión', lista: 'Extensión instalada' }[e];
    const pasos = {
      falta: [
        `<b>Descargá la extensión.</b><a class="ext-principal" href="${ZIP}" download="auxilios-extension.zip">${ico('download')}Descargar</a>`,
        '<b>Descomprimila.</b> En Descargas, clic derecho sobre el archivo y «Extraer todo». Guardá la carpeta donde no la vayas a borrar, por ejemplo en Documentos.',
        `<b>Abrí las extensiones de Chrome.</b> Copiá esta dirección y pegala arriba, donde se escriben las páginas.<button type="button" class="ext-copiar" data-ext="copiar">${ico('copy')}<code>chrome://extensions</code></button>`,
        '<b>Encendé «Modo de desarrollador»,</b> arriba a la derecha.',
        '<b>Tocá «Cargar descomprimida»</b> y elegí la carpeta.',
        '<b>Volvé acá y apretá F5.</b> Si quedó bien, este botón desaparece.'
      ],
      vieja: [
        `<b>Descargá la versión nueva.</b><a class="ext-principal" href="${ZIP}" download="auxilios-extension.zip">${ico('download')}Descargar</a>`,
        '<b>Descomprimila y reemplazá los archivos</b> en la misma carpeta que elegiste la primera vez.',
        `<b>Abrí las extensiones de Chrome.</b> Copiá esta dirección y pegala arriba.<button type="button" class="ext-copiar" data-ext="copiar">${ico('copy')}<code>chrome://extensions</code></button>`,
        '<b>Tocá la flecha circular</b> de «AuxiliOS · Pedidos entrantes».',
        '<b>Apretá F5</b> acá y en los portales que tengas abiertos.'
      ], lista: []
    }[e];
    const nota = e === 'lista' ? `Tenés la versión ${VERSION}, la última. Los pedidos entran mientras estos portales estén abiertos y con la sesión iniciada:` : 'Trae solos los pedidos de los portales a la tabla de Servicios. Se instala una vez en cada computadora.';
    d.innerHTML = `<header><h2 id="ext-titulo">${titulo}</h2><button type="button" class="ext-cerrar" data-ext="cerrar" aria-label="Cerrar">${ico('x')}</button></header>
      <p>${nota}</p>${pasos.length ? `<ol>${pasos.map(p => `<li><div>${p}</div></li>`).join('')}</ol>` : `<ul>${PORTALES.map(([n, u, q]) => `<li><a href="${u}" target="_blank" rel="noopener">${n}</a><span>${q}</span></li>`).join('')}</ul>`}`;
  }
  function abrir() {
    let d = document.getElementById('ext-dialogo');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'ext-dialogo'; d.setAttribute('aria-labelledby', 'ext-titulo'); document.body.append(d);
      d.addEventListener('click', ev => {
        const b = ev.target.closest('[data-ext]');
        if (ev.target === d || (b && b.dataset.ext === 'cerrar')) return d.close();
        if (b && b.dataset.ext === 'copiar') navigator.clipboard.writeText('chrome://extensions').then(() => { b.classList.add('is-copiado'); if (global.toast) global.toast('Dirección copiada', 'success'); }).catch(() => {});
      });
    }
    cuerpo(d, estado(instalada));
    if (!d.open) d.showModal();
  }

  function iniciar() {
    global.addEventListener('message', ev => {
      if (ev.source !== global || ev.origin !== location.origin || !ev.data || ev.data.canal !== 'auxilios-pedidos') return;
      if (ev.data.tipo === 'version') instalada = String(ev.data.version || '');
      else if (instalada === undefined && (ev.data.tipo === 'hola' || ev.data.tipo === 'pedidos')) instalada = '';
      else return;
      pintar();
    });
    global.postMessage({ canal: 'auxilios-pedidos', tipo: 'version?' }, location.origin);
    // Se le da tiempo a contestar antes de decir que falta. El rol llega después de iniciar sesión.
    setTimeout(() => { listo = true; pintar(); }, 2500);
    setInterval(pintar, 3000);
  }

  const api = { VERSION, ZIP, PORTALES, estado, comparar, sirve, abrir };
  global.AuxExtension = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
