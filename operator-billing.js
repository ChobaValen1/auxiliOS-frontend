/* AuxiliOS · Facturación · mesa administrativa canónica */
(() => {
  'use strict';

  const B = window.OperatorBilling = window.OperatorBilling || {};
  const S = B.S = {
    rows: [],
    tollRows: [],
    tollTotal: 0,
    filters: { companies: [], periods: [] },
    tab: 'services',
    search: '',
    company: '',
    period: '',
    periodSel: { mode: 'all' },
    limit: 100,
    base: '',
    serviceType: '',
    allRows: [],
    allTollRows: [],
    selected: new Set(),
    selectedTolls: new Set(),
    // Excedentes que cobra la Prestadora: se seleccionan por servicio (una línea de factura por servicio).
    selectedExcesses: new Set(),
    extraCollector: 'all',
    loading: false,
    detail: null,
    detailLoading: false,
    rowAction: null,
    invoiceOpen: false,
    invoiceForm: null,
    invoiceBusy: false,
    searchTimer: null
  };

  const norm = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  const profile = () => typeof PERFIL_USUARIO !== 'undefined'
    ? PERFIL_USUARIO
    : (window.PERFIL_USUARIO || {});
  const role = () => norm(
    profile()?.roles?.name || profile()?.role?.name || profile()?.role || profile()?.role_name || ''
  );
  const canRead = () => ['administracion', 'facturacion', 'supervision'].includes(role());
  const canInvoice = () => ['administracion', 'facturacion'].includes(role());
  const canCorrect = () => role() === 'administracion';
  const canRevert = () => ['administracion', 'facturacion'].includes(role());
  const db = () => typeof _db !== 'undefined' ? _db : null;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const notify = (message, type = 'info') => typeof window.toast === 'function'
    ? window.toast(message, type)
    : console[type === 'error' ? 'error' : 'log'](message);
  /* Anular y revertir son acciones con consecuencias contables: se confirman
     con el mismo cuadro que el resto de AuxiliOS, no con un toast en la
     esquina. Si sigma.js no está cargado cae al toast, que es lo que había. */
  const confirmar = (titulo, detalle) => typeof window.operationFeedback === 'function'
    ? window.operationFeedback(titulo, detalle, 'success', 2400)
    : notify(titulo, 'success');
  const ico = name => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${name}"/></svg>`;
  const money = (value, currency = 'ARS') => new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: currency || 'ARS', maximumFractionDigits: 2
  }).format(num(value));

  function dateParts(value) {
    if (!value) return { day: '—', time: '—' };
    const parts = new Intl.DateTimeFormat('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(value));
    const get = type => parts.find(part => part.type === type)?.value || '';
    return { day: `${get('day')}/${get('month')}/${get('year')}`, time: `${get('hour')}:${get('minute')}` };
  }

  const date = value => value ? new Date(value).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit'
  }) : '—';

  function todayLocalDate() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const get = type => parts.find(part => part.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  }

  function periodLabel(value) {
    if (!value) return 'Todos los períodos';
    const [year, month] = value.split('-').map(Number);
    if (!year || !month) return value;
    return new Intl.DateTimeFormat('es-AR', {
      month: 'long', year: 'numeric', timeZone: 'UTC'
    }).format(new Date(Date.UTC(year, month - 1, 1))).replace(/^./, x => x.toUpperCase());
  }

  function periodBounds(value) {
    if (!value) return { start: null, end: null };
    const [year, month] = value.split('-').map(Number);
    if (!year || !month) return { start: null, end: null };
    const pad = number => String(number).padStart(2, '0');
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return { start: `${year}-${pad(month)}-01`, end: `${year}-${pad(month)}-${pad(lastDay)}` };
  }

  function injectAssets() {
    if (document.getElementById('auxilios-operator-billing-css')) return;
    const link = document.createElement('link');
    link.id = 'auxilios-operator-billing-css';
    link.rel = 'stylesheet';
    link.href = '/operator-billing.css';
    document.head.appendChild(link);
  }

  function ensureShell() {
    injectAssets();
    let screen = document.getElementById('screen-facturacion');
    if (!screen) {
      const content = document.querySelector('.content');
      if (!content) return null;
      screen = document.createElement('div');
      screen.id = 'screen-facturacion';
      screen.className = 'screen ob-screen';
      content.appendChild(screen);
    }

    let nav = document.getElementById('nav-facturacion');
    if (!nav) {
      const sidenav = document.querySelector('.sidenav');
      const bottom = sidenav?.querySelector('.nav-bottom');
      if (sidenav && bottom) {
        nav = document.createElement('div');
        nav.id = 'nav-facturacion';
        nav.className = 'nav-item';
        nav.innerHTML = '<span class="nav-icon">$</span><span class="nav-label">Facturación</span>';
        nav.addEventListener('click', open);
        sidenav.insertBefore(nav, bottom);
      }
    }
    if (nav) nav.style.display = canRead() ? '' : 'none';

    if (!screen.dataset.boundOb) {
      screen.dataset.boundOb = '1';
      screen.addEventListener('click', onClick);
      screen.addEventListener('input', onInput);
      screen.addEventListener('change', onChange);
    }
    return screen;
  }

  function setTopbar() {
    const title = document.getElementById('topbar-title');
    const sub = document.getElementById('topbar-sub');
    if (title) title.textContent = 'Facturación';
    if (sub) sub.textContent = 'Servicios y peajes disponibles para facturar';
  }

  function open() {
    if (!canRead()) return notify('Sin permiso para Facturación', 'error');
    const screen = ensureShell();
    if (!screen) return;
    window.dispatchEvent(new CustomEvent('auxilios:navigation-changed', { detail: { screen: 'facturacion' } }));
    document.querySelectorAll('.screen').forEach(node => node.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(node => node.classList.remove('active'));
    screen.classList.add('active');
    document.getElementById('nav-facturacion')?.classList.add('active');
    setTopbar();
    render();
    load();
  }

  function clearSelection() {
    S.selected.clear();
    S.selectedTolls.clear();
    S.selectedExcesses.clear();
  }

  /* ── Excedentes que cobra la Prestadora ──
     Cada fila de Adicionales es un excedente; para facturar se agrupan por servicio,
     igual que la línea de factura que arma la base. */
  const isProviderExcess = row => row.collector_agent === 'provider';
  const excessInvoiceable = row => isProviderExcess(row) && row.invoiceable === true;
  function excessGroups(rows = S.extraRows || []) {
    const groups = new Map();
    for (const row of rows) {
      if (!excessInvoiceable(row)) continue;
      const id = String(row.service_id);
      const g = groups.get(id) || { service_id: id, company_id: row.company_id, company_name: row.company_name, currency: row.currency || 'ARS', rows: [], total: 0, first: row };
      g.rows.push(row);
      g.total += num(row.total_amount);
      groups.set(id, g);
    }
    return groups;
  }
  const selectedExcessGroups = () => [...excessGroups().values()].filter(g => S.selectedExcesses.has(g.service_id));

  const selectedRows = () => S.rows.filter(row => S.selected.has(String(row.service_id)));
  const selectedTollRows = () => S.tollRows.filter(row => S.selectedTolls.has(String(row.service_toll_id)));
  const selectedCount = () => S.selected.size + S.selectedTolls.size + S.selectedExcesses.size;

  function selectedCompanies() {
    return new Map([
      ...selectedRows().map(row => [String(row.company_id), row.company_name || 'Prestadora']),
      ...selectedTollRows().map(row => [String(row.company_id), row.company_name || 'Prestadora']),
      ...selectedExcessGroups().map(g => [String(g.company_id), g.company_name || 'Prestadora'])
    ]);
  }

  function selectedCurrencies() {
    return new Set([
      ...selectedRows().map(row => String(row.currency || 'ARS')),
      ...selectedTollRows().map(row => String(row.currency || 'ARS')),
      ...selectedExcessGroups().map(g => String(g.currency || 'ARS'))
    ]);
  }

  const selectedExcessTotal = () => selectedExcessGroups().reduce((total, g) => total + g.total, 0);
  function selectedTotal() {
    return selectedRows().reduce((total, row) => total + num(row.current_company_amount), 0)
      + selectedTollRows().reduce((total, row) => total + num(row.amount), 0)
      + selectedExcessTotal();
  }

  function selectedCurrency() {
    return selectedRows()[0]?.currency || selectedTollRows()[0]?.currency || selectedExcessGroups()[0]?.currency || 'ARS';
  }

  /* Servicios tildados que tienen excedentes de la Prestadora sin sumar a la factura. */
  function relatedPendingExcesses() {
    const groups = excessGroups();
    return selectedRows().map(row => groups.get(String(row.service_id))).filter(g => g && !S.selectedExcesses.has(g.service_id));
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function selectionParts() {
    return [
      S.selected.size ? plural(S.selected.size, 'servicio', 'servicios') : '',
      S.selectedTolls.size ? plural(S.selectedTolls.size, 'peaje', 'peajes') : '',
      S.selectedExcesses.size ? plural(S.selectedExcesses.size, 'excedente', 'excedentes') : ''
    ].filter(Boolean);
  }
  const joinParts = parts => parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] || '');

  function invoiceGroupCounts(rows = selectedRows()) {
    const counts = { liviano: 0, semipesado: 0, uml: 0, otros: 0 };
    for (const row of rows) {
      const name = norm(row.service_name);
      if (name === 'liviano') counts.liviano++;
      else if (name === 'semipesado') counts.semipesado++;
      else if (name === 'uml') counts.uml++;
      else counts.otros++;
    }
    return counts;
  }

  const freshInvoiceForm = () => ({
    document_type: 'FA', point_of_sale: '', document_number: '', issued_on: todayLocalDate(), notes: ''
  });

  /* Base y Tipo se filtran sobre lo que ya trajo el servidor: las RPC de
     Facturación solo reciben prestadora, período y búsqueda. */
  const uniqueOptions = (rows, key) => [...new Set(rows.map(row => row[key]).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b), 'es'))
    .map(value => ({ value, label: value }));

  /* La búsqueda se hace sobre lo que ya se trajo (período y prestadora), sin volver a la
     base: es instantánea aunque haya muchos servicios. Sin tildes ni mayúsculas, y cada
     palabra tiene que aparecer en algún dato de la fila (código, orden, patente, cliente,
     origen, destino, prestadora, base, tipo, peaje, concepto…). */
  const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;
  const searchTextCache = new WeakMap();
  function rowSearchText(row) {
    let text = searchTextCache.get(row);
    if (text !== undefined) return text;
    const parts = [];
    const walk = (value, key, depth) => {
      if (value == null || depth > 2) return;
      if (typeof value === 'string') { if (!UUID_RE.test(value) && !/_id$/.test(key)) parts.push(value); return; }
      if (typeof value === 'number') { if (/(number|code|numero|orden)/i.test(key)) parts.push(String(value)); return; }
      if (Array.isArray(value)) { value.forEach(item => walk(item, key, depth + 1)); return; }
      if (typeof value === 'object') Object.keys(value).forEach(k => walk(value[k], k, depth + 1));
    };
    walk(row, '', 0);
    text = fold(parts.join(' '));
    searchTextCache.set(row, text);
    return text;
  }
  function matchesSearch(row) {
    const words = fold(S.search).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const text = rowSearchText(row);
    return words.every(word => text.includes(word));
  }

  function applyLocalFilters() {
    S.limit = PAGE_ROWS;   // al buscar o filtrar se vuelve a las primeras filas
    // S.rows queda en el orden elegido (ver sorterFor): así la tabla, el detalle (‹ ›) y el Excel van en el mismo orden.
    S.rows = sortTab('services', S.allRows.filter(row => (!S.base || row.billing_base_name === S.base) && (!S.serviceType || row.service_name === S.serviceType) && matchesSearch(row)));
    S.tollRows = S.allTollRows.filter(row => (!S.base || row.billing_base_name === S.base) && matchesSearch(row));
    S.extraRows = (S.allExtraRows || []).filter(row => (!S.base || row.billing_base_name === S.base) && matchesSearch(row));
    S.privRows = (S.allPrivRows || []).filter(matchesSearch);
    S.searchedFor = S.search;
    for (const id of [...S.selected]) if (!S.rows.some(row => String(row.service_id) === id)) S.selected.delete(id);
    for (const id of [...S.selectedTolls]) if (!S.tollRows.some(row => String(row.service_toll_id) === id)) S.selectedTolls.delete(id);
    const groups = excessGroups();
    for (const id of [...S.selectedExcesses]) if (!groups.has(id)) S.selectedExcesses.delete(id);
  }

  function activeFilterCount() {
    return [S.search.trim(), S.company, S.periodSel.mode !== 'all', S.base, S.tab === 'services' && S.serviceType].filter(Boolean).length;
  }

  /* «3 de 120» al lado del buscador: dice cuántos quedaron entre los cargados. */
  function searchCountMarkup() {
    if (!fold(S.search).trim()) return '';
    const pairs = { tolls: [S.tollRows, S.allTollRows], extras: [S.extraRows, S.allExtraRows], private: [S.privRows, S.allPrivRows] };
    const [rows, all] = pairs[S.tab] || [S.rows, S.allRows];
    const shown = (rows || []).length;
    return `<small class="ob-search-count${shown ? '' : ' is-empty'}" role="status">${shown ? `${shown} de ${(all || []).length}` : 'Sin resultados'}</small>`;
  }


  function filtersMarkup() {
    const F = window.AuxFilters;
    const searchCount = searchCountMarkup();
    const searchInput = `<label class="auxf-search${searchCount ? ' has-count' : ''}"><span aria-hidden="true">${ico('search')}</span><input class="ob-search" id="ob-search" type="search" autocomplete="off" placeholder="Buscar cliente, patente, orden, ruta…" value="${esc(S.search)}">${searchCount}</label>`;
    if (!F) return `${searchInput}<select class="ob-filter" id="ob-company-filter">${filterOptions().companies}</select>`;
    const companies = S.filters.companies.map(item => ({ value: String(item.company_id), label: item.company_name }));
    const bases = uniqueOptions([...S.allRows, ...S.allTollRows], 'billing_base_name');
    return searchInput
      + F.period({ id: 'period', value: S.periodSel, allLabel: 'Todos los períodos', months: S.filters.periods })
      + F.select({ id: 'company', label: 'Prestadora', icon: ico('building-2'), value: S.company, options: companies, allLabel: 'Todas' })
      + F.select({ id: 'base', label: 'Base', icon: ico('map-pin'), value: S.base, options: bases, allLabel: 'Todas' })
      + (S.tab === 'services' ? F.select({ id: 'serviceType', label: 'Tipo', icon: ico('truck'), value: S.serviceType, options: uniqueOptions(S.allRows, 'service_name'), allLabel: 'Todos' }) : '')
      + F.clear({ count: activeFilterCount() });
  }

  function onFilterChange(id, value) {
    if (id === 'period') {
      S.periodSel = value;
      const bounds = window.AuxFilters.periodBounds(value);
      S.period = value.mode === 'mes' ? value.mes : value.mode === 'rango' ? `${bounds.start}_${bounds.end}` : '';
      return clearAndLoad();
    }
    if (id === 'company') { S.company = value || ''; return clearAndLoad(); }
    if (id === 'base') S.base = value || '';
    if (id === 'serviceType') S.serviceType = value || '';
    applyLocalFilters();
    render();
  }

  function clearFilters() {
    Object.assign(S, { search: '', company: '', period: '', periodSel: { mode: 'all' }, base: '', serviceType: '' });
    clearAndLoad();
  }

  function filterOptions() {
    const companies = [
      '<option value="">Todas las prestadoras</option>',
      ...S.filters.companies.map(item =>
        `<option value="${esc(item.company_id)}" ${String(S.company) === String(item.company_id) ? 'selected' : ''}>${esc(item.company_name)}</option>`
      )
    ].join('');
    const periods = [
      '<option value="">Todos los períodos</option>',
      ...S.filters.periods.map(period =>
        `<option value="${esc(period)}" ${S.period === period ? 'selected' : ''}>${esc(periodLabel(period))}</option>`
      )
    ].join('');
    return { companies, periods };
  }

  function excelMenuMarkup() {
    const serviceCount = S.selected.size;
    // Adicionales: lo visible (con el filtro de quién cobra) y, aparte, el Excel completo.
    if (S.tab === 'extras') return `<div class="obx-menu" role="menu">
      <button type="button" data-ob="excel-extras"><b>Adicionales visibles</b><small>${visibleExtraRows().length} excedentes con quién cobra, medio y facturación</small></button>
      <button type="button" data-ob="excel-all"><b>Todo lo filtrado</b><small>Servicios + Peajes + Excedentes</small></button>
    </div>`;
    // En Peajes no hay selección de servicios: solo «Peajes visibles» y «Todo lo filtrado».
    return `<div class="obx-menu" role="menu">
      ${S.tab === 'tolls' ? '' : `<button type="button" data-ob="excel-selected"><b>Selección de servicios</b><small>${serviceCount} servicios seleccionados</small></button>`}
      <button type="button" data-ob="excel-current"><b>${S.tab === 'tolls' ? 'Peajes' : 'Servicios'} visibles</b><small>${S.tab === 'tolls' ? S.tollRows.length : S.rows.length} registros con estos filtros</small></button>
      <button type="button" data-ob="excel-all"><b>Todo lo filtrado</b><small>Servicios + Peajes + Excedentes</small></button>
    </div>`;
  }

  function closeRowActionMenu() {
    document.querySelectorAll('[data-ob-row-menu][aria-expanded="true"]')
      .forEach(node => node.setAttribute('aria-expanded', 'false'));
    document.getElementById('ob-row-action-menu')?.remove();
  }

  function rowActionMenuMarkup(id) {
    return `<button type="button" data-ob-row-action="view" data-service-id="${esc(id)}">Visualizar</button>
      ${canCorrect() ? `<button type="button" data-ob-row-action="edit" data-service-id="${esc(id)}">Modificar</button>` : ''}
      ${canRevert() ? `<button type="button" data-ob-row-action="revert" data-service-id="${esc(id)}">Revertir</button>` : ''}
      ${canCorrect() ? `<button type="button" class="danger" data-ob-row-action="annul" data-service-id="${esc(id)}">Anular</button>` : ''}`;
  }

  function toggleRowActionMenu(trigger, id) {
    const existing = document.getElementById('ob-row-action-menu');
    if (existing?.dataset.serviceId === String(id)) {
      closeRowActionMenu();
      return;
    }
    closeRowActionMenu();
    const menu = document.createElement('div');
    menu.id = 'ob-row-action-menu';
    menu.className = 'ob-row-action-menu';
    menu.dataset.serviceId = String(id);
    menu.setAttribute('role', 'menu');
    menu.innerHTML = rowActionMenuMarkup(id);
    document.body.appendChild(menu);
    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    const gap = 6;
    const left = Math.max(margin, Math.min(rect.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - margin));
    let top = rect.bottom + gap;
    if (top + menu.offsetHeight > window.innerHeight - margin) top = Math.max(margin, rect.top - menu.offsetHeight - gap);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    trigger.setAttribute('aria-expanded', 'true');
  }

  /* Servicios enganchados: si se factura uno sin su compañero, se avisa (no se bloquea). */
  function chainGapKey() { return S.tab === 'services' ? [...S.selected].sort().join(',') : ''; }
  function refreshChainGaps() {
    const key = chainGapKey();
    if (S.chainGapKey === key) return;
    S.chainGapKey = key;
    if (!key || !window.AuxEngancheClip?.selectionGaps) { if (S.chainGaps?.length) { S.chainGaps = []; render(); } else S.chainGaps = []; return; }
    window.AuxEngancheClip.selectionGaps([...S.selected]).then(gaps => {
      if (S.chainGapKey !== key) return;
      const same = JSON.stringify(gaps) === JSON.stringify(S.chainGaps || []);
      S.chainGaps = gaps;
      if (!same) render();
    });
  }
  function chainGapMarkup() {
    const gaps = S.tab === 'services' ? (S.chainGaps || []) : [];
    if (!gaps.length) return '';
    const parts = gaps.slice(0, 3).map(g => `<b>${esc(g.label || 'Un servicio')}</b> ${esc(g.missing.map(m => `${m.relation} ${m.label || 'otro servicio'}`).join(' y '))}`);
    const more = gaps.length > 3 ? ` y ${gaps.length - 3} más` : '';
    return `<div class="ob-chain-gap" role="note">${ico('paperclip')}<span>Servicio enganchado: ${parts.join('; ')}${more}, que no está en esta selección. Podés facturarlos por separado.<small>Cada uno cobra su movida y sus km según el recorrido enganchado.</small></span></div>`;
  }

  function selectionMarkup() {
    if (!selectedCount()) { S.selectionShown = false; return ''; }
    const companies = selectedCompanies();
    const currencies = selectedCurrencies();
    const singleCompany = companies.size === 1;
    const singleCurrency = currencies.size === 1;
    const services = selectedRows();
    const invalidPricing = services.some(row => row.pricing_error);
    const disabled = S.invoiceBusy || !singleCompany || !singleCurrency || invalidPricing;
    const summary = singleCompany
      ? `${[...companies.values()][0]} · ${money(selectedTotal(), selectedCurrency())}`
      : `${companies.size} prestadoras seleccionadas`;
    const title = !singleCompany
      ? 'Seleccioná conceptos de una sola prestadora'
      : !singleCurrency
        ? 'La selección debe tener una sola moneda'
        : invalidPricing ? 'Corregí los errores tarifarios antes de facturar' : '';
    const related = singleCompany ? relatedPendingExcesses() : [];
    const relatedTotal = related.reduce((t, g) => t + g.total, 0);
    const hint = related.length
      ? `<div class="ob-selection-hint" role="note">${ico('circle-alert')}<span>${related.length === 1 ? 'Un servicio seleccionado tiene' : `${related.length} servicios seleccionados tienen`} excedentes que cobra la Prestadora sin facturar · <b class="ob-money">${esc(money(relatedTotal, selectedCurrency()))}</b></span><button class="ob-button ob-hint-action" type="button" data-ob="add-related-excess" ${S.invoiceBusy ? 'disabled' : ''}>${ico('plus')}Sumar a la factura</button></div>`
      : '';
    const enter = S.selectionShown ? '' : ' is-entering';
    S.selectionShown = true;
    return `<section class="ob-selection${enter}" aria-live="polite">
      <div><b>${esc(joinParts(selectionParts()))}</b><small>${esc(summary)}</small></div>
      <div class="ob-selection-actions">
        <button class="ob-button" data-ob="clear-selection" ${S.invoiceBusy ? 'disabled' : ''}>Limpiar</button>
        ${canInvoice() ? `<button class="ob-button success" data-ob="invoice-selection" ${disabled ? 'disabled' : ''} ${title ? `data-ax-explica title="${esc(title)}"` : ''}>${S.invoiceBusy ? 'Facturando…' : 'Facturar'}</button>` : ''}
      </div>
      ${hint}
      ${chainGapMarkup()}
    </section>`;
  }

  function invoiceModalMarkup() {
    const services = selectedRows();
    const tolls = selectedTollRows();
    const company = [...selectedCompanies().values()][0] || 'Prestadora';
    const currency = selectedCurrency();
    const groups = invoiceGroupCounts(services);
    const form = S.invoiceForm || freshInvoiceForm();
    const tipoChips = [['Liviano', groups.liviano], ['Semipesado', groups.semipesado], ['UML', groups.uml], ['Otros', groups.otros]]
      .filter(([, n]) => n > 0).map(([label, n]) => `<span><b>${n}</b>${label}</span>`).join('');
    const subServicios = services.reduce((t, row) => t + num(row.current_company_amount), 0);
    const subPeajes = tolls.reduce((t, row) => t + num(row.amount), 0);
    const excesses = selectedExcessGroups();
    const subExcedentes = excesses.reduce((t, g) => t + g.total, 0);
    const includes = joinParts(selectionParts());
    const enter = S.invoiceShown ? '' : ' is-entering';
    S.invoiceShown = true;
    return `<section role="dialog" aria-modal="true" aria-labelledby="ob-invoice-title" class="ob-invoice-modal${enter}">
      <header class="ob-invoice-head">
        <div><small>Facturación</small><h3 id="ob-invoice-title">Crear factura</h3><p>${esc(company)}</p></div>
        <button class="ob-button" type="button" data-ob="close-invoice" ${S.invoiceBusy ? 'disabled' : ''}>${ico('x')}Cerrar</button>
      </header>
      <div class="ob-invoice-body">
       <div class="ob-invoice-main">
        <section class="ob-invoice-card ob-invoice-fields" aria-label="Datos de la factura">
          <h4 class="ob-invoice-section">Comprobante</h4>
          <label class="ob-field-type"><span>Tipo</span><select data-ob-invoice-field="document_type">
            <option value="FA" ${form.document_type === 'FA' ? 'selected' : ''}>Factura A</option>
            <option value="FB" ${form.document_type === 'FB' ? 'selected' : ''}>Factura B</option>
            <option value="FC" ${form.document_type === 'FC' ? 'selected' : ''}>Factura C</option>
          </select></label>
          <div class="ob-field-number" role="group" aria-label="Número de comprobante">
            <label><span>Punto de venta</span><input data-ob-invoice-field="point_of_sale" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="0004" value="${esc(form.point_of_sale)}"></label>
            <i aria-hidden="true">–</i>
            <label><span>Número</span><input data-ob-invoice-field="document_number" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="00001258" value="${esc(form.document_number)}"></label>
          </div>
          <label class="ob-field-date"><span>Fecha de emisión</span><input type="date" data-ob-invoice-field="issued_on" value="${esc(form.issued_on)}"></label>
          <label class="ob-invoice-notes"><span>Observaciones <small>opcional</small></span><input data-ob-invoice-field="notes" maxlength="300" placeholder="Referencia u observación breve" value="${esc(form.notes)}"></label>
        </section>
        <section class="ob-invoice-card ob-invoice-summary" aria-label="Conceptos incluidos">
          <h4 class="ob-invoice-section">Qué incluye</h4>
          <dl>
            <div><dt>Servicios</dt><dd>${services.length}</dd></div>
            <div><dt>Peajes</dt><dd>${tolls.length}</dd></div>
            ${excesses.length ? `<div><dt>Excedentes de la Prestadora</dt><dd>${excesses.length}</dd></div>` : ''}
          </dl>
          ${tipoChips ? `<div class="ob-invoice-types" aria-label="Servicios por tipo">${tipoChips}</div>` : ''}
          ${chainGapMarkup()}
        </section>
       </div>
       <div class="ob-invoice-side">
        <section class="ob-invoice-lines" aria-label="Qué se factura">
          <h4>Se factura <small>${esc(includes)}</small></h4>
          <div class="ob-invoice-table-wrap"><table class="ob-invoice-table">
            <thead><tr><th>Servicio</th><th>Fecha</th><th>Recorrido</th><th>Importe</th></tr></thead>
            <tbody>${services.map(row => `<tr><td><b>${esc(row.service_order_number || row.service_number || 'Servicio')}</b><small>${esc([row.service_name, row.customer_name].filter(Boolean).join(' · ') || '—')}</small></td><td class="ob-it-date">${esc(dateParts(row.scheduled_for).day || '—')}</td><td class="ob-it-route"><span>${esc(row.origin || '—')}</span><span>${esc(row.destination || '—')}</span></td><td class="ob-it-amount"><span class="ob-money">${esc(money(row.current_company_amount, row.currency))}</span></td></tr>`).join('')}${tolls.map(row => `<tr class="is-toll"><td><b>${esc(row.toll_name || 'Peaje')}</b><small>Peaje · ${esc(row.service_order_number || row.service_number || '—')}</small></td><td class="ob-it-date">${esc(dateParts(row.scheduled_for).day || '—')}</td><td class="ob-it-route"><span>${esc([row.road, row.direction].filter(Boolean).join(' · ') || '—')}</span></td><td class="ob-it-amount"><span class="ob-money">${esc(money(row.amount, row.currency))}</span></td></tr>`).join('')}${excesses.map(g => `<tr class="is-excess"><td><b>${esc(g.rows.map(r => r.concept_name || 'Adicional').join(' · '))}</b><small>Excedente · cobra la Prestadora · ${esc(orderCode(g.first))}</small></td><td class="ob-it-date">${esc(dateParts(g.first.scheduled_for).day || '—')}</td><td class="ob-it-route"><span>${esc(g.first.customer_name || g.first.vehicle_plate || '—')}</span></td><td class="ob-it-amount"><span class="ob-money">${esc(money(g.total, g.currency))}</span></td></tr>`).join('')}</tbody>
          </table></div>
        </section>
        <section class="ob-invoice-total">
          ${tolls.length || excesses.length ? `<dl class="ob-invoice-subtotals">${services.length ? `<div><dt>Servicios</dt><dd>${esc(money(subServicios, currency))}</dd></div>` : ''}${tolls.length ? `<div><dt>Peajes</dt><dd>${esc(money(subPeajes, currency))}</dd></div>` : ''}${excesses.length ? `<div><dt>Excedentes</dt><dd>${esc(money(subExcedentes, currency))}</dd></div>` : ''}</dl>` : ''}
          <div class="ob-invoice-total-row"><div><small>Total a facturar</small><b>${esc(money(selectedTotal(), currency))}</b></div><span>${esc(currency)}</span></div>
        </section>
       </div>
      </div>
      <footer class="ob-invoice-footer">
        <small>Al crear la factura, ${esc(includes)} ${selectedCount() === 1 ? 'quedará facturado' : 'quedarán facturados'} con importes congelados.</small>
        <div><button class="ob-button" type="button" data-ob="close-invoice" ${S.invoiceBusy ? 'disabled' : ''}>Cancelar</button><button class="ob-button success" type="button" data-ob="confirm-invoice" ${S.invoiceBusy ? 'disabled' : ''}>${S.invoiceBusy ? 'Creando factura…' : 'Crear factura'}</button></div>
      </footer>
    </section>`;
  }

  /* Particulares: tienen su propia pestaña; en Servicios quedan sólo las prestadoras. */
  const privIds = () => new Set((S.privRows || []).map(row => String(row.service_id)));
  const isPrivate = row => privIds().has(String(row.service_id)) || /^particulares$/i.test(String(row.company_name || '').trim());
  const serviceRows = () => S.rows.filter(row => !isPrivate(row));
  const MEDIO = { cash: 'Efectivo', transfer: 'Transferencia', card: 'Tarjeta', mercado_pago: 'Mercado Pago', other: 'Otro' };
  const PAGA = { customer: 'Cliente', company: 'Prestadora', provider: 'Prestadora' };
  const ESTADO_FACT = { pending: 'Pendiente', reviewed: 'Pendiente', invoiced: 'Facturado', excluded: 'Excluido' };
  const ORIGEN = { administrative: 'Corrección administrativa', actual: 'Real del remito', planned: 'Planificado' };
  const COBRA = { provider: 'Prestadora', company: 'Empresa' };
  const collectorPill = row => {
    const key = isProviderExcess(row) ? 'provider' : 'company';
    return `<span class="ob-collector is-${key}" data-ax-explica title="${key === 'provider' ? 'Lo cobra la Prestadora: se le factura' : 'Lo cobra la Empresa al cliente'}">${esc(COBRA[key])}</span>`;
  };
  function extraBillingState(row) {
    if (!isProviderExcess(row)) return '<span class="ob-state is-muted">Cobro al cliente</span><small>No se factura a la Prestadora</small>';
    if (row.invoice_number) return `<span class="ob-state is-done">Facturado</span><small>${esc(row.invoice_number)}</small>`;
    if (row.invoiceable === true) return '<span class="ob-state is-pending">Para facturar</span>';
    return '<span class="ob-state is-pending">Sin datos de facturación</span><small>Actualizá la base de Facturación</small>';
  }
  const IVA = { consumidor_final: 'Consumidor final', monotributo: 'Monotributo', responsable_inscripto: 'Responsable inscripto', exento: 'Exento' };

  /* ── Columnas: cada pestaña tiene su catálogo y cada usuario elige cuáles ve (table-columns-v1.js) ── */
  /* Km como los factura la prestadora (Parámetros → Kilómetros enteros): asfalto y ripio redondeados por separado. */
  const billedKm = row => {
    const R = window.AuxiliosKmRounding, raw = { asphalt: num(row.estimated_asphalt_km), gravel: num(row.estimated_gravel_km), total: num(row.km) };
    if (!R || R.modeFor(row.company_id, row.scheduled_for) !== 'nearest_integer') return raw;
    return R.apply('nearest_integer', row.estimated_asphalt_km, row.estimated_gravel_km, row.km);
  };
  const kmText = value => `${num(value).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`;
  const stacked = (top, sub) => `<b>${esc(top)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`;
  const when = row => { const parts = dateParts(row.scheduled_for); return stacked(parts.day, parts.time); };
  const orderCode = row => row.service_order_number || row.service_number || '—';
  const paymentLabel = value => MEDIO[value] || (value === 'not_collected' ? 'No cobrado' : value) || '—';

  /* Recorrido legible: la localidad arriba y la calle abajo, en una línea cada una.
     La dirección completa queda en el título (se ve al pasar el mouse). */
  const placeParts = value => {
    const raw = String(value || '').trim();
    const parsed = raw && window.AuxiliosAddress?.parse ? window.AuxiliosAddress.parse(raw) : null;
    const locality = parsed?.locality || '';
    return { raw, top: locality || parsed?.street || raw, sub: locality ? (parsed?.street || '') : '' };
  };
  const placeCell = value => {
    const p = placeParts(value);
    if (!p.raw) return '<small>—</small>';
    return `<span class="ob-place-text" title="${esc(p.raw)}"><b>${esc(p.top)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</span>`;
  };
  const placeShort = value => placeParts(value).top || '—';
  /* Lo único que distingue a una fila pendiente de otra: error de tarifa o tarifa cambiada desde el cierre. */
  const hasDelta = row => Math.abs(num(row.billing_delta)) > .009;
  const signedMoney = (value, currency) => `${num(value) > 0 ? '+' : '−'}${money(Math.abs(num(value)), currency)}`;
  function rowFlag(row) {
    if (row.pricing_error) return `<small class="ob-flag is-error" data-ax-explica title="${esc(row.pricing_error)}">${ico('circle-alert')}Error tarifario</small>`;
    if (hasDelta(row)) return `<small class="ob-flag is-changed" data-ax-explica title="Al cierre era ${esc(money(row.stored_company_amount, row.currency))}">${ico('triangle-alert')}Tarifa ${esc(signedMoney(row.billing_delta, row.currency))}</small>`;
    return '';
  }

  const COLUMN_DEFS = {
    services: [
      { key: 'order', label: 'N° Orden', sort: { type: 'text', get: orderCode }, td: row => `<b>${esc(orderCode(row))}</b>` },
      { key: 'datetime', label: 'Fecha/Hora', locked: true, sort: { type: 'date', get: row => row.scheduled_for }, td: when },
      { key: 'completed', label: 'Finalizado', optional: true, sort: { type: 'date', get: row => row.completed_at }, td: row => { const p = dateParts(row.completed_at); return row.completed_at ? stacked(p.day, p.time) : '<small>—</small>'; } },
      /* Base va debajo de la prestadora salvo que se pida su propia columna. */
      { key: 'company', label: 'Prestadora', sort: { type: 'text', get: row => row.company_name }, td: row => stacked(row.company_name || '—', colsFor('services').has('base') ? '' : row.billing_base_name || '') },
      { key: 'base', label: 'Base', optional: true, sort: { type: 'text', get: row => row.billing_base_name }, td: row => `<b>${esc(row.billing_base_name || '—')}</b>` },
      /* Todas las filas de esta mesa están pendientes: en vez de repetirlo, debajo del tipo va la patente. */
      { key: 'type', label: 'Tipo de Servicio', sort: { label: 'Tipo', type: 'text', get: row => row.service_name }, td: row => stacked(row.service_name || '—', colsFor('services').has('plate') ? '' : row.vehicle_plate || '') },
      { key: 'origin', label: 'Origen', cls: 'ob-place', sort: { type: 'text', get: row => placeShort(row.origin) }, td: row => placeCell(row.origin) },
      { key: 'destination', label: 'Destino', cls: 'ob-place', sort: { type: 'text', get: row => placeShort(row.destination) }, td: row => placeCell(row.destination) },
      { key: 'client', label: 'Cliente', sort: { type: 'text', get: row => row.customer_name }, td: row => `<b>${esc(row.customer_name || '—')}</b>` },
      { key: 'plate', label: 'Patente', optional: true, sort: { type: 'text', get: row => row.vehicle_plate }, td: row => esc(row.vehicle_plate || '—') },
      { key: 'vehicle', label: 'Vehículo', optional: true, sort: { type: 'text', get: row => row.vehicle_make_model }, td: row => esc(row.vehicle_make_model || '—') },
      { key: 'km', label: 'KM', cls: 'ob-km', sort: { type: 'number', get: row => billedKm(row).total || null }, td: row => esc(kmText(billedKm(row).total)) },
      { key: 'kmsplit', label: 'Km asfalto / ripio', optional: true, cls: 'ob-km', td: row => (row.estimated_asphalt_km != null || row.estimated_gravel_km != null) ? esc(`${num(billedKm(row).asphalt).toLocaleString('es-AR', { maximumFractionDigits: 1 })} / ${num(billedKm(row).gravel).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`) : '<small>—</small>' },
      { key: 'amount', label: 'Importe a facturar', cls: 'ob-money-cell', sort: { label: 'Importe', type: 'number', get: row => row.current_company_amount }, td: row => `<b class="ob-money">${esc(money(row.current_company_amount, row.currency))}</b>${rowFlag(row)}` },
      { key: 'remito', label: 'Remito', optional: true, sort: { type: 'text', get: row => row.remito_id ? 'Con remito' : 'Sin remito' }, td: row => row.remito_id ? 'Con remito' : '<small>Sin remito</small>' }
    ],
    tolls: [
      { key: 'datetime', label: 'Fecha/Hora', locked: true, sort: { type: 'date', get: row => row.scheduled_for }, td: when },
      { key: 'company', label: 'Prestadora', sort: { type: 'text', get: row => row.company_name }, td: row => `<b>${esc(row.company_name || '—')}</b>` },
      { key: 'service', label: 'Servicio', sort: { type: 'text', get: orderCode }, td: row => stacked(orderCode(row), row.vehicle_plate || '') },
      { key: 'toll', label: 'Peaje', sort: { type: 'text', get: row => row.toll_name }, td: row => stacked(row.toll_name || 'Peaje', row.source || '') },
      { key: 'route', label: 'Ruta', cls: 'ob-place', sort: { type: 'text', get: row => [row.road, row.direction].filter(Boolean).join(' ') || row.origin }, td: row => esc([row.road, row.direction].filter(Boolean).join(' · ') || `${row.origin || '—'} → ${row.destination || '—'}`) },
      { key: 'base', label: 'Base', sort: { type: 'text', get: row => row.billing_base_name }, td: row => `<b>${esc(row.billing_base_name || '—')}</b>` },
      { key: 'quantity', label: 'Cantidad', optional: true, sort: { type: 'number', get: row => num(row.quantity || 1) }, td: row => esc(num(row.quantity || 1).toLocaleString('es-AR')) },
      { key: 'client', label: 'Cliente', optional: true, sort: { type: 'text', get: row => row.customer_name }, td: row => esc(row.customer_name || '—') },
      { key: 'payment', label: 'Medio de pago', optional: true, sort: { type: 'text', get: row => paymentLabel(row.payment_method) }, td: row => esc(paymentLabel(row.payment_method)) },
      { key: 'source', label: 'Origen del dato', optional: true, sort: { type: 'text', get: row => row.source }, td: row => esc({ planned: 'Planificado', actual: 'Real', manual: 'Manual' }[row.source] || row.source || '—') },
      { key: 'crossed', label: 'Hora de pasada', optional: true, sort: { type: 'date', get: row => row.crossed_at }, td: row => { if (!row.crossed_at) return '<small>—</small>'; const p = dateParts(row.crossed_at); return stacked(p.day, p.time); } },
      { key: 'amount', label: 'Importe', sort: { type: 'number', get: row => row.amount }, td: row => `<b class="ob-money">${esc(money(row.amount, row.currency))}</b>` },
      { key: 'status', label: 'Estado', td: () => '<span class="ob-state is-pending">Disponible</span><small>Peaje separado del servicio</small>' }
    ],
    extras: [
      { key: 'datetime', label: 'Fecha/Hora', locked: true, sort: { type: 'date', get: row => row.scheduled_for }, td: when },
      { key: 'service', label: 'Servicio', sort: { type: 'text', get: orderCode }, td: row => stacked(orderCode(row), row.vehicle_plate || '') },
      { key: 'company', label: 'Prestadora', sort: { type: 'text', get: row => row.company_name }, td: row => stacked(row.company_name || '—', row.billing_base_name || '') },
      { key: 'concept', label: 'Adicional', sort: { type: 'text', get: row => row.concept_name }, td: row => stacked(row.concept_name || 'Adicional', ORIGEN[row.origin] || '') },
      { key: 'client', label: 'Cliente', optional: true, sort: { type: 'text', get: row => row.customer_name }, td: row => esc(row.customer_name || '—') },
      { key: 'quantity', label: 'Cant.', sort: { type: 'number', get: row => row.quantity }, td: row => esc(num(row.quantity).toLocaleString('es-AR')) },
      { key: 'amount', label: 'Importe', cls: 'ob-money-cell', sort: { type: 'number', get: row => row.total_amount }, td: row => `<b class="ob-money">${esc(money(row.total_amount, row.currency))}</b>` },
      { key: 'collector', label: 'Cobra', sort: { type: 'text', get: row => isProviderExcess(row) ? 'Prestadora' : 'Empresa' }, td: collectorPill },
      { key: 'collect', label: 'Cobro', sort: { type: 'text', get: row => isProviderExcess(row) ? '' : paymentLabel(row.customer_payment_method) }, td: row => isProviderExcess(row) ? '<small>Se factura a la Prestadora</small>' : esc(paymentLabel(row.customer_payment_method)) },
      { key: 'payer', label: 'Paga', optional: true, sort: { type: 'text', get: row => PAGA[row.payer_agent] || row.payer_agent }, td: row => esc(PAGA[row.payer_agent] || row.payer_agent || '—') },
      { key: 'billing', label: 'Facturación', td: extraBillingState }
    ],
    private: [
      { key: 'datetime', label: 'Fecha/Hora', locked: true, sort: { type: 'date', get: row => row.scheduled_for }, td: when },
      { key: 'service', label: 'Servicio', sort: { type: 'text', get: orderCode }, td: row => stacked(orderCode(row), row.service_name || '') },
      { key: 'client', label: 'Cliente', sort: { type: 'text', get: row => row.customer_name }, td: row => stacked(row.customer_name || '—', (!colsFor('private').has('driver') && row.driver_name) ? 'Chofer: ' + row.driver_name : '') },
      { key: 'driver', label: 'Chofer', optional: true, sort: { type: 'text', get: row => row.driver_name }, td: row => esc(row.driver_name || '—') },
      { key: 'document', label: 'DNI / CUIT', sort: { type: 'text', get: row => row.customer_document }, td: row => esc(row.customer_document || '—') },
      { key: 'invoice', label: 'Factura', sort: { type: 'text', get: row => row.invoice_requested ? 'Pide factura' : 'No pide' }, td: row => row.invoice_requested ? stacked('Pide factura', IVA[row.customer_tax_condition] || row.customer_tax_condition || '') : '<small>No pide</small>' },
      { key: 'budget', label: 'Presupuesto', sort: { type: 'number', get: row => row.quoted_total }, td: row => `<b class="ob-money">${esc(money(row.quoted_total, row.currency))}</b>` },
      { key: 'collect', label: 'Cobro', sort: { type: 'number', get: row => num(row.balance) }, td: row => { const saldo = num(row.balance); const medios = (row.methods || []).map(m => MEDIO[m] || m).join(' · '); return `${saldo > 0 ? `<span class="ob-state is-pending">Saldo ${esc(money(saldo, row.currency))}</span>` : '<span class="ob-state">Pagado</span>'}<small>${esc(medios)}</small>`; } }
    ]
  };

  const COLUMN_SETS = {};
  function colsFor(tab) {
    const T = window.AuxiliosTableColumns;
    if (!COLUMN_SETS[tab] && T) COLUMN_SETS[tab] = T.create({ id: `facturacion.${tab}`, columns: COLUMN_DEFS[tab].map(({ key, label, locked, optional }) => ({ key, label, locked, optional })) });
    return COLUMN_SETS[tab] || { list: () => COLUMN_DEFS[tab].filter(c => !c.optional).map(c => c.key), has: key => COLUMN_DEFS[tab].some(c => c.key === key && !c.optional), open: () => {}, isCustom: () => false };
  }
  const visibleDefs = tab => colsFor(tab).list().map(key => COLUMN_DEFS[tab].find(c => c.key === key)).filter(Boolean);
  /* Orden por columna (ui/table-sort-v1.js): tocar el título ordena; por defecto, fecha del más reciente al más
     viejo. Cada pestaña recuerda su orden. El detalle (‹ ›) y la selección siguen el orden que se ve. */
  const SORTERS = {};
  function sorterFor(tab) {
    const T = window.AuxiliosTableSort;
    if (!T || !COLUMN_DEFS[tab]) return null;
    if (!SORTERS[tab]) {
      const fields = {};
      for (const c of COLUMN_DEFS[tab]) if (c.sort) fields[c.key] = { label: c.key === 'datetime' ? 'Fecha' : c.label, ...c.sort };  // sort.label: nombre corto para «Ordenar por» del celular
      SORTERS[tab] = T.create({ id: `facturacion.${tab}`, fields, defaultKey: 'datetime', defaultDir: 'desc', onChange: () => { if (tab === 'services') S.rows = sortTab('services', S.rows); render(); } });
    }
    return SORTERS[tab];
  }
  const sortTab = (tab, rows) => sorterFor(tab)?.apply(rows) || rows;
  const sortMobile = tab => sorterFor(tab)?.mobile({ keys: visibleDefs(tab).map(c => c.key) }) || '';
  const headCells = tab => { const so = sorterFor(tab); return visibleDefs(tab).map(c => so && c.sort ? so.th(c.key, c.label, { attrs: `data-col="${c.key}"` }) : `<th data-col="${c.key}">${esc(c.label)}</th>`).join(''); };
  const bodyCells = (tab, row) => visibleDefs(tab).map(c => `<td data-col="${c.key}" data-label="${esc(c.label)}"${c.cls ? ` class="${c.cls}"` : ''}>${c.td(row)}</td>`).join('');

  function privateTableMarkup() {
    const rows = sortTab('private', S.privRows || []);
    if (!rows.length) return '<div class="ob-empty">No hay servicios particulares pendientes de facturar con estos filtros.</div>';
    return `${sortMobile('private')}<div class="ob-table-wrap"><table class="ob-table"><thead><tr>${headCells('private')}<th class="ob-actions"></th></tr></thead><tbody>${rows.map(row => {
        const id = String(row.service_id);
        return `<tr data-billing-private="${esc(id)}" class="${S.selected.has(id) ? 'selected' : ''}">${bodyCells('private', row)}
          <td class="ob-actions ob-private-actions">${canInvoice() ? `<button class="ob-button primary" type="button" data-ob-private="invoice" data-service-id="${esc(id)}">Facturar</button><button class="ob-button" type="button" data-ob-private="no-invoice" data-service-id="${esc(id)}">Sin factura</button>` : ''}</td>
        </tr>`;
      }).join('')}</tbody></table></div>`;
  }

  const visibleExtraRows = () => sortTab('extras', S.extraRows || []).filter(row => S.extraCollector === 'all'
    || (S.extraCollector === 'provider' ? isProviderExcess(row) : !isProviderExcess(row)));

  /* Resumen de Adicionales: qué falta facturar a la Prestadora, qué ya se facturó y qué cobra la Empresa. */
  function extraSummaryMarkup(rows, enter) {
    const all = S.extraRows || [];
    const cur = all[0]?.currency || 'ARS';
    const sum = list => list.reduce((t, r) => t + num(r.total_amount), 0);
    const pending = all.filter(excessInvoiceable);
    const invoiced = all.filter(r => isProviderExcess(r) && r.invoice_number);
    const company = all.filter(r => !isProviderExcess(r));
    const card = (cls, label, list, note) => `<article class="ob-kpi ${cls}"><small>${label}</small><b class="ob-money" data-ob-tween="${sum(list)}" data-ob-currency="${esc(cur)}">${esc(money(sum(list), cur))}</b><span>${note(list.length)}</span></article>`;
    const seg = (value, label, count) => `<button type="button" class="ob-seg-btn${S.extraCollector === value ? ' active' : ''}" data-ob-extra-filter="${value}" aria-pressed="${S.extraCollector === value}">${label}<span class="ob-tab-count">${count}</span></button>`;
    return `<div class="ob-extras-head${enter}">
      <div class="ob-kpis" role="group" aria-label="Resumen de adicionales">
        ${card('is-pending', 'Para facturar a la Prestadora', pending, n => plural(n, 'excedente', 'excedentes'))}
        ${card('is-done', 'Ya facturado a la Prestadora', invoiced, n => plural(n, 'excedente', 'excedentes'))}
        ${card('is-company', 'Cobra la Empresa al cliente', company, n => plural(n, 'adicional', 'adicionales'))}
      </div>
      <div class="ob-seg" role="group" aria-label="Quién cobra">
        ${seg('all', 'Todos', all.length)}${seg('provider', 'Cobra la Prestadora', all.filter(isProviderExcess).length)}${seg('company', 'Cobra la Empresa', company.length)}
      </div>
    </div>`;
  }

  function extraRowMarkup(row) {
    const id = String(row.service_id);
    const selectable = excessInvoiceable(row) && canInvoice();
    const checked = selectable && S.selectedExcesses.has(id);
    const check = selectable
      ? `<input type="checkbox" data-ob-excess-select="${esc(id)}" ${checked ? 'checked' : ''} aria-label="Facturar excedentes del servicio ${esc(orderCode(row))}">`
      : '';
    const cls = [checked ? 'selected' : '', isProviderExcess(row) ? 'is-provider' : 'is-company'].filter(Boolean).join(' ');
    return `<tr data-billing-extra="${esc(row.line_key || row.excess_charge_id)}" class="${cls}">
      <td class="ob-check">${check}</td>${bodyCells('extras', row)}</tr>`;
  }

  function extraTableMarkup() {
    const enter = S.extrasShown ? '' : ' is-entering';
    S.extrasShown = true;
    if (!(S.extraRows || []).length) return '<div class="ob-empty">No hay adicionales en los servicios finalizados de este período.</div>';
    const rows = visibleExtraRows();
    const head = extraSummaryMarkup(rows, enter);
    if (!rows.length) return `${head}<div class="ob-empty">No hay adicionales con este filtro.</div>`;
    const total = rows.reduce((t, r) => t + num(r.total_amount), 0);
    const defs = visibleDefs('extras');
    const groups = excessGroups(rows);
    const allSelected = groups.size > 0 && [...groups.keys()].every(id => S.selectedExcesses.has(id));
    const selectAll = groups.size && canInvoice()
      ? `<input type="checkbox" data-ob-excess-select-all ${allSelected ? 'checked' : ''} aria-label="Seleccionar todos los excedentes de la Prestadora">` : '';
    const foot = defs.map((c, i) => c.key === 'amount'
      ? `<td class="ob-money-cell" data-col="amount"><b class="ob-money" data-ob-tween="${total}" data-ob-currency="${esc(rows[0]?.currency || 'ARS')}">${esc(money(total, rows[0]?.currency || 'ARS'))}</b></td>`
      : i === 0 ? `<td><b>Total ${S.extraCollector === 'provider' ? 'que cobra la Prestadora' : S.extraCollector === 'company' ? 'que cobra la Empresa' : 'adicionales'}</b></td>` : '<td></td>').join('');
    return `${head}${sortMobile('extras')}<div class="ob-table-wrap"><table class="ob-table ob-extras-table"><thead><tr><th class="ob-check">${selectAll}</th>${headCells('extras')}</tr></thead><tbody>${rows.map(extraRowMarkup).join('')}</tbody><tfoot><tr><td></td>${foot}</tr></tfoot></table></div>`;
  }

  function tableMarkup() {
    if (S.tab === 'tolls') return tollTableMarkup();
    if (S.tab === 'private') return privateTableMarkup();
    if (S.tab === 'extras') return extraTableMarkup();
    const rowsSrv = serviceRows();
    if (!rowsSrv.length) return '<div class="ob-empty">No hay servicios disponibles para facturar con estos filtros.</div>';
    const selectable = rowsSrv.filter(row => !row.pricing_error);
    const allSelected = selectable.length > 0 && selectable.every(row => S.selected.has(String(row.service_id)));
    return `${sortMobile('services')}<div class="ob-table-wrap"><table class="ob-table ob-services-table"><thead><tr>
      <th class="ob-check"><input type="checkbox" data-ob-select-all ${allSelected ? 'checked' : ''} aria-label="Seleccionar todos"></th>
      ${headCells('services')}<th class="ob-actions"></th>
      </tr></thead><tbody>${rowsSrv.slice(0, S.limit).map(rowMarkup).join('')}</tbody>${servicesFootMarkup(rowsSrv)}</table></div>${moreMarkup(rowsSrv.length)}`;
  }

  function moreMarkup(total) {
    if (total <= S.limit) return '';
    const next = Math.min(PAGE_ROWS, total - S.limit);
    return `<div class="ob-more"><span>Mostrando ${S.limit} de ${total}</span><button type="button" class="ob-button" data-ob="more">Mostrar ${next} más</button></div>`;
  }

  /* Pie de la tabla: cuántos servicios hay, cuánto suman y cuántos tienen algo para revisar. */
  function servicesFootMarkup(rows) {
    const currencies = new Set(rows.map(row => row.currency || 'ARS'));
    const cur = [...currencies][0] || 'ARS';
    const total = rows.reduce((t, row) => t + num(row.current_company_amount), 0);
    const errors = rows.filter(row => row.pricing_error).length;
    const changed = rows.filter(row => !row.pricing_error && hasDelta(row)).length;
    const notes = [
      errors ? `<span class="ob-flag is-error">${ico('circle-alert')}${plural(errors, 'con error tarifario', 'con error tarifario')}</span>` : '',
      changed ? `<span class="ob-flag is-changed">${ico('triangle-alert')}${plural(changed, 'con tarifa cambiada', 'con tarifa cambiada')}</span>` : ''
    ].filter(Boolean).join('');
    const defs = visibleDefs('services');
    const amountAt = defs.findIndex(c => c.key === 'amount');
    const label = `<b>${esc(plural(rows.length, 'servicio', 'servicios'))}</b>${notes ? `<span class="ob-foot-notes">${notes}</span>` : ''}`;
    const amount = currencies.size === 1
      ? `<b class="ob-money" data-ob-tween="${total}" data-ob-currency="${esc(cur)}">${esc(money(total, cur))}</b>`
      : '<small>Varias monedas</small>';
    if (amountAt < 0) return `<tfoot><tr class="ob-foot"><td></td><td colspan="${defs.length + 1}"><div class="ob-foot-row">${label}${amount}</div></td></tr></tfoot>`;
    return `<tfoot><tr class="ob-foot"><td></td><td class="ob-foot-label" colspan="${amountAt}">${label}</td><td class="ob-money-cell" data-col="amount">${amount}</td>${defs.length - amountAt - 1 > 0 ? `<td colspan="${defs.length - amountAt - 1}"></td>` : ''}<td class="ob-actions"></td></tr></tfoot>`;
  }

  function rowMarkup(row) {
    const id = String(row.service_id);
    const checked = S.selected.has(id);
    const disabled = Boolean(row.pricing_error);
    const cls = [checked ? 'selected' : '', row.pricing_error ? 'is-error' : hasDelta(row) ? 'is-changed' : '', S.detailId && String(S.detailId) === id ? 'is-open' : ''].filter(Boolean).join(' ');
    // Toda la fila abre el detalle (el tilde y el menú siguen haciendo lo suyo).
    return `<tr data-billing-service="${esc(id)}" data-ob-open="${esc(id)}" tabindex="0" class="${cls}">
      <td class="ob-check"><input type="checkbox" data-ob-select="${esc(id)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled data-ax-explica title="Corregí el error tarifario antes de seleccionar"' : ''}></td>
      ${bodyCells('services', row)}
      <td class="ob-actions"><button class="ob-row-menu-trigger" type="button" data-ob-row-menu="${esc(id)}" aria-haspopup="menu" aria-expanded="false" title="Acciones del servicio" aria-label="Acciones del servicio">${ico('ellipsis')}</button></td>
    </tr>`;
  }

  function tollTableMarkup() {
    if (!S.tollRows.length) return '<div class="ob-empty">No hay peajes con facturación separada disponibles con estos filtros.</div>';
    const allSelected = S.tollRows.every(row => S.selectedTolls.has(String(row.service_toll_id)));
    return `${sortMobile('tolls')}<div class="ob-table-wrap"><table class="ob-table"><thead><tr>
      <th class="ob-check"><input type="checkbox" data-ob-toll-select-all ${allSelected ? 'checked' : ''} aria-label="Seleccionar todos"></th>
      ${headCells('tolls')}
      </tr></thead><tbody>${sortTab('tolls', S.tollRows).slice(0, S.limit).map(tollRowMarkup).join('')}</tbody></table></div>${moreMarkup(S.tollRows.length)}`;
  }

  function tollRowMarkup(row) {
    const id = String(row.service_toll_id);
    const checked = S.selectedTolls.has(id);
    return `<tr data-billing-toll="${esc(id)}" class="${checked ? 'selected' : ''}">
      <td class="ob-check"><input type="checkbox" data-ob-toll-select="${esc(id)}" ${checked ? 'checked' : ''}></td>
      ${bodyCells('tolls', row)}
    </tr>`;
  }

  /* El desglose lo arma billing-breakdown-v1.js: el mismo que se ve en Facturas. */
  function componentMarkup(quote) {
    const bd = window.AuxiliosBillingBreakdown;
    return bd
      ? bd.tabla(quote, { currency: quote.currency, total: quote.current_company_amount, codigoServicio: S.detail?.service?.service_order_number, notaCorta: true })
      : '<div class="ob-empty">El desglose no está disponible.</div>';
  }

  const revisionLabel = value => value === 'invoiced' ? 'FACTURADO' : value === 'excluded' ? 'EXCLUIDO' : 'PENDIENTE';
  /* Revertir y Anular se resuelven desde la fila. Antes el menú abría el
     detalle completo —una RPC entera— sólo para mostrar el confirmar adentro:
     había que entrar al servicio para sacarlo. Las dos RPC piden nada más que
     el service_id, así que el confirmar se arma con lo que la fila ya tiene. */
  function rowById(id) {
    return S.rows.find(item => String(item.service_id) === String(id)) || {};
  }

  function noInvoiceMarkup() {
    const { id, busy } = S.rowAction;
    const row = (S.privRows || []).find(item => String(item.service_id) === String(id)) || {};
    return `<section role="dialog" aria-modal="true" aria-labelledby="ob-confirm-title" class="ob-confirm-modal">
      <header class="ob-invoice-head">
        <div><small>Facturación · Particulares</small><h3 id="ob-confirm-title">Cerrar sin factura</h3><p>${row.invoice_requested ? 'El cliente pidió factura. Indicá por qué se cierra sin facturar.' : 'El servicio sale de Facturación sin emitir factura. Queda auditado.'}</p></div>
        <button class="ob-button" type="button" data-ob="cancel-action" ${busy ? 'disabled' : ''}>${ico('x')}Cerrar</button>
      </header>
      <div class="ob-confirm-body">
        <div class="ob-confirm-service">
          <article><small>Servicio</small><b>${esc(row.service_order_number || row.service_number || '—')}</b></article>
          <article><small>Cliente</small><b>${esc(row.customer_name || '—')}</b></article>
          <article><small>Importe</small><b>${esc(money(row.quoted_total, row.currency))}</b></article>
        </div>
        <label class="ob-field ob-sin-factura-nota"><small>Motivo${row.invoice_requested ? ' *' : ' (opcional)'}</small><textarea data-ob-sin-factura-nota rows="2" placeholder="Ej.: consumidor final, no pidió factura">${esc(S.rowAction.reason || '')}</textarea></label>
      </div>
      <footer class="ob-invoice-footer">
        <small>No se puede deshacer desde Facturación.</small>
        <div><button class="ob-button" type="button" data-ob="cancel-action" ${busy ? 'disabled' : ''}>Cancelar</button><button class="ob-button primary" type="button" data-ob="confirm-action" ${busy ? 'disabled' : ''}>${busy ? 'Procesando…' : 'Cerrar sin factura'}</button></div>
      </footer>
    </section>`;
  }

  function confirmActionMarkup() {
    if (S.rowAction.type === 'no-invoice') return noInvoiceMarkup();
    const { id, type, busy } = S.rowAction;
    const row = rowById(id);
    const annul = type === 'annul';
    const parts = dateParts(row.scheduled_for);
    const copy = annul
      ? 'El servicio pasará a ANULADO, saldrá de Facturación y quedará en Servicios → Historial. La acción queda auditada automáticamente.'
      : 'El servicio saldrá de Facturación y conservará FINALIZADO en Servicios → Historial. La acción queda auditada automáticamente.';
    return `<section role="dialog" aria-modal="true" aria-labelledby="ob-confirm-title" class="ob-confirm-modal${annul ? ' danger' : ''}">
      <header class="ob-invoice-head">
        <div><small>Facturación</small><h3 id="ob-confirm-title">${annul ? 'Anular servicio FINALIZADO' : 'Revertir Facturación'}</h3><p>${esc(copy)}</p></div>
        <button class="ob-button" type="button" data-ob="cancel-action" ${busy ? 'disabled' : ''}>${ico('x')}Cerrar</button>
      </header>
      <div class="ob-confirm-body">
        <div class="ob-confirm-service">
          <article><small>Servicio</small><b>${esc(row.service_order_number || row.service_number || '—')}</b></article>
          <article><small>Fecha</small><b>${esc(parts.day || '—')} ${esc(parts.time || '')}</b></article>
          <article><small>Prestadora</small><b>${esc(row.company_name || '—')}</b></article>
          <article><small>Base</small><b>${esc(row.billing_base_name || '—')}</b></article>
          <article><small>Cliente</small><b>${esc(row.customer_name || '—')}</b></article>
          <article><small>Importe</small><b>${esc(money(row.current_company_amount, row.currency))}</b></article>
        </div>
      </div>
      <footer class="ob-invoice-footer">
        <small>${annul ? 'El servicio deja de ser facturable.' : 'Se puede volver a enviar a Facturación.'}</small>
        <div><button class="ob-button" type="button" data-ob="cancel-action" ${busy ? 'disabled' : ''}>Cancelar</button><button class="ob-button ${annul ? 'danger' : 'primary'}" type="button" data-ob="confirm-action" ${busy ? 'disabled' : ''}>${busy ? 'Procesando…' : (annul ? 'Anular servicio' : 'Revertir Facturación')}</button></div>
      </footer>
    </section>`;
  }

  const BD = () => window.AuxiliosBillingBreakdown || null;

  function revisionTimeline(rows, currency) {
    if (!rows?.length) return '<div class="ob-empty">Todavía no hay movimientos de Facturación.</div>';
    return `<ol class="ob-timeline">${rows.map(row => {
      const before = row.previous_company_amount;
      const change = before != null && Math.abs(num(row.company_amount) - num(before)) > .009
        ? `<small>Antes ${esc(money(before, row.currency || currency))}</small>` : '';
      return `<li><span class="ob-tl-dot" aria-hidden="true"></span><div><b>${esc(ESTADO_FACT[row.billing_status] || revisionLabel(row.billing_status))} · ${esc(money(row.company_amount, row.currency || currency))}</b>${change}<small>${esc(row.created_by_name || 'Usuario')} · ${esc(date(row.created_at))}</small>${row.reason ? `<p>${esc(row.reason)}</p>` : ''}</div></li>`;
    }).join('')}</ol>`;
  }

  /* Detalle: se recorren los servicios de la tabla en orden (‹ › o flechas del teclado). */
  function detailNav() {
    const list = serviceRows();
    const index = list.findIndex(row => String(row.service_id) === String(S.detailId));
    return { list, index, prev: index > 0 ? list[index - 1] : null, next: index >= 0 && index < list.length - 1 ? list[index + 1] : null };
  }

  function detailHeadMarkup(title, extra = '') {
    const nav = detailNav();
    const pos = nav.index >= 0 ? `<span class="ob-detail-pos" aria-live="polite">${nav.index + 1} de ${nav.list.length}</span>` : '';
    const navButtons = nav.index >= 0 ? `<div class="ob-detail-nav" role="group" aria-label="Recorrer servicios">
        <button class="ob-button ob-icon-button" type="button" data-ob="detail-prev" ${nav.prev ? '' : 'disabled'} title="Servicio anterior (←)" aria-label="Servicio anterior">${ico('chevron-left')}</button>${pos}<button class="ob-button ob-icon-button" type="button" data-ob="detail-next" ${nav.next ? '' : 'disabled'} title="Servicio siguiente (→)" aria-label="Servicio siguiente">${ico('chevron-right')}</button>
      </div>` : '';
    const row = rowById(S.detailId);
    const sub = ['Servicio a facturar', S.detail?.service?.service_name || row.service_name].filter(Boolean).join(' · ');
    return `<div class="ob-detail-head"><div class="ob-detail-id"><span class="ob-detail-badge" aria-hidden="true">${ico('receipt')}</span><div><h3 id="ob-detail-title">${esc(title)}</h3><span class="ob-detail-sub">${esc(sub)}</span></div></div>${extra}<div class="ob-detail-actions">${navButtons}<button class="ob-button" type="button" data-ob="close-detail" title="Cerrar (Esc)" aria-label="Cerrar">${ico('x')}<span>Cerrar</span></button></div></div>`;
  }

  /* Detalle en tarjetas. Izquierda: datos, cliente y desglose. Derecha: recorrido y mapa.
     Sólo se muestra lo que el servicio tiene; en celular cada tarjeta es un acordeón. */
  const AREA_ICON = { cliente: 'car', recorrido: 'map-pin', mapa: 'route', desglose: 'coins' };
  function detailArea(key, title, body, open) {
    if (!body) return '';
    return `<details class="ob-area" data-ob-area="${key}"${open ? ' open' : ''}><summary><span class="ob-area-title"><span class="ob-area-icon" aria-hidden="true">${ico(AREA_ICON[key])}</span>${esc(title)}</span><span class="ob-area-chev" aria-hidden="true">${ico('chevron-down')}</span></summary><div class="ob-area-body">${body}</div></details>`;
  }
  const isMobileView = () => Boolean(window.matchMedia?.('(max-width: 760px)').matches);

  /* Accesos rápidos del detalle: las mismas acciones (y permisos) del menú de la fila, a la vista.
     Las letras funcionan sólo con el detalle al frente; revertir y anular no tienen, a propósito. */
  function quickActionsMarkup() {
    const item = (action, icon, label, key = '', cls = '') => `<button class="ob-quick${cls}" type="button" data-ob="${action}" title="${label}${key ? ` (${key})` : ''}" aria-label="${label}"${key ? ` aria-keyshortcuts="${key}"` : ''}>${ico(icon)}<span>${label}</span>${key ? `<kbd aria-hidden="true">${key}</kbd>` : ''}</button>`;
    return `<div class="ob-quickbar" role="group" aria-label="Accesos rápidos">${canCorrect() ? item('quick-edit', 'pencil', 'Modificar', 'E') + item('quick-view', 'eye', 'Ver servicio', 'V') : ''}${item('quick-copy', 'copy', 'Copiar datos', 'C')}${canRevert() ? item('quick-revert', 'rotate-ccw', 'Revertir', '', ' is-apart') : ''}${canCorrect() ? item('quick-annul', 'ban', 'Anular', '', ' is-danger') : ''}</div>`;
  }

  function detailSummaryText() {
    const s = S.detail?.service || {}, quote = S.detail?.current_quote || {};
    const km = BD()?.kilometros(quote, s)?.facturable;
    const line = (label, value) => value ? `${label}: ${value}` : '';
    return [
      line('Servicio', s.service_order_number || s.service_number),
      line('Fecha', s.scheduled_for ? date(s.scheduled_for) : ''),
      line('Prestadora', s.company_name),
      line('Base', s.billing_base_name),
      line('Cliente', s.customer_name),
      line('Vehículo', [s.vehicle_make_model, s.vehicle_plate].filter(Boolean).join(' · ')),
      line('Origen', s.origin),
      line('Destino', s.destination),
      line('Km facturables', km != null ? num(km).toLocaleString('es-AR', { maximumFractionDigits: 1 }) : ''),
      line('Importe', money(quote.current_company_amount, quote.currency))
    ].filter(Boolean).join('\n');
  }

  async function quickAction(type) {
    const id = S.detailId;
    if (!id || !S.detail) return;
    if (type === 'edit') return editServiceById(id);
    if (type === 'view') {
      if (!canCorrect()) return;
      return typeof window.verServicioOperador === 'function' ? window.verServicioOperador(id) : notify('Servicios todavía se está cargando', 'warning');
    }
    if (type === 'copy') {
      try { await navigator.clipboard.writeText(detailSummaryText()); notify('Datos del servicio copiados', 'success'); }
      catch { notify('No se pudo copiar', 'error'); }
      return;
    }
    if (type === 'revert' || type === 'annul') return openRowAction(id, type);
  }

  // El detalle está al frente (no tapado por el editor, el remito o el mapa grande).
  function detailOnTop() {
    const head = document.querySelector('#screen-facturacion .ob-detail-head');
    if (!head) return false;
    const box = head.getBoundingClientRect();
    return head.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 6));
  }

  function detailMarkup() {
    const detail = S.detail;
    const service = detail.service || {};
    const quote = detail.current_quote || {};
    const cur = quote.currency;
    const delta = num(quote.billing_delta);
    const changed = Math.abs(delta) > .009;
    const separateTolls = quote.toll_billing_mode === 'separate' && num(quote.separate_toll_amount) > 0;
    const km = BD()?.kilometros(quote, service) || {};
    const kmNum = value => esc(num(value).toLocaleString('es-AR', { maximumFractionDigits: 1 }));
    const kmLine = km.facturable != null
      ? `<b>${ico('truck')}${kmNum(km.facturable)} km facturables</b>${km.ripio ? ` <span class="ob-km-split">(Asfalto ${kmNum(km.asfalto)} km · Ripio ${kmNum(km.ripio)} km)</span>` : ''}` : '';
    const id = String(S.detailId || service.service_id || '');
    const row = S.rows.find(item => String(item.service_id) === id) || {};
    const pricingError = row.pricing_error || quote.pricing_error || '';
    const selected = S.selected.has(id);
    const canSelect = canInvoice() && row.service_id && !pricingError;
    const hasRemito = Boolean(service.remito_id);
    const remito = hasRemito && window.RemitoPanel?.open
      ? `<button class="ob-button" type="button" data-ob="open-remito" data-remito-id="${esc(service.remito_id)}">${ico('file-text')}Ver remito</button>` : '';
    const pick = canSelect
      ? `<button class="ob-button ${selected ? '' : 'primary'} ob-detail-pick" type="button" data-ob="detail-toggle-select" aria-pressed="${selected}">${ico(selected ? 'check' : 'plus')}${selected ? 'En la factura' : 'Sumar a la factura'}</button>` : '';
    const fact = (label, value, cls = '') => value ? `<div class="ob-fact${cls}"><small>${label}</small><b>${value}</b></div>` : '';
    const facts = (...items) => { const html = items.join(''); return html ? `<div class="ob-facts">${html}</div>` : ''; };
    const placeBlock = (label, value) => { const p = placeParts(value); return `<div><small>${label}</small><b title="${esc(p.raw)}">${esc(p.top || '—')}</b>${p.sub ? `<span>${esc(p.sub)}</span>` : ''}</div>`; };
    const open = !isMobileView();
    const company = service.company_name || '';
    const alerts = [
      pricingError ? `<div class="ob-hero-change is-error">${ico('circle-alert')}<span><b>Error tarifario:</b> ${esc(pricingError)}. Corregilo antes de facturar.</span></div>` : '',
      changed ? `<div class="ob-hero-change">${ico('triangle-alert')}<span>La tarifa cambió desde el cierre (${esc(signedMoney(delta, cur))}).</span></div>` : '',
      !hasRemito ? `<div class="ob-hero-change">${ico('file-x')}<span>Este servicio no tiene remito cargado.</span></div>` : ''
    ].join('');

    const tile = (icon, label, value) => value ? `<div class="ob-tile"><span class="ob-tile-icon" aria-hidden="true">${ico(icon)}</span><div><small>${label}</small><b>${value}</b></div></div>` : '';
    const areaFact = `<section class="ob-tiles" aria-label="Info de Facturación">${tile('calendar', 'Fecha', service.scheduled_for ? esc(date(service.scheduled_for)) : '')}${tile('building-2', 'Prestadora', esc(company))}${tile('layers', 'Base', esc(service.billing_base_name || ''))}</section>${service.operator_notes ? `<div class="ob-note"><small>Notas del operador</small><p>${esc(service.operator_notes)}</p></div>` : ''}`;

    const areaCliente = facts(fact('Cliente', esc(service.customer_name || '')),
      fact('DNI / CUIT', esc(service.customer_tax_id || service.customer_document || '')),
      fact('Condición de IVA', esc(service.customer_tax_condition || '')),
      fact('Marca y modelo', esc(service.vehicle_make_model || '')), fact('Patente', esc(service.vehicle_plate || '')));

    const areaRecorrido = `<div class="ob-route">${placeBlock('Origen', service.origin)}<span class="ob-route-arrow" aria-hidden="true">${ico('chevron-right')}</span>${placeBlock('Destino', service.destination)}</div>
      ${kmLine ? `<p class="ob-km-line">${kmLine}</p>` : ''}`;
    const areaMapa = `${mapPillsMarkup(service, id)}<div class="ob-base-slot">${basePanelMarkup()}</div><div class="ob-map-slot" data-ob-map="${esc(id)}"></div>`;

    const areaDesglose = `${componentMarkup(quote)}
      ${separateTolls ? `<p class="ob-tariff">${ico('info')}<span>Más ${esc(money(quote.separate_toll_amount, cur))} de peajes que se facturan por separado.</span></p>` : ''}
      ${changed ? `<div class="ob-compare"><div><small>Al cierre</small><b class="ob-money">${esc(money(quote.stored_company_amount, cur))}</b></div><div><small>Con la tarifa de hoy</small><b class="ob-money">${esc(money(quote.current_company_amount, cur))}</b></div><div class="${delta > 0 ? 'is-up' : 'is-down'}"><small>Diferencia</small><b class="ob-money">${esc(signedMoney(delta, cur))}</b></div></div>` : ''}`;

    const revisions = Array.isArray(detail.revisions) ? detail.revisions : [];
    const tariff = `${esc(quote.rate_card_name || 'Sin tarifario')}${quote.rate_card_version ? ` · v${esc(quote.rate_card_version)}` : ''}${quote.contract_name ? ` · Contrato ${esc(quote.contract_name)}` : ''}`;
    const history = `<details class="ob-area ob-area-history" data-ob-area="history"><summary><span class="ob-area-title"><span class="ob-area-icon" aria-hidden="true">${ico('file-check')}</span><span class="ob-tariff-name">${tariff}</span></span><span class="ob-history-link">Historial de Facturación (${revisions.length})<span class="ob-area-chev" aria-hidden="true">${ico('chevron-down')}</span></span></summary><div class="ob-area-body">${revisionTimeline(revisions, cur)}</div></details>`;

    const fade = S.detailFade; S.detailFade = false;
    return `<aside class="ob-detail ob-detail-areas${fade ? ' is-stepping' : ''}" role="dialog" aria-modal="true" aria-labelledby="ob-detail-title" tabindex="-1">${detailHeadMarkup(service.service_order_number || service.service_number || 'Servicio', quickActionsMarkup())}<div class="ob-detail-body">
      ${alerts ? `<div class="ob-alerts">${alerts}</div>` : ''}<div class="ob-cols"><div class="ob-col">${areaFact}${detailArea('cliente', 'Cliente y Vehículo', areaCliente, true)}${detailArea('desglose', 'Desglose de costos', areaDesglose, open)}</div><div class="ob-col">${detailArea('recorrido', 'Recorrido', areaRecorrido, true)}${detailArea('mapa', 'Recorrido en mapa', areaMapa, open)}</div></div>${history}
    </div><footer class="ob-detail-foot"><small class="ob-foot-amount"><span class="ob-foot-icon" aria-hidden="true">${ico('trending-up')}</span>Importe a facturar <b class="ob-money">${esc(money(quote.current_company_amount, cur))}</b>${selected ? `<span class="ob-foot-picked">${esc(joinParts(selectionParts()))} en la factura</span>` : ''}</small><div>${remito}${pick}</div></footer></aside>`;
  }

  /* Mapa del recorrido: una sola instancia de Google Maps que se reutiliza al pasar de un servicio
     a otro (el div del mapa se guarda aparte y se vuelve a pegar después de cada render).
     En celular sólo se arma cuando se abre el área del mapa.
     Muestra Origen → Destino; con «Ver recorrido con bases», la vuelta completa. */
  const MAP = { el: null, map: null, layers: [], job: 0, routes: new Map(), Bubble: null };
  const FULL_ROUTE = 'base_origin_destination_base';
  const pointOf = (lat, lng) => lat == null || lng == null || lat === '' || lng === '' || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) ? null : { lat: Number(lat), lng: Number(lng) };
  const servicePoints = service => ({ origin: pointOf(service.origin_lat, service.origin_lng), destination: pointOf(service.destination_lat, service.destination_lng) });
  const routeKm = value => `${num(value).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`;
  const timeText = seconds => { const m = Math.round(num(seconds) / 60), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
  function routeNote(service) {
    if (service.driver_activated && service.activation_kind !== 'origin') return 'Activado con kilometraje manual: no hay un recorrido automático.';
    return 'Este servicio no tiene un recorrido calculado.';
  }
  function mapsHref(points) {
    const q = p => `${p.lat},${p.lng}`;
    if (!points.origin && !points.destination) return '';
    let href = 'https://www.google.com/maps/dir/?api=1&travelmode=driving';
    if (points.origin) href += `&origin=${encodeURIComponent(q(points.origin))}`;
    if (points.destination) href += `&destination=${encodeURIComponent(q(points.destination))}`;
    return href;
  }
  function mapPillsMarkup(service, id) {
    const points = servicePoints(service), both = points.origin && points.destination, href = mapsHref(points);
    return `<div class="ob-map-pills">
      ${canCorrect() ? `<button class="ob-pill" type="button" data-ob="base-edit" aria-expanded="${Boolean(S.baseEdit)}">${ico('warehouse')}Cambiar base</button>` : ''}
      ${both && !service.driver_activated ? `<button class="ob-pill" type="button" data-ob="map-bases" aria-pressed="${Boolean(S.mapBases)}">${ico('route')}Ver recorrido con bases</button>` : ''}
      <span class="ob-map-tools">${href ? `<a class="ob-button ob-icon-button" href="${href}" target="_blank" rel="noopener" title="Abrir en Google Maps" aria-label="Abrir en Google Maps">${ico('external-link')}</a><button class="ob-button ob-icon-button" type="button" data-ob="map-expand" data-service-id="${esc(id)}" title="Ampliar mapa" aria-label="Ampliar mapa">${ico('maximize-2')}</button>` : ''}</span>
    </div>`;
  }
  async function ensureRouteMap() {
    if (window.ServiceRouteMap) return window.ServiceRouteMap;
    try {
      if (!document.getElementById('service-route-map-css')) {
        const link = document.createElement('link');
        link.id = 'service-route-map-css'; link.rel = 'stylesheet'; link.href = '/service-route-map.css';
        document.head.appendChild(link);
      }
      if (typeof window.loadAuxiliosModule === 'function') await window.loadAuxiliosModule('service-route-map-js', '/service-route-map.js');
    } catch { /* se muestra el aviso de "sin recorrido" */ }
    return window.ServiceRouteMap || null;
  }

  /* Corta el trazado guardado (Base → Origen → Destino → Base) en sus tres tramos.
     Con los km de cada tramo se corta por distancia; si no están o no coinciden, por cercanía.
     Devuelve null cuando el trazado no es una vuelta completa (enganchados, activados, km manual). */
  function cutRoute(path, points, legs, SRM) {
    if (!SRM?.distance || path.length < 3 || !points.origin || !points.destination) return null;
    if (SRM.distance(path[0], path[path.length - 1]) > 700) return null;
    const near = (i, p) => SRM.distance(path[i], p) <= 700;
    const slice = (i, j) => [path.slice(0, i + 1), path.slice(i, j + 1), path.slice(j)];
    const meters = (Array.isArray(legs) ? legs : []).map(l => num(l.distanceMeters));
    if (meters.length === 3) {
      const acc = [0];
      for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + SRM.distance(path[i - 1], path[i]));
      const scale = acc[acc.length - 1] / (meters[0] + meters[1] + meters[2] || 1);
      const at = target => { let i = 0; while (i < acc.length - 1 && acc[i] < target) i++; return i && target - acc[i - 1] < acc[i] - target ? i - 1 : i; };
      const i = at(meters[0] * scale), j = at((meters[0] + meters[1]) * scale);
      if (near(i, points.origin) && near(j, points.destination)) return slice(i, j);
    }
    const parts = SRM.splitPath([...path], [{ point: path[0], name: 'Base' }, { point: points.origin, name: 'Origen' }, { point: points.destination, name: 'Destino' }, { point: path[path.length - 1], name: 'Base', return: true }]);
    return parts.length === 3 ? parts.map(p => p.points) : null;
  }

  async function fetchRoute(service, base) {
    const at = p => ({ latitude: p.lat, longitude: p.lng }), points = servicePoints(service);
    const { data, error } = await db().functions.invoke('maps-proxy', { body: {
      action: 'route', routeMode: FULL_ROUTE, base: at(base), origin: at(points.origin), destination: at(points.destination),
      departureTime: new Date(service.scheduled_for || Date.now()).toISOString()
    } });
    if (error || data?.error || !data?.polyline || !num(data.distanceMeters)) throw new Error('No se pudo calcular el recorrido. Probá de nuevo en un momento.');
    return data;
  }

  /* Recorrido completo del servicio con su base actual. Sirve el guardado si sale de esa base;
     si no (o si no hay), se consulta sin modificar nada. */
  async function fullRoute(service, stored) {
    const key = `${S.detailId}|${service.billing_base_name || ''}`;
    if (MAP.routes.has(key)) return MAP.routes.get(key);
    const { data, error } = await db().rpc('get_operator_service_context_v1', { p_company_id: service.company_id, p_scheduled_for: new Date(service.scheduled_for).toISOString() });
    if (error) throw error;
    const base = (data?.bases || []).find(b => b.name === service.billing_base_name);
    const point = base && pointOf(base.latitude, base.longitude);
    if (!point) throw new Error('La base de este servicio no tiene una ubicación cargada.');
    let route = stored;
    if (!stored.cut || window.ServiceRouteMap.distance(stored.path[0], point) > 700) {
      const fresh = await fetchRoute(service, point);
      route = routeModel(service, fresh.polyline, fresh.legs);
      if (!route.cut) throw new Error('No se pudo armar el recorrido con bases.');
    }
    route = { ...route, base: point };
    MAP.routes.set(key, route);
    return route;
  }

  function routeModel(service, polyline, legs) {
    const SRM = window.ServiceRouteMap, path = SRM.decode(polyline);
    return { path, legs: Array.isArray(legs) ? legs : [], cut: cutRoute(path, servicePoints(service), legs, SRM) };
  }

  async function mountMap(screen) {
    const slot = screen.querySelector('.ob-map-slot[data-ob-map]');
    const service = S.detail?.service;
    if (!slot || !service) return;
    const area = slot.closest('details');
    if (area && !area.open) { area.addEventListener('toggle', () => { if (area.open) mountMap(document.getElementById('screen-facturacion') || screen); }, { once: true }); return; }
    const SRM = await ensureRouteMap();
    if (!slot.isConnected) return;
    const points = servicePoints(service);
    if (!SRM?.loadSdk || (!service.route_polyline && !points.origin && !points.destination)) {
      slot.innerHTML = `<p class="ob-map-note">${esc(routeNote(service))}</p>`;
      return;
    }
    const job = ++MAP.job;
    slot.innerHTML = '<div class="ob-map-box"><div class="ob-map-loading">Cargando mapa…</div></div><div class="ob-map-info" aria-live="polite"></div>';
    try {
      const maps = await SRM.loadSdk();
      if (job !== MAP.job || !slot.isConnected) return;
      if (!MAP.el) { MAP.el = document.createElement('div'); MAP.el.className = 'ob-map-canvas'; }
      slot.querySelector('.ob-map-box').replaceChildren(MAP.el);
      if (!MAP.map) MAP.map = new maps.Map(MAP.el, { disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false });
      MAP.map.setOptions({ styles: SRM.mapStyle ? SRM.mapStyle() : undefined });
      maps.event.trigger(MAP.map, 'resize');
      await drawRoute();
    } catch (error) {
      if (job === MAP.job && slot.isConnected) slot.querySelector('.ob-map-box').innerHTML = `<p class="ob-map-note">${esc(error.message || 'No se pudo cargar el mapa.')}</p>`;
    }
  }

  function pinIcon(maps, label, fill, ink) {
    const wide = label.length > 1, w = wide ? 52 : 34;
    const shape = wide
      ? `<rect x="1" y="1" width="50" height="24" rx="12" fill="${fill}" stroke="${ink}" stroke-opacity=".35"/><path d="M21 25l5 8 5-8z" fill="${fill}"/>`
      : `<path d="M17 43C17 43 32 27 32 16A15 15 0 1 0 2 16C2 27 17 43 17 43Z" fill="${fill}" stroke="${ink}" stroke-opacity=".35"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="44" viewBox="0 0 ${w} 44">${shape}<text x="${w / 2}" y="${wide ? 17.5 : 21.5}" text-anchor="middle" font-family="DM Sans, Arial, sans-serif" font-size="${wide ? 12 : 15}" font-weight="700" fill="${ink}">${label}</text></svg>`;
    return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize: new maps.Size(w, 44), anchor: new maps.Point(w / 2, wide ? 33 : 43) };
  }

  /* Globo con km y tiempo apoyado sobre el recorrido. */
  function bubbleClass(maps) {
    if (MAP.Bubble) return MAP.Bubble;
    MAP.Bubble = class extends maps.OverlayView {
      constructor(point, text) { super(); this.point = point; this.el = document.createElement('div'); this.el.className = 'ob-map-bubble'; this.el.innerHTML = `${ico('truck')}<span>${esc(text)}</span>`; }
      onAdd() { this.getPanes().floatPane.appendChild(this.el); }
      draw() { const p = this.getProjection().fromLatLngToDivPixel(new maps.LatLng(this.point.lat, this.point.lng)); if (p) { this.el.style.left = `${p.x}px`; this.el.style.top = `${p.y}px`; } }
      onRemove() { this.el.remove(); }
    };
    return MAP.Bubble;
  }

  async function drawRoute() {
    const screen = document.getElementById('screen-facturacion');
    const service = S.detail?.service, info = screen?.querySelector('.ob-map-info');
    const preview = S.baseEdit?.preview?.route || null;
    const withBases = Boolean(preview || S.mapBases) && !service?.driver_activated;
    screen?.querySelector('[data-ob="map-bases"]')?.setAttribute('aria-pressed', String(Boolean(S.mapBases)));
    if (!service || !info || !MAP.map || !window.google?.maps) return;
    const maps = window.google.maps, id = S.detailId, token = MAP.draw = (MAP.draw || 0) + 1;
    const points = servicePoints(service);
    const stored = routeModel(service, service.route_polyline, service.route_legs);
    let route = preview || stored, failed = '';
    if (withBases && !preview) {
      info.innerHTML = '<p class="ob-map-hint">Armando el recorrido con bases…</p>';
      try { route = await fullRoute(service, stored); } catch (error) { failed = error.message || 'No se pudo armar el recorrido con bases.'; }
      if (token !== MAP.draw || id !== S.detailId || !info.isConnected) return;
    }
    const full = withBases && !failed;
    MAP.layers.forEach(layer => layer.setMap(null));
    MAP.layers = [];
    const css = getComputedStyle(screen.querySelector('.ob-detail'));
    const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    const accent = color('--ax-accent', '#f5a623'), ink = color('--ax-accent-fg', '#1a1203'), soft = color('--ax-info', '#6aa6ee');
    const bounds = new maps.LatLngBounds();
    const line = (path, options) => { if (path.length < 2) return; path.forEach(p => bounds.extend(p)); MAP.layers.push(new maps.Polyline({ map: MAP.map, path, strokeColor: accent, strokeWeight: 5, clickable: false, zIndex: 2, ...options })); };
    const pin = (label, point, title, fill, zIndex) => { if (!point) return; bounds.extend(point); MAP.layers.push(new maps.Marker({ map: MAP.map, position: point, title, zIndex, icon: pinIcon(maps, label, fill, ink) })); };
    if (full && route.cut) {
      line(route.cut[0], { strokeColor: soft, strokeWeight: 4, zIndex: 1 });
      line(route.cut[2], { strokeColor: soft, strokeOpacity: 0, zIndex: 1, icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: soft, scale: 3 }, offset: '0', repeat: '14px' }] });
      line(route.cut[1], {});
      pin('Base', route.base || route.path[0], preview ? S.baseEdit.preview.base.name : service.billing_base_name || 'Base', soft, 3);
    } else line(route.cut ? route.cut[1] : route.path, {});
    pin('A', points.origin, 'Origen', accent, 5);
    pin('B', points.destination, 'Destino', accent, 4);
    // Con las bases a la vista los km van en la referencia de abajo: el globo taparía los puntos.
    const leg = !full && route.cut && route.legs.length === 3 ? route.legs[1] : null;
    if (leg && num(leg.distanceMeters) && route.cut[1].length > 1) {
      const Bubble = bubbleClass(maps), bubble = new Bubble(route.cut[1][Math.floor(route.cut[1].length / 2)], `${routeKm(leg.distanceMeters / 1000)} · ${timeText(leg.durationSeconds)}`);
      bubble.setMap(MAP.map); MAP.layers.push(bubble);
    }
    if (!bounds.isEmpty()) { MAP.map.setOptions({ maxZoom: 15 }); MAP.map.fitBounds(bounds, 48); maps.event.addListenerOnce(MAP.map, 'idle', () => MAP.map.setOptions({ maxZoom: null })); }
    const legs = route.legs;
    info.innerHTML = failed ? `<p class="ob-map-note">${esc(failed)}</p>`
      : full && legs.length === 3 ? `<ul class="ob-legs"><li><i class="is-out"></i>Base → Origen <b>${esc(routeKm(legs[0].distanceMeters / 1000))}</b></li><li><i></i>Origen → Destino <b>${esc(routeKm(legs[1].distanceMeters / 1000))}</b></li><li><i class="is-back"></i>Destino → Base <b>${esc(routeKm(legs[2].distanceMeters / 1000))}</b></li><li class="is-total">Total <b>${esc(routeKm(legs.reduce((t, l) => t + num(l.distanceMeters), 0) / 1000))}</b></li></ul>`
      : !route.path.length ? '<p class="ob-map-note">Sin trazado guardado: se muestran sólo el origen y el destino.</p>' : '';
  }

  /* Cambiar base: se elige la base, se ve cómo quedan los km y el importe, y recién ahí se guarda.
     Usa la misma corrección que «Modificar», así queda auditada igual. */
  function baseBlocker(ctx) {
    const s = ctx.service || {};
    if (ctx.mode !== FULL_ROUTE) return 'Los km de esta prestadora no se calculan saliendo y volviendo a la base.';
    if (s.driver_activated) return 'Es un servicio activado: sus km no salen del recorrido completo.';
    if (ctx.chain?.previous || ctx.chain?.next) return 'Está enganchado con otro servicio: sus km dependen de los dos.';
    if (ctx.relay) return 'Tiene relevo: sus km dependen de los dos tramos.';
    if (!servicePoints(s).origin || !servicePoints(s).destination) return 'Le faltan las coordenadas del origen o del destino.';
    return '';
  }
  function basePanelMarkup() {
    const e = S.baseEdit;
    if (!e) return '';
    const cancel = '<button class="ob-button" type="button" data-ob="base-cancel">Cancelar</button>';
    if (e.loading) return '<div class="ob-base-panel"><p class="ob-map-hint">Buscando las bases de la prestadora…</p></div>';
    if (e.blocked) return `<div class="ob-base-panel"><p>${esc(e.blocked)} Cambiá la base desde Modificar, donde también podés revisar los km.</p><div class="ob-base-foot">${cancel}<button class="ob-button primary" type="button" data-ob="base-modify">Modificar servicio</button></div></div>`;
    if (!e.bases) return `<div class="ob-base-panel"><p class="ob-base-error">${esc(e.error)}</p><div class="ob-base-foot">${cancel}</div></div>`;
    const options = e.bases.map(b => {
      const id = String(b.base_id), current = id === e.current;
      return `<button class="ob-base-option" type="button" data-ob="base-pick" data-base-id="${esc(id)}" title="Distancia en línea recta" aria-pressed="${id === e.pick}" ${current || e.saving || !b.point ? 'disabled' : ''}><b>${esc(b.name)}</b><small>${current ? 'Base actual' : b.point ? `a ${esc(routeKm(b.away))} del origen` : 'Sin ubicación cargada'}</small></button>`;
    }).join('');
    const p = e.preview, cur = S.detail?.current_quote?.currency;
    const cell = (label, before, after) => `<div><small>${label}</small><span>${esc(before)}</span><b>${esc(after)}</b></div>`;
    const result = e.busy ? '<p class="ob-map-hint">Calculando km e importe con esa base…</p>'
      : p ? `<div class="ob-base-compare">${cell('Base', p.from, p.base.name)}${cell('Km del servicio', routeKm(p.kmBefore), routeKm(p.km))}${cell('Importe a facturar', money(p.amountBefore, cur), money(p.amount, cur))}</div>${p.manual ? '<p class="ob-base-warn">Los km de este servicio se habían ajustado a mano. Si guardás, se reemplazan por los del recorrido nuevo.</p>' : ''}<p class="ob-map-hint">Los peajes cargados no cambian.</p>` : '';
    return `<div class="ob-base-panel" role="group" aria-label="Cambiar base"><div class="ob-base-list">${options}</div>${result}${e.error ? `<p class="ob-base-error" role="alert">${esc(e.error)}</p>` : ''}<div class="ob-base-foot">${cancel}<button class="ob-button primary" type="button" data-ob="base-save" ${p && !e.busy && !e.saving ? '' : 'disabled'}>${e.saving ? 'Guardando…' : 'Guardar base'}</button></div></div>`;
  }
  function paintBase() {
    const screen = document.getElementById('screen-facturacion'), slot = screen?.querySelector('.ob-base-slot');
    if (!slot) return;
    slot.innerHTML = basePanelMarkup();
    screen.querySelector('[data-ob="base-edit"]')?.setAttribute('aria-expanded', String(Boolean(S.baseEdit)));
  }
  function closeBaseEdit() {
    if (!S.baseEdit || S.baseEdit.saving) return;
    const redraw = S.baseEdit.preview;
    S.baseEdit = null;
    paintBase();
    document.querySelector('#screen-facturacion [data-ob="base-edit"]')?.focus({ preventScroll: true });
    if (redraw) drawRoute();
  }
  async function openBaseEdit() {
    if (!canCorrect() || !S.detail) return;
    const id = S.detailId, edit = S.baseEdit = { loading: true };
    paintBase();
    try {
      const ask = async (name, args) => { const { data, error } = await db().rpc(name, args); if (error) throw error; return data; };
      const [ctx, chain, relay, SRM] = await Promise.all([
        ask('get_operator_billing_service_edit_context_v1', { p_service_id: id }),
        ask('get_operator_service_chain_v1', { p_service_id: id }),
        ask('get_operator_service_relay_v1', { p_service_id: id }),
        ensureRouteMap()
      ]);
      const s = ctx?.service;
      if (!s) throw new Error('No se pudo leer el servicio.');
      if (!SRM?.distance) throw new Error('No se pudo cargar el mapa. Actualizá la página.');
      const conf = await ask('get_operator_service_context_v1', { p_company_id: s.company_id, p_scheduled_for: new Date(s.scheduled_for).toISOString() });
      if (S.baseEdit !== edit) return;
      edit.ctx = ctx;
      edit.current = String(s.billing_base_id || '');
      edit.blocked = baseBlocker({ service: s, chain, relay, mode: conf?.billing?.route_mode });
      const origin = servicePoints(s).origin;
      edit.bases = (conf?.bases || []).map(b => { const point = pointOf(b.latitude, b.longitude); return { ...b, point, away: point && origin ? SRM.distance(point, origin) / 1000 : Infinity }; }).sort((a, b) => a.away - b.away);
    } catch (error) {
      edit.error = error.message || 'No se pudieron consultar las bases.';
    }
    edit.loading = false;
    if (S.baseEdit === edit) paintBase();
  }
  async function pickBase(baseId) {
    const edit = S.baseEdit, base = edit?.bases?.find(b => String(b.base_id) === String(baseId));
    if (!base?.point || edit.saving) return;
    const s = edit.ctx.service, job = edit.job = (edit.job || 0) + 1;
    Object.assign(edit, { pick: String(baseId), busy: true, error: '', preview: null });
    paintBase();
    const stale = () => S.baseEdit !== edit || edit.job !== job;
    try {
      const data = await fetchRoute(s, base.point);
      if (stale()) return;
      const total = Math.round(num(data.distanceMeters) / 100) / 10;
      const gravel = Math.min(num(s.estimated_gravel_km), total), asphalt = Math.round((total - gravel) * 10) / 10;
      const asphaltBefore = num(s.estimated_asphalt_km ?? s.estimated_distance_km), gravelBefore = num(s.estimated_gravel_km);
      const items = (edit.ctx.items || []).filter(i => i.item_role === 'secondary').map(i => ({ concept_id: i.concept_id, quantity: num(i.quantity) || 1 }));
      const quote = async (baseRef, a, g) => {
        const { data: q, error } = await db().rpc('calculate_operator_service_quote_v3_km_v1', { p_company_id: s.company_id, p_base_id: baseRef, p_scheduled_for: new Date(s.scheduled_for).toISOString(), p_category_id: s.primary_concept_id, p_items: items, p_asphalt_km: a, p_gravel_km: g, p_toll_amount: 0, p_is_holiday: Boolean(s.is_holiday) });
        if (error) throw error;
        if (q?.company_estimated_total == null) throw new Error('No se pudo calcular el importe con esa base.');
        return num(q.company_estimated_total);
      };
      // Los peajes no cambian: al importe de hoy se le suma sólo la diferencia entre las dos bases.
      const [before, after] = await Promise.all([quote(s.billing_base_id, asphaltBefore, gravelBefore), quote(base.base_id, asphalt, gravel)]);
      if (stale()) return;
      const amountBefore = num(S.detail?.current_quote?.current_company_amount), kmBefore = asphaltBefore + gravelBefore;
      edit.preview = {
        base, data, asphalt, gravel, km: total, kmBefore, amountBefore, amount: Math.round((amountBefore + after - before) * 100) / 100,
        from: S.detail?.service?.billing_base_name || 'Sin base',
        manual: num(s.route_distance_meters) > 0 && Math.abs(num(s.route_distance_meters) / 1000 - kmBefore) > 1,
        route: { ...routeModel(s, data.polyline, data.legs), base: base.point }
      };
    } catch (error) {
      if (stale()) return;
      edit.error = error.message || 'No se pudo calcular el cambio de base.';
    }
    edit.busy = false;
    paintBase();
    drawRoute();
  }
  async function saveBase() {
    const edit = S.baseEdit, p = edit?.preview, id = S.detailId;
    if (!p || edit.busy || edit.saving || !canCorrect()) return;
    edit.saving = true; edit.error = '';
    paintBase();
    try {
      const { error } = await db().rpc('update_operator_billing_service_v2_km_v1', {
        p_service_id: id,
        p_payload: {
          billing_base_id: p.base.base_id, estimated_asphalt_km: p.asphalt, estimated_gravel_km: p.gravel,
          route_distance_meters: num(p.data.distanceMeters), route_duration_seconds: num(p.data.durationSeconds),
          route_provider: p.data.provider || 'google_routes', route_calculated_at: new Date().toISOString(), route_legs: p.data.legs || []
        },
        p_reason: `Cambio de base desde Facturación: ${p.from} → ${p.base.name}`
      });
      if (error) throw error;
    } catch (error) {
      edit.saving = false;
      edit.error = error.message || 'No se pudo guardar la base.';
      return paintBase();
    }
    // El trazado es sólo para el mapa: si no se guarda, se vuelve a consultar cuando haga falta.
    try { const { error } = await db().rpc('set_operator_service_route_v1', { p_service_id: id, p_polyline: p.data.polyline }); if (error) console.warn('No se guardó el trazado', error.message); } catch (error) { console.warn('No se guardó el trazado', error); }
    MAP.routes.clear();
    edit.saving = false;
    confirmar('Base cambiada', `${p.base.name} · ${routeKm(p.km)}`);
    if (S.baseEdit === edit) S.baseEdit = null;
    await load({ force: true });
    if (S.detailId === id) await openDetail(id);
  }


  /* Cada render redibuja la mesa entera: se conserva el scroll de la tabla y el foco del
     control que se usó, así tildar una fila no te manda al principio. */
  function captureView(screen) {
    const wrap = screen.querySelector('.ob-table-wrap');
    const active = document.activeElement;
    const key = active && screen.contains(active)
      ? ['data-ob-select', 'data-ob-toll-select', 'data-ob-excess-select', 'data-ob-extra-filter', 'data-ob-tab', 'data-ob']
        .map(name => active.hasAttribute(name) ? `[${name}="${CSS.escape(active.getAttribute(name))}"]` : '').find(Boolean)
      : '';
    // El buscador se redibuja con cada carga: se guarda dónde estaba el cursor para que
    // se pueda seguir tipeando sin volver a tocar el campo.
    const search = active && active.id === 'ob-search' && screen.contains(active)
      ? { start: active.selectionStart, end: active.selectionEnd, dir: active.selectionDirection }
      : null;
    return { top: wrap?.scrollTop || 0, left: wrap?.scrollLeft || 0, focus: search ? '#ob-search' : (key || ''), search, tab: S.tab };
  }
  function restoreView(screen, view) {
    if (!view) return;
    const wrap = screen.querySelector('.ob-table-wrap');
    if (wrap && view.tab === S.tab) { wrap.scrollTop = view.top; wrap.scrollLeft = view.left; }
    if (view.focus) screen.querySelector(view.focus)?.focus({ preventScroll: true });
    if (view.search) {
      const input = screen.querySelector('#ob-search');
      if (input && document.activeElement === input) {
        const len = input.value.length;
        try { input.setSelectionRange(Math.min(view.search.start ?? len, len), Math.min(view.search.end ?? len, len), view.search.dir || 'none'); } catch (_) { /* type=search sin selección */ }
      }
    }
  }

  /* Montos que cambian (selección, resumen) se deslizan del valor anterior al nuevo.
     Con movimiento reducido se muestran directo. */
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const tweenMemory = new Map();
  function tweenAmounts(screen) {
    screen.querySelectorAll('[data-ob-tween]').forEach((el, index) => {
      const key = el.closest('[data-ob-tween-key]')?.dataset.obTweenKey || `${S.tab}:${index}`;
      const to = num(el.dataset.obTween), from = tweenMemory.has(key) ? tweenMemory.get(key) : 0;
      tweenMemory.set(key, to);
      if (reducedMotion() || from === to || typeof requestAnimationFrame !== 'function') return;
      const cur = el.dataset.obCurrency || 'ARS', start = performance.now(), dur = 520;
      const frame = now => {
        if (!el.isConnected) return;
        const p = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = money(from + (to - from) * e, cur);
        if (p < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }

  const tabButton = (key, label, count, picked) => `<button class="ob-tab ${S.tab === key ? 'active' : ''}" type="button" data-ob-tab="${key}">${label}${count ? ` <span class="ob-tab-count">${count}</span>` : ''}${picked ? `<span class="ob-tab-picked" title="${picked} seleccionados">${picked}</span>` : ''}</button>`;

  function render() {
    const screen = ensureShell();
    if (!screen) return;
    const view = screen.firstElementChild ? captureView(screen) : null;
    if (S.renderedTab !== S.tab) { S.extrasShown = false; S.tabChanged = Boolean(S.renderedTab); S.renderedTab = S.tab; }
    if (!S.invoiceOpen) S.invoiceShown = false;
    closeRowActionMenu();
    window.AuxFilters?.bind(screen, onFilterChange, clearFilters);
    document.querySelector('.topbar-right #obx-wrap')?.remove();
    // Servicios: aparece al tildar servicios. Peajes: siempre que haya peajes con estos filtros.
    const excelControl = (S.tab === 'tolls' ? (S.tollRows || []).length : S.tab === 'extras' ? (S.extraRows || []).length : S.selected.size)
      ? `<div id="obx-wrap" class="obx-wrap"><button type="button" class="obx-trigger" id="obx-trigger" aria-haspopup="menu" aria-expanded="false" data-ob="excel-toggle">${ico('download')}Excel</button></div>`
      : '';
    const overlayOpen = S.invoiceOpen || S.rowAction || S.detail || S.detailLoading;
    const overlay = S.rowAction
      ? confirmActionMarkup()
      : S.invoiceOpen
        ? invoiceModalMarkup()
        : S.detailLoading
          ? `<aside class="ob-detail ob-detail-areas${S.detailEnter ? ' is-entering' : ''}" aria-busy="true" aria-label="Cargando detalle">${detailHeadMarkup(orderCode(rowById(S.detailId)) || 'Servicio')}<div class="ob-detail-body"><div class="ob-cols"><div class="ob-col"><div class="ob-skel" style="height:150px"></div><div class="ob-skel" style="height:90px"></div><div class="ob-skel" style="height:220px"></div></div><div class="ob-col"><div class="ob-skel" style="height:380px"></div></div></div></div></aside>`
          : S.detail ? detailMarkup() : '';
    // Centrado para la factura y para el confirmar; el detalle va pegado a la
    // derecha, que es de donde sale.
    const backdropClass = S.invoiceOpen ? ' ob-invoice-backdrop' : S.rowAction ? ' ob-confirm-backdrop' : '';
    screen.innerHTML = `<div class="ob-shell">
      <div class="ob-toolbar"><div class="ob-tabs" role="tablist" aria-label="Qué facturar">${tabButton('services', 'Servicios', serviceRows().length, S.tab === 'services' ? 0 : S.selected.size)}${tabButton('tolls', 'Peajes', S.tollRows.length, S.tab === 'tolls' ? 0 : S.selectedTolls.size)}${tabButton('extras', 'Adicionales', (S.extraRows || []).length, S.tab === 'extras' ? 0 : S.selectedExcesses.size)}${tabButton('private', 'Particulares', (S.privRows || []).length, 0)}</div>
      <div class="ob-filters auxf-bar">${filtersMarkup()}<button class="ob-button ob-columns${colsFor(S.tab).isCustom() ? ' is-custom' : ''}" type="button" data-ob="columns" title="Columnas" aria-label="Columnas">${ico('sliders-horizontal')}Columnas</button>${excelControl}<button class="ob-button ob-filter-action" type="button" data-ob="refresh" title="Actualizar" aria-label="Actualizar">${ico('refresh-cw')}Actualizar</button></div></div>
      ${selectionMarkup()}<div class="ob-table-card${S.tabChanged ? ' is-switching' : ''}">${S.loading ? '<div class="ob-empty ob-loading"><span class="ob-spinner" aria-hidden="true"></span>Actualizando Facturación…</div>' : tableMarkup()}</div>
      <div id="ob-detail-backdrop" class="ob-detail-backdrop${backdropClass}" ${overlayOpen ? '' : 'hidden'}>${overlay}</div>
    </div>`;
    S.tabChanged = false;
    if (S.detailEnter && S.detailLoading) S.detailEnter = false;
    restoreView(screen, view);
    tweenAmounts(screen);
    if (S.detail) mountMap(screen);
    document.dispatchEvent(new CustomEvent('auxilios:billing-rendered'));
    refreshChainGaps();
  }

  /* Adicionales v2 trae quién cobra y el estado de facturación de cada excedente, sin
     duplicar planificado y real. Si la base todavía no tiene la v2, se usa la v1 (sólo lectura). */
  async function loadExtras(params) {
    const v2 = await db().rpc('list_operator_billing_extras_v2', params);
    if (!v2.error) return v2;
    const v1 = await db().rpc('list_operator_billing_extras_v1', params);
    if (v1.error || !Array.isArray(v1.data)) return v1;
    return { data: v1.data.map(row => ({ ...row, line_key: row.excess_charge_id, invoiceable: false })), error: null };
  }

  async function load(opts) {
    if (!db() || !canRead()) return;
    const force = !!(opts && opts.force);
    // Si ya hay una carga en curso (por ejemplo, seguiste tipeando), se vuelve a buscar
    // apenas termine, con lo último que escribiste.
    if (S.loading) { S.reloadQueued = true; return; }
    const bounds = window.AuxFilters ? window.AuxFilters.periodBounds(S.periodSel) : periodBounds(S.period);
    const cacheKey = JSON.stringify([S.company || '', bounds.start || '', bounds.end || '']);
    const hit = loadCache.get(cacheKey);
    if (!force && hit && Date.now() - hit.at < CACHE_MS) {
      Object.assign(S, hit.data);
      applyLocalFilters();
      render();
      return;
    }
    if (force) loadCache.clear();
    S.loading = true;
    S.reloadQueued = false;
    window.AuxiliosKmRounding?.load();
    render();
    try {
      const [services, tolls, privs, extras] = await Promise.all([
        db().rpc('list_operator_billing_services_v3_km_v1', { p_search: null, p_company_id: S.company || null, p_period_start: bounds.start, p_period_end: bounds.end }),
        db().rpc('list_operator_billing_tolls_v2', { p_search: null, p_company_id: S.company || null, p_period_start: bounds.start, p_period_end: bounds.end }),
        db().rpc('list_operator_billing_private_v1_km_v1', { p_search: null, p_period_start: bounds.start, p_period_end: bounds.end }),
        loadExtras({ p_search: null, p_company_id: S.company || null, p_period_start: bounds.start, p_period_end: bounds.end })
      ]);
      if (services.error) throw services.error;
      if (tolls.error) throw tolls.error;
      S.allRows = Array.isArray(services.data?.rows) ? services.data.rows : [];
      S.filters = {
        companies: (Array.isArray(services.data?.filters?.companies) ? services.data.filters.companies : []).filter(c => !(c && (c.client_kind === 'particular' || /^particulares$/i.test(String(c.company_name || c.trade_name || '').trim())))),   // "Particulares" no es una prestadora
        periods: Array.isArray(services.data?.filters?.periods) ? services.data.filters.periods : []
      };
      S.allTollRows = Array.isArray(tolls.data?.rows) ? tolls.data.rows : [];
      // Particulares y Adicionales: si su consulta falla, el resto de Facturación sigue.
      S.allPrivRows = !privs.error && Array.isArray(privs.data) ? privs.data : [];
      S.allExtraRows = !extras.error && Array.isArray(extras.data) ? extras.data : [];
      S.tollTotal = num(tolls.data?.total_amount);
      loadCache.set(cacheKey, { at: Date.now(), data: { allRows: S.allRows, filters: S.filters, allTollRows: S.allTollRows, allPrivRows: S.allPrivRows, allExtraRows: S.allExtraRows, tollTotal: S.tollTotal } });
      if (loadCache.size > 8) loadCache.delete(loadCache.keys().next().value);
      applyLocalFilters();
    } catch (error) {
      notify(error.message || 'No se pudo cargar Facturación', 'error');
      S.rows = [];
      S.tollRows = [];
      S.allRows = [];
      S.allTollRows = [];
      S.tollTotal = 0;
      clearSelection();
    } finally {
      S.loading = false;
      render();
      if (S.reloadQueued) { S.reloadQueued = false; load(); }
    }
  }

  /* Lo llama el editor de Servicios al guardar: la lista se pide de nuevo (sin la memoria de
     2 minutos) y, si el detalle seguía abierto, se actualiza con lo que se acaba de corregir. */
  async function reloadAfterEdit() {
    const id = S.detailId;
    loadCache.clear();
    await load({ force: true });
    if (id && S.detail && S.detailId === id) await openDetail(id);
  }

  async function openDetail(id) {
    if (!id) return;
    const token = (S.detailToken || 0) + 1;
    S.detailToken = token;
    S.invoiceOpen = false;
    S.detailEnter = !S.detailId;   // el panel se desliza sólo al abrirse, no al pasar de un servicio a otro
    S.detail = null;
    S.detailId = String(id);
    S.baseEdit = null;
    S.detailLoading = true;
    S.rowAction = null;
    render();
    try {
      // v5 suma el recorrido y los peajes por cruce; si la base todavía no la tiene, se usa la v4.
      let { data, error } = await db().rpc('get_operator_billing_service_detail_v5_km_v1', { p_service_id: id });
      if (error && /does not exist|Could not find|schema cache/i.test(error.message || '')) ({ data, error } = await db().rpc('get_operator_billing_service_detail_v4_km_v1', { p_service_id: id }));
      if (S.detailToken !== token) return;
      if (error) throw error;
      S.detail = data;
    } catch (error) {
      if (S.detailToken !== token) return;
      notify(error.message || 'No se pudo abrir el detalle', 'error');
      S.detail = null;
    } finally {
      if (S.detailToken === token) {
        S.detailLoading = false;
        render();
        document.querySelector('#screen-facturacion .ob-detail')?.focus({ preventScroll: true });
      }
    }
  }

  function stepDetail(step) {
    const nav = detailNav();
    const target = step < 0 ? nav.prev : nav.next;
    if (target) { S.detailFade = true; openDetail(target.service_id); }
  }

  function openRowAction(id, type) {
    if (type === 'annul' && !canCorrect()) return notify('Sin permiso para anular', 'error');
    if (type === 'revert' && !canRevert()) return notify('Sin permiso para revertir Facturación', 'error');
    if (!rowById(id).service_id) return notify('Ese servicio ya no está en la mesa de Facturación', 'warning');
    S.rowAction = { id: String(id), type: type, busy: false };
    render();
  }

  function closeDetail() {
    const id = S.detailId;
    S.detailToken = (S.detailToken || 0) + 1;
    S.detail = null;
    S.baseEdit = null;
    S.detailId = null;
    S.detailLoading = false;
    render();
    // El foco vuelve a la fila que se estaba viendo.
    if (id) document.querySelector(`#screen-facturacion [data-ob-open="${CSS.escape(String(id))}"]`)?.focus({ preventScroll: false });
  }

  function toggleSelection(id, on) {
    const row = S.rows.find(item => String(item.service_id) === String(id));
    if (!row || row.pricing_error || S.invoiceBusy) return;
    if (on) S.selected.add(String(id)); else S.selected.delete(String(id));
    render();
  }

  function toggleAll(on) {
    if (S.invoiceBusy) return;
    const rows = serviceRows().filter(row => !row.pricing_error);
    if (on) rows.forEach(row => S.selected.add(String(row.service_id)));
    else rows.forEach(row => S.selected.delete(String(row.service_id)));
    render();
  }

  function toggleTollSelection(id, on) {
    const row = S.tollRows.find(item => String(item.service_toll_id) === String(id));
    if (!row || row.invoiceable === false || S.invoiceBusy) return;
    if (on) S.selectedTolls.add(String(id)); else S.selectedTolls.delete(String(id));
    render();
  }

  function toggleAllTolls(on) {
    if (S.invoiceBusy) return;
    if (on) S.tollRows.forEach(row => S.selectedTolls.add(String(row.service_toll_id)));
    else S.tollRows.forEach(row => S.selectedTolls.delete(String(row.service_toll_id)));
    render();
  }

  function toggleExcessSelection(id, on) {
    if (S.invoiceBusy || !canInvoice() || !excessGroups().has(String(id))) return;
    if (on) S.selectedExcesses.add(String(id)); else S.selectedExcesses.delete(String(id));
    render();
  }

  function toggleAllExcesses(on) {
    if (S.invoiceBusy || !canInvoice()) return;
    for (const id of excessGroups(visibleExtraRows()).keys()) on ? S.selectedExcesses.add(id) : S.selectedExcesses.delete(id);
    render();
  }

  function addRelatedExcesses() {
    const related = relatedPendingExcesses();
    if (!related.length || S.invoiceBusy) return;
    related.forEach(g => S.selectedExcesses.add(g.service_id));
    notify(`${plural(related.length, 'excedente sumado', 'excedentes sumados')} a la factura`, 'success');
    render();
  }

  function validateSelection() {
    const services = selectedRows();
    const tolls = selectedTollRows();
    if (!services.length && !tolls.length && !S.selectedExcesses.size) return 'Seleccioná al menos un servicio, peaje o excedente';
    if (selectedExcessGroups().length !== S.selectedExcesses.size) return 'La selección contiene excedentes que ya no están disponibles para facturar';
    if (!services.every(row => ['pending', 'reviewed'].includes(row.billing_status))) return 'La selección contiene servicios que ya no están disponibles para facturar';
    if (services.some(row => row.pricing_error)) return 'Corregí los errores tarifarios antes de facturar';
    if (tolls.some(row => row.invoiceable === false)) return 'La selección contiene peajes que ya no están disponibles para facturar';
    if (selectedCompanies().size !== 1) return 'Para facturar, seleccioná conceptos de una sola prestadora';
    if (selectedCurrencies().size !== 1) return 'Para facturar, seleccioná conceptos de una sola moneda';
    return '';
  }

  function openInvoice() {
    if (!canInvoice() || S.invoiceBusy) return;
    const error = validateSelection();
    if (error) return notify(error, 'warning');
    S.detail = null;
    S.rowAction = null;
    S.invoiceForm = freshInvoiceForm();
    S.invoiceOpen = true;
    render();
  }

  function closeInvoice() {
    if (S.invoiceBusy) return;
    S.invoiceOpen = false;
    S.invoiceForm = null;
    render();
  }

  function validateInvoiceForm() {
    const form = S.invoiceForm || {};
    if (!['FA', 'FB', 'FC'].includes(form.document_type)) return 'Tipo de comprobante inválido';
    if (!/^\d+$/.test(String(form.point_of_sale || ''))) return 'Ingresá el punto de venta usando sólo números';
    if (!/^\d+$/.test(String(form.document_number || ''))) return 'Ingresá el número de factura usando sólo números';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(form.issued_on || ''))) return 'Ingresá una fecha de emisión válida';
    return '';
  }

  async function createInvoice() {
    if (!canInvoice() || S.invoiceBusy) return;
    if (!S.invoiceOpen) return openInvoice();
    const selectionError = validateSelection();
    if (selectionError) return notify(`${selectionError}. Actualizá Facturación e intentá nuevamente`, 'warning');
    const formError = validateInvoiceForm();
    if (formError) return notify(formError, 'warning');

    const serviceIds = selectedRows().map(row => String(row.service_id));
    const tollIds = selectedTollRows().map(row => String(row.service_toll_id));
    const excessIds = selectedExcessGroups().map(g => g.service_id);
    const form = S.invoiceForm;
    S.invoiceBusy = true;
    render();
    try {
      const payload = {
        p_service_ids: serviceIds,
        p_service_toll_ids: tollIds,
        p_document_type: form.document_type,
        p_point_of_sale: form.point_of_sale.trim(),
        p_document_number: form.document_number.trim(),
        p_issued_on: form.issued_on,
        p_notes: form.notes.trim() || null
      };
      // Con excedentes de la Prestadora se usa la v5; sin ellos, la factura de siempre.
      const { data, error } = excessIds.length
        ? await db().rpc('create_operator_invoice_v5_km_v1', { ...payload, p_excess_service_ids: excessIds })
        : await db().rpc('create_operator_invoice_v4_km_v1', payload);
      if (error) throw error;
      S.invoiceOpen = false;
      S.invoiceForm = null;
      clearSelection();
      const created = [
        `${data?.service_count || 0} servicios`, `${data?.toll_count || 0} peajes`,
        data?.excess_count ? `${data.excess_count} excedentes` : ''
      ].filter(Boolean).join(' · ');
      notify(`${data?.invoice_number || 'Factura'} creada · ${created}`, 'success');
      await load({ force: true });
      if (window.OperatorInvoices?.open) window.OperatorInvoices.open(data?.invoice_id || null);
    } catch (error) {
      notify(error.message || 'No se pudo crear la factura', 'error');
    } finally {
      S.invoiceBusy = false;
      render();
    }
  }

  async function confirmAdminAction() {
    if (!S.rowAction || S.rowAction.busy) return;
    const { id, type } = S.rowAction;
    const label = rowById(id).service_order_number || rowById(id).service_number || 'El servicio';
    if (type === 'no-invoice') {
      const reason = (document.querySelector('[data-ob-sin-factura-nota]')?.value || '').trim();
      S.rowAction.reason = reason;
      S.rowAction.busy = true;
      render();
      try {
        const { error } = await db().rpc('close_private_billing_without_invoice_v1', { p_service_id: id, p_reason: reason || null });
        if (error) throw error;
        S.rowAction = null;
        clearSelection();
        await load({ force: true });
        confirmar('Cerrado sin factura', `${label} salió de Facturación.`);
      } catch (error) {
        if (S.rowAction) S.rowAction.busy = false;
        notify(error.message || 'No se pudo cerrar sin factura', 'error');
        render();
      }
      return;
    }
    S.rowAction.busy = true;
    render();
    try {
      const rpc = type === 'annul' ? 'annul_operator_billing_service_v2' : 'revert_operator_billing_service_v2';
      const { error } = await db().rpc(rpc, { p_service_id: id, p_reason: null });
      if (error) throw error;
      S.rowAction = null;
      S.detail = null;
      clearSelection();
      await load({ force: true });
      // Se queda en Facturación: la acción se disparó desde una fila de esta
      // mesa, y mandarlo a Operaciones lo sacaba de donde estaba trabajando.
      confirmar(
        type === 'annul' ? 'Servicio anulado' : 'Facturación revertida',
        `${label} salió de Facturación y queda en Servicios → Historial.`
      );
    } catch (error) {
      if (S.rowAction) S.rowAction.busy = false;
      notify(error.message || 'No se pudo completar la acción', 'error');
      render();
    }
  }

  function editServiceById(id) {
    if (!id || !canCorrect()) return;
    if (typeof window.editarServicioFacturacion !== 'function') return notify('El editor de Servicios todavía se está cargando', 'warning');
    window.editarServicioFacturacion(id);
  }

  function handleRowAction(action, id) {
    if (action === 'view') return openDetail(id);
    if (action === 'edit') return editServiceById(id);
    if (action === 'revert') return openRowAction(id, 'revert');
    if (action === 'annul') return openRowAction(id, 'annul');
  }

  function clearAndLoad() {
    clearSelection();
    S.invoiceOpen = false;
    S.invoiceForm = null;
    return load({ force: true });
  }

  function onInput(event) {
    const invoiceField = event.target.dataset?.obInvoiceField;
    if (invoiceField) {
      if (!S.invoiceForm) S.invoiceForm = freshInvoiceForm();
      if (['point_of_sale', 'document_number'].includes(invoiceField)) {
        const digits = event.target.value.replace(/\D/g, '');
        event.target.value = digits;
        S.invoiceForm[invoiceField] = digits;
      } else S.invoiceForm[invoiceField] = event.target.value;
      return;
    }
    if (event.target.id !== 'ob-search') return;
    S.search = event.target.value;
    clearTimeout(S.searchTimer);
    if (event.isComposing) return;   // acentos/teclado del celular: se busca al terminar la letra
    S.searchTimer = setTimeout(runSearch, SEARCH_DELAY_MS);
  }

  /* Se filtra cuando dejás de tipear un segundo (o al apretar Enter). No se vuelve a la
     base: se filtra lo que ya está cargado. Si el texto no cambió, no se redibuja. */
  const SEARCH_DELAY_MS = 1000;
  // Para no dibujar miles de filas de una vez: se muestran de a PAGE_ROWS y el resto con «Mostrar más».
  const PAGE_ROWS = 100;
  // Lo ya traído de la base se guarda un rato: volver a un período/prestadora ya visto es instantáneo.
  const CACHE_MS = 120000;
  const loadCache = new Map();
  function runSearch() {
    clearTimeout(S.searchTimer);
    S.searchTimer = null;
    if (fold(S.search).trim() === fold(S.searchedFor).trim()) return;
    applyLocalFilters();
    render();
  }

  function onChange(event) {
    const invoiceField = event.target.dataset?.obInvoiceField;
    if (invoiceField) {
      if (!S.invoiceForm) S.invoiceForm = freshInvoiceForm();
      S.invoiceForm[invoiceField] = event.target.value;
      return;
    }
    if (event.target.id === 'ob-company-filter') { S.company = event.target.value || ''; return clearAndLoad(); }
    if (event.target.id === 'ob-period-filter') { S.period = event.target.value || ''; return clearAndLoad(); }
    if (event.target.matches('[data-ob-select]')) return toggleSelection(event.target.dataset.obSelect, event.target.checked);
    if (event.target.matches('[data-ob-select-all]')) return toggleAll(event.target.checked);
    if (event.target.matches('[data-ob-toll-select]')) return toggleTollSelection(event.target.dataset.obTollSelect, event.target.checked);
    if (event.target.matches('[data-ob-toll-select-all]')) return toggleAllTolls(event.target.checked);
    if (event.target.matches('[data-ob-excess-select]')) return toggleExcessSelection(event.target.dataset.obExcessSelect, event.target.checked);
    if (event.target.matches('[data-ob-excess-select-all]')) return toggleAllExcesses(event.target.checked);
  }

  function onClick(event) {
    const rowMenu = event.target.closest('[data-ob-row-menu]');
    if (rowMenu) {
      event.stopPropagation();
      return toggleRowActionMenu(rowMenu, rowMenu.dataset.obRowMenu);
    }

    const excelAction = event.target.closest('[data-ob^="excel-"]')?.dataset.ob;
    if (excelAction) {
      const wrap = document.getElementById('obx-wrap');
      const trigger = document.getElementById('obx-trigger');
      const menu = wrap?.querySelector('.obx-menu');
      if (excelAction === 'excel-toggle') {
        if (menu) { menu.remove(); trigger?.setAttribute('aria-expanded', 'false'); }
        else { wrap?.insertAdjacentHTML('beforeend', excelMenuMarkup()); trigger?.setAttribute('aria-expanded', 'true'); }
        return;
      }
      menu?.remove();
      trigger?.setAttribute('aria-expanded', 'false');
      if (excelAction === 'excel-current') return window.OperatorBillingExcel?.exportCurrent?.();
      if (excelAction === 'excel-selected') return window.OperatorBillingExcel?.exportSelected?.();
      if (excelAction === 'excel-all') return window.OperatorBillingExcel?.exportAllFiltered?.();
      if (excelAction === 'excel-extras') return window.OperatorBillingExcel?.exportExtras?.();
      return;
    }

    const priv = event.target.closest('[data-ob-private]');
    if (priv) {
      const id = priv.dataset.serviceId;
      if (priv.dataset.obPrivate === 'invoice') {
        // Una factura por cliente: se factura de a un servicio particular.
        clearSelection();
        if (S.rows.some(row => String(row.service_id) === String(id))) S.selected.add(String(id));
        else return notify('Actualizá Facturación: el servicio no está en la lista.', 'warning');
        return openInvoice();
      }
      S.rowAction = { id, type: 'no-invoice', busy: false, reason: '' };
      return render();
    }

    const tab = event.target.closest('[data-ob-tab]');
    if (tab) {
      // La selección se conserva entre pestañas: una factura junta servicios, peajes y excedentes.
      // Particulares se factura de a uno, así que entrar ahí sí la limpia.
      if (S.tab !== tab.dataset.obTab && tab.dataset.obTab === 'private') clearSelection();
      S.tab = tab.dataset.obTab;
      S.invoiceOpen = false;
      return render();
    }

    const extraFilter = event.target.closest('[data-ob-extra-filter]');
    if (extraFilter) { S.extraCollector = extraFilter.dataset.obExtraFilter || 'all'; return render(); }

    const action = event.target.closest('[data-ob]')?.dataset.ob;
    if (!action) {
      // Click en la fila (fuera del tilde, del menú y de cualquier control) abre el detalle.
      const openRow = event.target.closest('[data-ob-open]');
      if (openRow && !event.target.closest('input, button, a, label, select, textarea') && !String(window.getSelection?.() || '').trim()) return openDetail(openRow.dataset.obOpen);
      if (event.target.id === 'ob-detail-backdrop' && (S.detail || S.detailLoading) && !S.rowAction && !S.invoiceOpen) return closeDetail();
      return;
    }
    if (action === 'add-related-excess') return addRelatedExcesses();
    if (action === 'refresh') return clearAndLoad();
    if (action === 'more') {
      const from = S.limit;
      S.limit += PAGE_ROWS;
      render();
      screen.querySelectorAll('.ob-table tbody tr').forEach((tr, i) => { if (i >= from) tr.classList.add('ob-row-in'); });
      return;
    }
    if (action === 'clear-selection') { clearSelection(); return render(); }
    if (action === 'invoice-selection') return openInvoice();
    if (action === 'close-invoice') return closeInvoice();
    if (action === 'confirm-invoice') return createInvoice();
    if (action === 'columns') return colsFor(S.tab).open(() => render(), event.target.closest('[data-ob]'));
    if (action?.startsWith('quick-')) return quickAction(action.slice(6));
    if (action === 'close-detail') return closeDetail();
    if (action === 'map-bases') { S.mapBases = !S.mapBases; return drawRoute(); }
    if (action === 'base-edit') return S.baseEdit ? closeBaseEdit() : openBaseEdit();
    if (action === 'base-cancel') return closeBaseEdit();
    if (action === 'base-pick') return pickBase(event.target.closest('[data-base-id]')?.dataset.baseId);
    if (action === 'base-save') return saveBase();
    if (action === 'base-modify') return editServiceById(S.detailId);
    if (action === 'map-expand') { const btn = event.target.closest('[data-service-id]'); if (btn) ensureRouteMap().then(srm => srm?.open?.(btn.dataset.serviceId, btn)); return; }
    if (action === 'detail-prev') return stepDetail(-1);
    if (action === 'detail-next') return stepDetail(1);
    if (action === 'detail-toggle-select') { if (S.detailId) toggleSelection(S.detailId, !S.selected.has(String(S.detailId))); return; }
    if (action === 'open-remito') { const id = Number(event.target.closest('[data-remito-id]')?.dataset.remitoId); if (id && window.RemitoPanel?.open) window.RemitoPanel.open(id); return; }
    if (action === 'cancel-action') { if (S.rowAction?.busy) return; S.rowAction = null; return render(); }
    if (action === 'confirm-action') return confirmAdminAction();
  }

  /* Teclado: Enter abre la fila enfocada; con el detalle abierto, ← → recorren y Esc cierra. */
  function onKeydown(event) {
    const screen = document.getElementById('screen-facturacion');
    if (!screen?.classList.contains('active')) return;
    if (event.target.id === 'ob-search' && !event.isComposing) {
      if (event.key === 'Enter') { event.preventDefault(); runSearch(); return; }
      if (event.key === 'Escape' && event.target.value) { event.preventDefault(); event.target.value = ''; S.search = ''; runSearch(); return; }
    }
    const typing = event.target.closest?.('input, textarea, select, [contenteditable="true"]');
    if (S.detail || S.detailLoading) {
      if (S.rowAction || S.invoiceOpen || typing || !detailOnTop()) return;
      if (event.key === 'Escape' && S.baseEdit) { event.preventDefault(); return closeBaseEdit(); }
      if (event.key === 'Escape') { event.preventDefault(); return closeDetail(); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); return stepDetail(-1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); return stepDetail(1); }
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const quick = { e: 'edit', v: 'view', c: 'copy' }[event.key.toLowerCase()];
      if (quick && document.querySelector(`#screen-facturacion [data-ob="quick-${quick}"]`)) { event.preventDefault(); quickAction(quick); }
      return;
    }
    const row = event.target.closest?.('[data-ob-open]');
    if (row && event.target === row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openDetail(row.dataset.obOpen); }
  }

  function onDocumentClick(event) {
    const action = event.target.closest('[data-ob-row-action]');
    if (action) {
      event.preventDefault();
      const type = action.dataset.obRowAction;
      const id = action.dataset.serviceId;
      closeRowActionMenu();
      return handleRowAction(type, id);
    }
    if (!event.target.closest('[data-ob-row-menu]') && !event.target.closest('#ob-row-action-menu')) closeRowActionMenu();
  }

  function init() {
    ensureShell();
    window.addEventListener('auxilios:km-rounding-ready', () => { if (S.rows.length && document.getElementById('screen-facturacion')?.offsetParent) render(); });
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('scroll', closeRowActionMenu, true);
    window.addEventListener('resize', closeRowActionMenu);
    let attempts = 0;
    const timer = setInterval(() => {
      const nav = document.getElementById('nav-facturacion');
      if (nav) nav.style.display = canRead() ? '' : 'none';
      if (canRead() && db()) clearInterval(timer);
      else if (++attempts > 120) clearInterval(timer);
    }, 100);
  }

  Object.assign(B, {
    open, load, render, openDetail, clearSelection, canRead, canInvoice, canCorrect,
    openInvoice, createInvoice, selectedRows, selectedTollRows, selectedExcessGroups,
    _test: { excessGroups, extraBillingState, collectorPill, joinParts, selectionParts, placeParts, placeCell, rowFlag, detailMarkup, servicesFootMarkup, detailNav, COLUMN_DEFS, cutRoute, baseBlocker, basePanelMarkup, quickActionsMarkup, detailSummaryText }
  });
  Object.assign(window, { abrirFacturacionOperador: open, cargarFacturacionOperador: reloadAfterEdit });
  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', init, { once: true })
    : init();
})();
