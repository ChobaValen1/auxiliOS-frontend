/* AuxiliOS · Pedidos entrantes · trae solo la hoja «Servicio Completo» de cada pedido nuevo de SOS.
   SOS muestra la hoja del pedido seleccionado, y la selección es una sola para todo el navegador. Por eso:
   · sólo lee cuando nadie usa SOS en esta computadora, y tapa sus pantallas mientras dura (segundos);
   · sólo manda lo mismo que el botón con el número del pedido: nunca asignar, cerrar ni desasignar;
   · al terminar deja seleccionado el pedido que estaba. Si no puede, recarga la pantalla para que muestre el que quedó. */
(function (global) {
  'use strict';
  const LISTA = '/Trafico.aspx', HOJA = '/Servicio.aspx', NUMERO = /^\d{12,16}$/;

  /* Lo que manda la página al tocar el número del pedido. null si el botón no es ese o funciona de otra manera. */
  function seleccion(doc, numero) {
    const b = [...doc.querySelectorAll('input[type=button]')].find(x => x.value.trim() === numero && NUMERO.test(numero));
    const m = b && String(b.getAttribute('onclick') || '').match(/__doPostBack\(\s*['"]([^'"]+)['"]\s*,\s*['"](Select\$\d{1,3})['"]\s*\)/);
    return m ? { objetivo: m[1], dato: m[2] } : null;
  }
  function cuerpo(doc, s) {
    const p = new URLSearchParams();
    for (const h of doc.querySelectorAll('input[type=hidden][name]')) p.set(h.name, h.value);
    p.set('__EVENTTARGET', s.objetivo); p.set('__EVENTARGUMENT', s.dato);
    return p.toString();
  }

  /* pedir(url, cuerpo) → documento. Devuelve lo leído y si la selección quedó como estaba. */
  async function traer(numeros, { pedir, P }) {
    const leidos = [];
    let doc = await pedir(LISTA), motivo = '';
    if (!P.leerGrilla(doc)) return { leidos, restaurado: true, motivo: 'sin sesión' };
    const elegido = d => (P.leerDetalle(d) || {}).numero || '', antes = elegido(doc);
    let actual = antes;
    try {
      for (const n of numeros) {
        if (actual !== n) {
          const s = seleccion(doc, n);
          if (!s) { motivo = 'no se reconoce el botón del pedido'; continue; }
          actual = '?';
          const sig = await pedir(LISTA, cuerpo(doc, s));
          if (!P.leerGrilla(sig)) { motivo = 'sin sesión'; break; }
          doc = sig; actual = elegido(doc);
          if (actual !== n) { motivo = 'SOS no seleccionó el pedido'; continue; }
          leidos.push(P.leerDetalle(doc));
        }
        const hoja = P.leerCompleto(await pedir(HOJA));
        if (hoja && hoja.numero === n) leidos.push(hoja); else motivo = 'la hoja no es de este pedido';
      }
    } catch (e) { motivo = 'sin conexión'; }
    if (actual === antes || !antes) return { leidos, restaurado: true, motivo };
    for (let i = 0; i < 2; i++) {
      try {
        const base = await pedir(LISTA), s = seleccion(base, antes);
        if (elegido(base) === antes) return { leidos, restaurado: true, motivo };
        if (s && elegido(await pedir(LISTA, cuerpo(base, s))) === antes) return { leidos, restaurado: true, motivo };
      } catch (e) { /* se reintenta */ }
    }
    return { leidos, restaurado: false, motivo };
  }

  const api = { seleccion, cuerpo, traer };
  global.AuxSosCompleto = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
