/* Cámara dentro de AuxiliOS para la foto del ticket y la del odómetro (window.AuxCamara).
   Abrir la cámara del teléfono saca a la app de pantalla y, con poca memoria, Android la cierra y se
   pierde la foto. Acá la foto se saca sin salir de la app. Si no hay permiso o la cámara falla, se
   ofrecen la cámara del teléfono y la galería. */
(function (global) {
  'use strict';
  const ESPERA_MS = 12000; // sin respuesta de la cámara (o del permiso): se ofrecen las otras opciones
  const LADO_MAX = 2000;
  const ICONO_LUZ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 5 14h6l-1 8 8-12h-6l1-8Z"/></svg>';
  const ICONO_GALERIA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4"/></svg>';
  const ICONO_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  let abierta = null;

  function disponible() {
    return global.isSecureContext !== false && typeof global.navigator?.mediaDevices?.getUserMedia === 'function';
  }

  function motivo(error) {
    if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return 'AuxiliOS no tiene permiso para usar la cámara. Podés darle permiso en los ajustes del navegador o seguir con una de estas opciones:';
    if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return 'No encontramos una cámara en este teléfono. Seguí con una de estas opciones:';
    return 'No se pudo abrir la cámara. Seguí con una de estas opciones:';
  }

  // Devuelve el File de la foto, o null si se cerró. alTelefono y alGaleria se llaman dentro del toque
  // del chofer, porque el navegador sólo deja abrir el selector de archivos en respuesta a un toque.
  // forma: 'alto' (ticket) o 'ancho' (tablero, patente). pregunta: lo que se controla al revisar la foto. destino: elemento del formulario al que va la foto.
  function abrir({ titulo = 'Foto del ticket', guia = 'Que se vea el ticket entero y con luz', nombre = 'ticket.jpg', forma = 'alto', pregunta = '¿Se leen los números?', destino = null, alTelefono, alGaleria } = {}) {
    if (abierta) return abierta;
    const doc = global.document;
    abierta = new Promise(resolve => {
      const raiz = doc.createElement('div');
      raiz.className = 'tcam'; raiz.dataset.forma = forma;
      raiz.setAttribute('role', 'dialog');
      raiz.setAttribute('aria-modal', 'true');
      raiz.setAttribute('aria-label', titulo);
      raiz.innerHTML = `
        <div class="tcam-top"><strong></strong><button type="button" class="tcam-x" data-t="cerrar" aria-label="Cerrar la cámara">${ICONO_X}</button></div>
        <div class="tcam-vista"><video playsinline muted autoplay></video><img hidden><div class="tcam-marco" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="tcam-destello" aria-hidden="true"></div><p class="tcam-guia" role="status" aria-live="polite"></p></div>
        <div class="tcam-pie" data-modo="camara"><button type="button" class="tcam-sec" data-t="galeria">${ICONO_GALERIA}Galería</button><button type="button" class="tcam-foto" data-t="sacar" aria-label="Sacar la foto" disabled></button><button type="button" class="tcam-sec tcam-luz" data-t="luz" aria-pressed="false" hidden>${ICONO_LUZ}Luz</button></div>
        <div class="tcam-pie" data-modo="revisar" hidden><button type="button" class="btn btn-ghost" data-t="repetir">Repetir</button><button type="button" class="btn btn-primary" data-t="usar">Usar esta foto</button></div>
        <div class="tcam-pie tcam-otras" data-modo="error" hidden><button type="button" class="btn btn-primary" data-t="telefono">Usar la cámara del teléfono</button><button type="button" class="btn btn-ghost" data-t="galeria">Elegir una foto de la galería</button></div>`;
      const $ = sel => raiz.querySelector(sel);
      const video = $('video'), img = $('img'), aviso = $('.tcam-guia'), luz = $('.tcam-luz'), disparo = $('.tcam-foto');
      $('strong').textContent = titulo; img.alt = titulo;
      let stream = null, pedido = 0, foto = null, url = '', modo = 'camara', cerrada = false;

      const soltar = s => s?.getTracks().forEach(t => t.stop());
      function apagar() { pedido++; soltar(stream); stream = null; video.srcObject = null; disparo.disabled = true; luz.hidden = true; delete raiz.dataset.lista; delete raiz.dataset.saca; }
      function borrarFoto() { if (url) URL.revokeObjectURL(url); url = ''; foto = null; img.removeAttribute('src'); }
      function poner(nuevo, texto) {
        modo = nuevo;
        raiz.querySelectorAll('.tcam-pie').forEach(p => { p.hidden = p.dataset.modo !== modo; });
        video.hidden = modo !== 'camara'; img.hidden = modo !== 'revisar';
        aviso.textContent = texto; raiz.dataset.modo = modo;
      }

      async function encender() {
        apagar(); borrarFoto();
        const n = pedido;
        poner('camara', 'Abriendo la cámara…');
        let reloj;
        try {
          const camara = global.navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
          // Si responde tarde (ya se cerró o se eligió otra opción), se apaga en el momento.
          camara.then(s => { if (n !== pedido) soltar(s); }, () => {});
          const s = await Promise.race([camara, new Promise((_, no) => { reloj = setTimeout(() => no(new Error('sin respuesta')), ESPERA_MS); })]);
          if (n !== pedido) return;
          stream = s; video.srcObject = s;
          await video.play();
          if (n !== pedido) return;
          const pista = s.getVideoTracks()[0], puede = pista.getCapabilities?.() || {};
          pista.addEventListener('ended', () => { if (n === pedido && !doc.hidden) fallo(new Error('la cámara se cortó')); });
          if (puede.focusMode?.includes?.('continuous')) pista.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
          luz.hidden = !puede.torch; luz.setAttribute('aria-pressed', 'false');
          aviso.textContent = guia; disparo.disabled = false; raiz.dataset.lista = ''; disparo.focus({ preventScroll: true });
        } catch (error) { if (n === pedido) fallo(error); }
        finally { clearTimeout(reloj); }
      }
      function fallo(error) { console.warn('[Cámara]', error?.name || '', error?.message || error); apagar(); poner('error', motivo(error)); }

      async function sacar() {
        const w = video.videoWidth, h = video.videoHeight;
        if (!stream || !w || !h) return;
        const n = pedido, escala = Math.min(1, LADO_MAX / Math.max(w, h)), lienzo = doc.createElement('canvas');
        disparo.disabled = true; raiz.dataset.saca = '';
        const animado = new Promise(ok => setTimeout(ok, 260)); // se ve el disparo antes de pasar a revisar
        global.navigator.vibrate?.(15);
        lienzo.width = Math.round(w * escala); lienzo.height = Math.round(h * escala);
        lienzo.getContext('2d').drawImage(video, 0, 0, lienzo.width, lienzo.height);
        video.pause(); // queda congelada en lo que se sacó
        const blob = await new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', 0.92));
        lienzo.width = lienzo.height = 0; // libera la memoria ya
        await animado;
        if (n !== pedido) return;
        if (!blob) { fallo(new Error('no se pudo guardar la foto')); return; }
        apagar();
        foto = new File([blob], nombre, { type: 'image/jpeg' });
        url = URL.createObjectURL(foto); img.src = url;
        poner('revisar', pregunta);
        $('[data-t="usar"]').focus({ preventScroll: true });
      }

      async function alternarLuz() {
        const prender = luz.getAttribute('aria-pressed') !== 'true';
        try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: prender }] }); luz.setAttribute('aria-pressed', String(prender)); }
        catch (e) { luz.hidden = true; }
      }

      function cerrar(resultado, desdeAtras) {
        if (cerrada) return;
        cerrada = true;
        if (resultado) global.AuxLectura?.volar(resultado, img.getBoundingClientRect(), destino);
        apagar(); borrarFoto();
        doc.removeEventListener('visibilitychange', alVolver);
        doc.removeEventListener('keydown', alTeclear, true);
        global.removeEventListener('popstate', alAtras);
        raiz.remove(); abierta = null;
        if (!desdeAtras && global.history.state?.tcam) global.history.back();
        resolve(resultado || null);
      }
      // Al salir de la app se apaga la cámara; al volver se prende de nuevo. La foto sacada se conserva.
      const alVolver = () => { if (modo !== 'camara') return; if (doc.hidden) apagar(); else if (!stream) void encender(); };
      const alAtras = () => cerrar(null, true); // el botón Atrás del teléfono cierra la cámara, no la app
      const alTeclear = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrar(null); } };

      raiz.addEventListener('click', e => {
        const t = e.target.closest('[data-t]')?.dataset.t;
        if (t === 'cerrar') cerrar(null);
        else if (t === 'sacar') void sacar();
        else if (t === 'luz') void alternarLuz();
        else if (t === 'repetir') void encender();
        else if (t === 'usar') cerrar(foto);
        else if (t === 'telefono') { alTelefono?.(); cerrar(null); }
        else if (t === 'galeria') { alGaleria?.(); cerrar(null); }
      });
      doc.body.appendChild(raiz);
      global.history.pushState({ ...(global.history.state || {}), tcam: true }, '');
      global.addEventListener('popstate', alAtras);
      doc.addEventListener('visibilitychange', alVolver);
      doc.addEventListener('keydown', alTeclear, true);
      void encender();
    });
    return abierta;
  }

  global.AuxCamara = { disponible, abrir, motivo };
})(window);
