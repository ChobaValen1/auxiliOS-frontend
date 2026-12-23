/* Foto del odómetro al iniciar y finalizar la jornada (window.AuxJornadaFoto).
   El chofer la saca con la cámara de la app (ticket-camera-v1.js) para no salir de AuxiliOS. Lo cargado
   queda como borrador en el teléfono: si Android cierra la app, el formulario se vuelve a abrir solo. */
(function (global) {
  'use strict';
  const CLAVE = 'auxilios.jornada.borrador.v1', CLAVE_FOTO = 'jornada_borrador_foto', VIGENCIA_MS = 60 * 60 * 1000;
  const FORMULARIOS = {
    inicio: { modal: 'modal-nueva-jornada', pre: 'nj', km: 'nj-km-inicio', momento: 'inicial' },
    cierre: { modal: 'modal-cerrar-jornada', pre: 'cj', km: 'cj-km-final', momento: 'final' },
  };
  let clave = null, leyendo = false, delTelefono = false;

  const $ = id => document.getElementById(id);
  const abierto = ctx => !!$(FORMULARIOS[ctx].modal)?.classList.contains('open');
  const esChofer = () => PERFIL_USUARIO?.roles?.name === 'chofer';
  const contextoAbierto = () => Object.keys(FORMULARIOS).find(abierto) || null;

  function leerBorrador() {
    try {
      const b = JSON.parse(localStorage.getItem(CLAVE) || 'null');
      if (!b) return null;
      if (!FORMULARIOS[b.ctx] || Date.now() - b.at >= VIGENCIA_MS || b.user !== (USUARIO_ACTUAL?.id || null)) { borrar(); return null; }
      return b;
    } catch (e) { return null; }
  }

  // foto: la recién elegida. esperando: true mientras el chofer está en la cámara o la galería del teléfono.
  function guardar(ctx, { foto = null, esperando = false } = {}) {
    if (!esChofer() || !abierto(ctx)) return;
    const f = FORMULARIOS[ctx], inicio = ctx === 'inicio', camion = inicio ? jornadaSeleccionada : jornadaParaCerrar;
    if (!camion) return;
    clave = clave || String(Date.now());
    const actual = inicio ? fotoKmInicio : fotoKmFinal;
    try {
      localStorage.setItem(CLAVE, JSON.stringify({
        ctx, clave, at: Date.now(), user: USUARIO_ACTUAL?.id || null, leyendo, esperando,
        camion: inicio ? camion : null, jornada: inicio ? null : camion,
        km: $(f.km)?.value || '', horas: $(f.pre + '-horas')?.value || '',
        foto: !!(foto || actual), fotoUrl: typeof actual === 'string' ? actual : null,
        kmIa: inicio ? kmIaInicio : kmIaFinal, kmOrigen: inicio ? kmOrigenInicio : kmOrigenFinal,
        horasIa: inicio ? horasIaInicio : horasIaFinal, horasOrigen: inicio ? horasOrigenInicio : horasOrigenFinal,
        excepcion: inicio ? false : kmExcepcion,
      }));
    } catch (e) { /* sin espacio: se sigue sin borrador */ }
    if (foto && typeof obCacheSet === 'function') void obCacheSet(CLAVE_FOTO, { clave, foto });
  }

  // La llama closeModal: el formulario se cierra al guardar o con la X, y ahí el borrador ya no sirve.
  function borrar() {
    clave = null; leyendo = false;
    Object.values(FORMULARIOS).forEach(f => global.AuxLectura?.odometro(f.pre, null));
    try { localStorage.removeItem(CLAVE); } catch (e) { /* no crítico */ }
    if (typeof obCacheSet === 'function') void obCacheSet(CLAVE_FOTO, null);
  }
  function alCerrar(modal) { if (Object.values(FORMULARIOS).some(f => f.modal === modal)) borrar(); }

  // Llega del selector de archivos o de la cámara de la app; la lectura es la de siempre.
  async function leer(event, ctx) {
    const foto = event.target.files[0];
    if (!foto) return;
    if (ctx === 'inicio' && !jornadaSeleccionada) return procesarFotoConIA(event, ctx); // avisa que falta el camión
    leyendo = true;
    guardar(ctx, { foto });
    const mia = clave, { pre, km } = FORMULARIOS[ctx];
    global.AuxLectura?.odometro(pre, foto, true);
    try { await procesarFotoConIA(event, ctx); }
    finally {
      if (mia === clave) {
        leyendo = false; guardar(ctx);
        global.AuxLectura?.odometro(pre, foto, false);
        const leido = parseInt($(km)?.value), antes = parseInt(ctx === 'inicio' ? jornadaSeleccionada?.current_km : jornadaParaCerrar?.km_inicio);
        if ($(pre + '-km-result')?.style.display === 'block') {
          $(pre + '-foto-status').textContent = 'Foto guardada'; // si no, el estado seguía en «Leyendo el tablero…»
          global.AuxLectura?.tambores($(pre + '-km-number'), antes, leido, leido < antes);
        }
      }
    }
  }

  // Toque en «Tomar o subir foto». Fuera de la app de los choferes sigue el selector de archivos.
  function tocar(event, ctx) {
    const input = event.currentTarget;
    if (delTelefono || !esChofer() || !global.AuxCamara?.disponible()) { guardar(ctx, { esperando: true }); return; }
    event.preventDefault();
    if (leyendo) return;
    if (ctx === 'inicio' && !jornadaSeleccionada) { toast('Primero seleccioná un camión de la lista.', 'error'); return; }
    const elegir = camara => {
      if (camara) input.setAttribute('capture', 'environment'); else input.removeAttribute('capture');
      delTelefono = true;
      try { input.click(); } finally { delTelefono = false; }
    };
    void (async () => {
      const foto = await global.AuxCamara.abrir({
        titulo: 'Odómetro ' + FORMULARIOS[ctx].momento, guia: 'Que se vea el kilometraje completo', nombre: 'odometro.jpg',
        forma: 'ancho', destino: $(FORMULARIOS[ctx].pre + '-foto-box'),
        alTelefono: () => elegir(true), alGaleria: () => elegir(false),
      });
      if (foto && abierto(ctx)) await leer({ target: { files: [foto], value: '' } }, ctx);
    })();
  }

  function avisar(pre, texto) {
    const hint = $(pre + '-foto-hint');
    if (hint) hint.textContent = texto;
  }

  async function aplicar(b) {
    const f = FORMULARIOS[b.ctx], inicio = b.ctx === 'inicio';
    clave = b.clave;
    const guardada = b.foto && typeof obCacheGet === 'function' ? (await obCacheGet(CLAVE_FOTO))?.data : null;
    if (clave !== b.clave || !abierto(b.ctx) || leyendo) return; // el chofer ya siguió por su cuenta
    const archivo = guardada?.clave === b.clave ? guardada.foto : null;
    if (b.leyendo && archivo) { // la app se cerró mientras leía: se lee de nuevo
      toast('Recuperamos la foto del odómetro. La estamos leyendo.', 'info');
      await leer({ target: { files: [archivo], value: '' } }, b.ctx);
      return;
    }
    const foto = b.fotoUrl || archivo;
    if (!foto) {
      avisar(f.pre, b.esperando
        ? 'El teléfono cerró la app y la foto no llegó. Tocá de nuevo para sacarla.'
        : 'La app se reinició. Falta la foto del odómetro.');
      guardar(b.ctx);
      return;
    }
    const origen = b.kmOrigen || 'manual_ia_fallo';
    if (inicio) { fotoKmInicio = foto; kmIaInicio = b.kmIa; kmOrigenInicio = origen; horasIaInicio = b.horasIa; horasOrigenInicio = b.horasOrigen || origen; }
    else { fotoKmFinal = foto; kmIaFinal = b.kmIa; kmOrigenFinal = origen; horasIaFinal = b.horasIa; horasOrigenFinal = b.horasOrigen || origen; }
    $(f.km).value = b.km || '';
    $(f.pre + '-km-manual-area').style.display = 'block';
    if (inicio) onKmManualInicioInput();
    else {
      kmExcepcion = !!b.excepcion;
      $('cj-excepcion-check').checked = kmExcepcion;
      onKmManualInput();
    }
    const horas = $(f.pre + '-horas');
    if (horas && b.horas) { horas.value = b.horas; onHorasInput(f.pre); }
    const estado = $(f.pre + '-foto-status');
    if (estado) estado.textContent = 'Foto guardada. Tocá para cambiarla';
    if (archivo) global.AuxLectura?.odometro(f.pre, archivo, false);
    avisar(f.pre, 'La app se reinició, pero recuperamos la foto y lo que habías cargado. Revisá los kilómetros y seguí.');
    guardar(b.ctx);
  }

  async function retomarCierre(b) {
    const id = await _resolverLogIdLocal(b.jornada?.log_id); // abierta sin señal y ya sincronizada: id nuevo
    const abiertas = [_jornadaActivaLocal, ...(_jornadasAbiertasCache || [])];
    if (id == null || !abiertas.some(j => j?.log_id != null && String(j.log_id) === String(id))) { borrar(); return; } // ya se cerró
    goTo('registro');
    abrirModalCerrarJornada({ ...b.jornada, log_id: id });
    await aplicar(b);
  }

  async function retomarInicio(b) {
    if (_jornadaActivaLocal?.log_id) { borrar(); return; } // llegó a iniciarse
    const camion = (_selCamionData || []).find(c => Number(c.truck_id) === Number(b.camion?.truck_id));
    if (!camion || camion.has_open_journey) return; // sin señal o tomado por otro: elige camión como siempre
    _camionSelTmp = camion;
    await confirmarSeleccionCamion();
    if (document.querySelector('.modal-backdrop.open')) return;
    goTo('registro');
    await abrirModalNuevaJornada();
    if (abierto('inicio') && Number(jornadaSeleccionada?.truck_id) === Number(camion.truck_id)) await aplicar(b);
  }

  // La llama inicializarApp() (supabase.js). Se retoma un solo formulario: el último que se usó.
  async function retomar() {
    const b = leerBorrador(), carga = _fuelBorradorLeer();
    if (!b || (carga && carga.at > b.at)) return fuelRetomarBorrador();
    if (document.querySelector('.modal-backdrop.open')) return;
    await (b.ctx === 'cierre' ? retomarCierre(b) : retomarInicio(b));
  }

  ['click', 'input'].forEach(tipo => document.addEventListener(tipo, e => {
    const ctx = contextoAbierto();
    if (!ctx || !e.target?.closest?.('#' + FORMULARIOS[ctx].modal)) return;
    if (tipo === 'click' && e.target.closest('.dkm-photo-label')) return; // lo guarda tocar()
    guardar(ctx);
  }));

  global.AuxJornadaFoto = { tocar, leer, retomar, alCerrar };
})(window);
