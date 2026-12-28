/* AuxiliOS · Excel y PDF: pesan mucho y casi nunca hacen falta al entrar. Se bajan solas cuando la pantalla ya cargó. */
(function (global) {
  'use strict';
  const LISTA = [
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'
  ];
  let pedido = null;
  // De a una y en orden, para no competir con los datos de la pantalla. Si una falla, sigue con las demás.
  function cargar() {
    return pedido = pedido || LISTA.reduce((antes, src) => antes.then(() => new Promise(listo => {
      const s = document.createElement('script');
      s.src = src; s.async = true; s.onload = s.onerror = () => listo();
      document.head.append(s);
    })), Promise.resolve());
  }
  function cuandoHayaTiempo() {
    const ocio = global.requestIdleCallback || (f => setTimeout(f, 300));
    setTimeout(() => ocio(cargar, { timeout: 4000 }), 1500);
  }
  if (document.readyState === 'complete') cuandoHayaTiempo(); else global.addEventListener('load', cuandoHayaTiempo, { once: true });
  global.AuxLibrerias = { cargar };
})(window);
