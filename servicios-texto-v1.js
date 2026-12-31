/* Texto prolijo para mostrar: «RENAULT KANGOO», «ecosport» y «peugeot PARTNER» se leen igual.
   Sólo cambia cómo se ve; lo guardado, lo que se busca y lo que se exporta queda como está. */
(function (global) {
  'use strict';
  const MENORES = new Set(['de', 'del', 'y', 'e', 'a', 'al', 'en', 'con', 'por', 'entre', 'esq', 'km']);
  /* «Av. de la Plata», pero «Villa La Angostura» y «Tolosa, La Plata». */
  const ARTICULOS = new Set(['la', 'las', 'los', 'el']);
  /* Siglas de marcas, versiones y direcciones que van siempre en mayúscula. */
  const SIGLAS = new Set(['BMW', 'VW', 'GM', 'MG', 'JAC', 'DS', 'BYD', 'GWM', 'KTM', 'RAM', 'GNC', 'SUV', 'GTI', 'GTS', 'TDI', 'CABA', 'RN', 'RP', 'YPF', 'ACA', 'DNI', 'CUIT', 'SA', 'SRL', 'UML', 'CR', 'HR', 'CX', 'RS', 'XR', 'YBR']);
  const ROMANO = /^(ii|iii|iv|vi|vii|viii|ix|xi|xii|xiii|xiv|xv|xvi|xx|xxi|xxiii|xxv)$/i;
  const mayuscula = v => v.charAt(0).toLocaleUpperCase('es') + v.slice(1).toLocaleLowerCase('es');

  function parte(t, primera, anterior) {
    const pelado = t.replace(/[^\p{L}\p{N}]/gu, '');
    if (!pelado) return t;
    if (/^\d+x\d+$/i.test(pelado)) return t.toLowerCase();             // 4x4
    if (/^\d+(ro|ra|do|da|er|to|ta|mo|ma|vo|va|no|na)$/i.test(pelado)) return t.toLowerCase(); // 1ro
    if (/\d/.test(pelado)) return /\p{L}{4,}/u.test(pelado) ? mayuscula(t) : t.toLocaleUpperCase('es'); // S10, C4, B1900
    if (SIGLAS.has(pelado.toUpperCase()) || ROMANO.test(pelado)) return t.toLocaleUpperCase('es');
    // Ya viene escrito con mayúsculas y minúsculas («McDonald», «La Plata»): se respeta.
    if (pelado !== pelado.toLocaleUpperCase('es') && pelado !== pelado.toLocaleLowerCase('es')) return t;
    const minuscula = pelado.toLowerCase();
    if (!primera && (MENORES.has(minuscula) || ARTICULOS.has(minuscula) && MENORES.has(anterior))) return t.toLowerCase();
    return t.replace(/^([^\p{L}\p{N}]*)(.*)$/u, (_, antes, resto) => antes + mayuscula(resto));
  }

  function toTitleCase(texto) {
    const limpio = String(texto == null ? '' : texto).replace(/\s+/g, ' ').trim();
    if (!limpio) return '';
    let primera = true, anterior = '';
    return limpio.split(' ').map(palabra => {
      if (/^s\/n\.?$/i.test(palabra) || /^e\/$/i.test(palabra)) { primera = false; return palabra.toLowerCase(); }
      const salida = palabra.split(/([-/])/).map(x => (/^[-/]$/.test(x) || !x ? x : parte(x, primera, anterior))).join('');
      anterior = palabra.toLowerCase();
      primera = /[,:·]$/.test(palabra);
      return salida;
    }).join(' ');
  }

  const api = { toTitleCase };
  global.AuxTexto = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
