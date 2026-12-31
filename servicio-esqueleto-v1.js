/* AuxiliOS · La ficha del servicio en bloques vacíos mientras llega la información: misma disposición que el formulario real,
   para que al aparecer los datos nada cambie de lugar. La usan «Cargar» y la apertura de un servicio. */
(function (global) {
  'use strict';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const campos = n => `<div class="sk-fila">${'<div class="sk-campo"><i class="sk-b sk-rotulo"></i><i class="sk-b sk-caja"></i></div>'.repeat(n)}</div>`;
  const tarjeta = html => `<div class="sk-tarjeta">${html}</div>`;
  const lugar = tarjeta('<i class="sk-b sk-titulo"></i><i class="sk-b sk-caja"></i>');
  const cuerpo = `<div class="sk-columnas" aria-hidden="true"><div>${campos(3)}${campos(3)}${tarjeta(campos(2) + campos(1) + campos(3) + campos(2))}${tarjeta('<i class="sk-b sk-titulo"></i>')}</div>`
    + `<div>${lugar}${lugar}${tarjeta('<i class="sk-b sk-titulo"></i>' + campos(3) + campos(3))}${tarjeta('<i class="sk-b sk-titulo"></i>' + campos(3))}${tarjeta('<i class="sk-b sk-titulo"></i><i class="sk-b sk-caja"></i>')}</div>`
    + `<div>${tarjeta('<i class="sk-b sk-titulo"></i>')}${tarjeta('<i class="sk-b sk-titulo"></i>' + campos(3) + '<i class="sk-b sk-caja"></i>')}</div></div>`;

  /* { titulo, detalle, paso, cancelar }. Devuelve paso(texto) y cerrar(). Sin cancelar, Escape no hace nada: dura un instante. */
  function poner({ titulo, detalle, paso, cancelar }) {
    const viejo = document.getElementById('servicio-esqueleto');
    if (viejo) viejo.remove();
    const d = document.createElement('div'), foco = document.activeElement;
    d.id = 'servicio-esqueleto'; d.tabIndex = -1;
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-busy', 'true'); d.setAttribute('aria-labelledby', 'sk-t');
    d.innerHTML = `<header><div><span>${esc(detalle)}</span><h2 id="sk-t">${esc(titulo)}</h2></div>${cancelar ? '<button type="button">Cancelar</button>' : ''}</header>${cuerpo}<footer><span role="status">${esc(paso)}</span></footer>`;
    d.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if (ev.key === 'Tab') { ev.preventDefault(); const b = d.querySelector('button'); if (b) b.focus(); }
      if (ev.key === 'Escape') { ev.preventDefault(); if (cancelar) cancelar(); }
    });
    if (cancelar) d.querySelector('button').addEventListener('click', cancelar);
    document.body.append(d);
    let abierto = true;
    // El foco obliga a medir la pantalla: va en el cuadro que igual la va a dibujar.
    requestAnimationFrame(() => { if (abierto) d.focus({ preventScroll: true }); });
    return {
      paso: t => { const s = d.querySelector('footer span'); if (s.textContent !== t) s.textContent = t; },
      cerrar: volver => {
        if (!abierto) return;
        abierto = false; d.inert = true; d.classList.add('se-va'); setTimeout(() => d.remove(), 180);
        if (volver && foco && foco.isConnected) foco.focus({ preventScroll: true });
      }
    };
  }
  global.AuxServicioEsqueleto = { poner };
})(window);
