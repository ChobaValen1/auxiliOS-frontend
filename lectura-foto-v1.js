/* Movimiento de la lectura de fotos del chofer (window.AuxLectura): la foto vuela de la cámara al
   formulario, se lee ahí mismo y el resultado aparece como el odómetro del tablero.
   Todo es visual: los datos siguen en los campos. Con movimiento reducido se muestra el final directo. */
(function (global) {
  'use strict';
  const doc = global.document, SALIDA = 'cubic-bezier(.16, 1, .3, 1)';
  const quieto = () => !!global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  /* ── Foto en el formulario ── */
  const urls = new WeakMap(); // elemento → { foto, url }
  function ponerFoto(el, foto) {
    const antes = urls.get(el);
    if (antes?.foto === foto) return;
    if (antes) { URL.revokeObjectURL(antes.url); urls.delete(el); }
    if (!foto) { el.style.backgroundImage = ''; return; }
    const url = URL.createObjectURL(foto);
    urls.set(el, { foto, url });
    el.style.backgroundImage = `url("${url}")`;
  }

  // La foto recién sacada va desde la cámara hasta su lugar en el formulario. destino puede ser una
  // función, si ese lugar se dibuja recién al recibir la foto.
  async function volar(foto, desde, destino) {
    if (!foto || !desde?.width || !destino || quieto()) return;
    const vuelo = doc.createElement('div');
    vuelo.className = 'lf-vuelo';
    ponerFoto(vuelo, foto);
    const caja = (r, radio) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: radio });
    Object.assign(vuelo.style, caja(desde, '0px'));
    doc.body.appendChild(vuelo);
    // El formulario se acomoda al recibir la foto: el lugar de llegada se mide después.
    await new Promise(ok => setTimeout(ok, 60));
    const lugar = typeof destino === 'function' ? destino() : destino, a = lugar?.getBoundingClientRect();
    if (!a?.width) { ponerFoto(vuelo, null); vuelo.remove(); return; }
    const anim = vuelo.animate([{ ...caja(desde, '0px'), opacity: 1 }, { ...caja(a, '12px'), opacity: 1, offset: .82 }, { ...caja(a, '12px'), opacity: 0 }], { duration: 520, easing: SALIDA, fill: 'both' });
    const fin = () => { ponerFoto(vuelo, null); vuelo.remove(); };
    anim.finished.then(fin, fin);
  }

  /* ── Odómetro del tablero ── */
  // Cifras que muestra cada tambor al girar de un valor al otro. Nunca más de una vuelta y pico.
  function recorrido(desde, hasta, lugar) {
    const base = 10 ** lugar, a = Math.floor(desde / base), b = Math.floor(hasta / base), total = Math.abs(b - a), signo = b < a ? -1 : 1;
    const pasos = total > 19 ? 10 + total % 10 : total;
    return Array.from({ length: pasos + 1 }, (_, i) => ((b - signo * (pasos - i)) % 10 + 10) % 10);
  }
  // numero: el elemento con el km leído, que sigue ahí para los lectores de pantalla.
  function tambores(numero, desde, hasta, alerta) {
    if (!numero || !Number.isFinite(hasta) || hasta < 0) return;
    let marco = numero.nextElementSibling;
    if (!marco?.classList.contains('lf-odo')) {
      marco = doc.createElement('div');
      marco.className = 'lf-odo'; marco.setAttribute('aria-hidden', 'true');
      numero.after(marco); numero.classList.add('lf-solo-lector');
    }
    const inicio = Number.isFinite(desde) && desde > 0 ? desde : hasta, cifras = Math.max(6, String(hasta).length, String(inicio).length);
    marco.classList.toggle('is-alerta', !!alerta);
    marco.innerHTML = Array.from({ length: cifras }, (_, i) => {
      const lugar = cifras - 1 - i, apagado = hasta < 10 ** lugar && lugar > 0;
      return `<span class="lf-tambor${apagado ? ' is-cero' : ''}${lugar === 3 ? ' is-miles' : ''}"><span class="lf-cinta">${recorrido(inicio, hasta, lugar).map(n => `<i>${n}</i>`).join('')}</span></span>`;
    }).join('');
    marco.querySelectorAll('.lf-cinta').forEach((cinta, i) => {
      const n = cinta.children.length, fin = `translateY(${-(n - 1) * 100 / n}%)`;
      cinta.style.transform = fin;
      if (n > 1 && !quieto()) cinta.animate([{ transform: 'translateY(0)' }, { transform: fin }], { duration: 850 + i * 110, delay: 120, easing: SALIDA, fill: 'backwards' });
    });
  }

  // En un teléfono chico la lectura puede quedar debajo del borde del formulario.
  function alaVista(modal) {
    const cuerpo = modal?.querySelector('.modal-body');
    if (cuerpo) setTimeout(() => cuerpo.scrollTo({ top: cuerpo.scrollHeight, behavior: quieto() ? 'auto' : 'smooth' }), 40);
  }

  /* ── Lectura del odómetro (inicio y cierre de jornada) ── */
  function odometro(pre, foto, leyendo) {
    const caja = doc.getElementById(pre + '-foto-box');
    if (!caja) return;
    let visor = caja.querySelector('.lf-visor');
    if (!visor) { visor = doc.createElement('div'); visor.className = 'lf-visor'; visor.setAttribute('aria-hidden', 'true'); caja.prepend(visor); }
    ponerFoto(visor, foto || null);
    caja.classList.toggle('tiene-foto', !!foto);
    caja.classList.toggle('is-leyendo', !!(foto && leyendo));
    const modal = caja.closest('.modal-backdrop');
    modal?.classList.toggle('con-lectura', !!foto);
    if (foto) alaVista(modal);
  }

  /* ── Lectura del ticket de combustible ── */
  const CAMPOS_TICKET = ['cb-litros', 'cb-precio', 'cb-km', 'cb-estacion', 'cb-fecha'];
  let antesDeLeer = null;
  function ticket(foto, leyendo) {
    const boton = doc.getElementById('cb-scan-btn'), icono = boton?.firstElementChild;
    if (!icono) return;
    ponerFoto(icono, foto || null);
    boton.classList.toggle('tiene-foto', !!foto);
    boton.classList.toggle('is-leyendo', !!(foto && leyendo));
    const valores = () => CAMPOS_TICKET.map(id => doc.getElementById(id)?.value || '');
    if (foto && leyendo) { antesDeLeer = antesDeLeer || valores(); return; }
    const antes = antesDeLeer; antesDeLeer = null;
    if (!foto || !antes) return;
    // Los campos que completó la lectura se marcan uno detrás de otro: son los que hay que revisar.
    valores().map((v, i) => v && v !== antes[i] ? doc.getElementById(CAMPOS_TICKET[i]) : null).filter(Boolean).forEach((campo, i) => {
      campo.style.setProperty('--lf-orden', i);
      campo.classList.remove('lf-llego'); void campo.offsetWidth; campo.classList.add('lf-llego');
      campo.addEventListener('animationend', () => campo.classList.remove('lf-llego'), { once: true });
    });
  }

  global.AuxLectura = { volar, tambores, odometro, ticket, recorrido };
})(window);
