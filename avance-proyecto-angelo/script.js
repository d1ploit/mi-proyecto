(() => {
  'use strict';

  const STORAGE_KEY = 'ccp-stadistica-data-v1';
  const BRANCHES = ['Norte', 'Sur', 'Este', 'Oeste'];
  const UNSPECIFIED_BRANCH = 'Sede no especificada';
  const FILE_PROTOCOL_INITIAL_DATA = {
    administrador: { nombre: 'Angelo Flore', edad: 25, cargo: 'Administrador' },
    productos: [],
    ventas: [],
    metodosPago: ['Efectivo', 'Transferencia', 'Pago móvil'],
    configuracion: { stockMinimo: 5 }
  };
  const $ = (selector) => document.querySelector(selector);
  const els = {
    message: $('#app-message'),
    saleForm: $('#sale-form'),
    saleId: $('#sale-id'),
    saleBranch: $('#sale-branch'),
    saleProduct: $('#sale-product'),
    customerFirstName: $('#sale-customer-first-name'),
    customerLastName: $('#sale-customer-last-name'),
    saleQuantity: $('#sale-quantity'),
    saleDate: $('#sale-date'),
    saleTime: $('#sale-time'),
    salePayment: $('#sale-payment'),
    saleSubmit: $('#sale-submit'),
    saleCancel: $('#sale-cancel'),
    saleFormTitle: $('#sale-form-title'),
    unitPrice: $('#unit-price-preview'),
    saleTotal: $('#sale-total-preview'),
    saleStock: $('#sale-stock-preview'),
    productEmptyHint: $('#product-empty-hint'),
    productForm: $('#product-form'),
    productId: $('#product-id'),
    productName: $('#product-name'),
    productVariety: $('#product-variety'),
    productPrice: $('#product-price'),
    productCost: $('#product-cost'),
    productStock: $('#product-stock'),
    productMargin: $('#product-margin'),
    productSubmit: $('#product-submit'),
    productCancel: $('#product-cancel'),
    productsBody: $('#products-body'),
    productsEmpty: $('#products-empty'),
    stockAlert: $('#stock-alert'),
    salesBody: $('#sales-body'),
    salesEmpty: $('#sales-empty'),
    historyCount: $('#history-count'),
    reportBody: $('#report-body'),
    reportEmpty: $('#report-empty'),
    filterFrom: $('#filter-from'),
    filterTo: $('#filter-to'),
    filterProduct: $('#filter-product'),
    filterBranch: $('#filter-branch'),
    filterPayment: $('#filter-payment'),
    filterSearch: $('#filter-search'),
    reportSummary: $('#report-summary')
  };
  let state = null;
  let messageTimer = null;
  let storageAvailable = true;

  const money = (value) => new Intl.NumberFormat('es-VE', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2
  }).format(Number(value) || 0);

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  const localDateString = (date = new Date()) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  const localTimeString = (date = new Date()) =>
    `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

  const parseDate = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return date.getFullYear() === Number(match[1]) &&
      date.getMonth() === Number(match[2]) - 1 &&
      date.getDate() === Number(match[3]) ? date : null;
  };

  const dateLabel = (value) => {
    const date = parseDate(value);
    return date ? new Intl.DateTimeFormat('es-VE', { day: '2-digit', month: 'short', year: 'numeric' }).format(date) : value;
  };

  const showMessage = (message, isError = false, isWarning = false) => {
    clearTimeout(messageTimer);
    els.message.textContent = message;
    els.message.classList.toggle('error', isError);
    els.message.classList.toggle('warning', isWarning);
    els.message.hidden = false;
    messageTimer = setTimeout(() => { els.message.hidden = true; }, 5000);
  };

  const makeId = () => globalThis.crypto?.randomUUID?.() ??
    `ccp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const validProduct = (product) =>
    product && typeof product.id === 'string' &&
    typeof product.name === 'string' && product.name.trim() !== '' &&
    (product.variety === undefined || (typeof product.variety === 'string' && product.variety.trim() !== '')) &&
    Number.isFinite(Number(product.price)) && Number(product.price) > 0 &&
    Number.isFinite(Number(product.cost)) && Number(product.cost) >= 0 &&
    (product.stock === undefined || (Number.isInteger(Number(product.stock)) && Number(product.stock) >= 0));

  const validSale = (sale) =>
    sale && typeof sale.id === 'string' &&
    typeof sale.productId === 'string' &&
    typeof sale.productName === 'string' && sale.productName.trim() !== '' &&
    Number.isInteger(Number(sale.quantity)) && Number(sale.quantity) > 0 &&
    Number.isFinite(Number(sale.unitPrice)) && Number(sale.unitPrice) > 0 &&
    Number.isFinite(Number(sale.unitCost)) && Number(sale.unitCost) >= 0 &&
    typeof sale.paymentMethod === 'string' &&
    Boolean(parseDate(sale.date));

  const normalizeData = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('El archivo data.json no contiene un objeto válido.');
    }
    const admin = raw.administrador || {};
    if (!Array.isArray(raw.productos) || raw.productos.some((product) => !validProduct(product))) {
      throw new Error('La lista de productos contiene datos inválidos.');
    }
    if (!Array.isArray(raw.ventas) || raw.ventas.some((sale) => !validSale(sale))) {
      throw new Error('El historial de ventas contiene datos inválidos.');
    }
    if (!Array.isArray(raw.metodosPago) || !raw.metodosPago.length ||
      raw.metodosPago.some((method) => typeof method !== 'string' || !method.trim())) {
      throw new Error('La lista de métodos de pago está vacía o contiene datos inválidos.');
    }
    const paymentMethods = [...new Set(raw.metodosPago.map((method) => method.trim()))];
    if (raw.ventas.some((sale) => !paymentMethods.includes(sale.paymentMethod))) {
      throw new Error('Una venta guardada tiene un método de pago no configurado.');
    }
    const products = raw.productos.map((product) => ({
      id: product.id,
      name: product.name.trim(),
      variety: typeof product.variety === 'string' && product.variety.trim() ? product.variety.trim() : 'Tradicional',
      price: Number(product.price),
      cost: Number(product.cost),
      stock: product.stock === undefined ? 0 : Number(product.stock)
    }));
    const productsById = new Map(products.map((product) => [product.id, product]));
    const sales = raw.ventas.map((sale) => ({
      id: sale.id,
      productId: sale.productId,
      productName: sale.productName.trim(),
      productVariety: typeof sale.productVariety === 'string'
        ? sale.productVariety.trim()
        : productsById.get(sale.productId)?.variety || '',
      branch: typeof sale.branch === 'string' && sale.branch.trim() ? sale.branch.trim() : UNSPECIFIED_BRANCH,
      quantity: Number(sale.quantity),
      unitPrice: Number(sale.unitPrice),
      unitCost: Number(sale.unitCost),
      paymentMethod: sale.paymentMethod,
      date: sale.date,
      time: typeof sale.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(sale.time) ? sale.time : '',
      customerFirstName: typeof sale.customerFirstName === 'string' ? sale.customerFirstName.trim() : '',
      customerLastName: typeof sale.customerLastName === 'string' ? sale.customerLastName.trim() : '',
      createdAt: sale.createdAt || sale.date
    }));
    if (new Set(products.map((product) => product.id)).size !== products.length ||
      new Set(sales.map((sale) => sale.id)).size !== sales.length) {
      throw new Error('Hay identificadores duplicados en los productos o las ventas.');
    }
    return {
      administrador: {
        nombre: typeof admin.nombre === 'string' ? admin.nombre : 'Angelo Flore',
        edad: Number.isFinite(Number(admin.edad)) ? Number(admin.edad) : 25,
        cargo: typeof admin.cargo === 'string' ? admin.cargo : 'Administrador'
      },
      productos: products,
      ventas: sales,
      metodosPago: paymentMethods,
      configuracion: {
        stockMinimo: Number.isInteger(Number(raw.configuracion?.stockMinimo)) && Number(raw.configuracion.stockMinimo) >= 0
          ? Number(raw.configuracion.stockMinimo)
          : 5
      }
    };
  };

  const persist = () => {
    if (!storageAvailable) return true;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      storageAvailable = false;
      showMessage(`La aplicación sigue funcionando, pero este navegador bloqueó el almacenamiento permanente. Los cambios solo estarán disponibles mientras no cierres esta pestaña. Detalle: ${error.message}`, true);
      return true;
    }
  };

  const currentProduct = () => state.productos.find((product) => product.id === els.saleProduct.value);
  const getSaleCost = (sale) => Number(sale.unitCost) * Number(sale.quantity);
  const getSaleTotal = (sale) => Number(sale.unitPrice) * Number(sale.quantity);
  const getSaleProfit = (sale) => getSaleTotal(sale) - getSaleCost(sale);
  const totalByDate = (sales, from, to) => sales
    .filter((sale) => sale.date >= from && sale.date <= to)
    .reduce((sum, sale) => sum + getSaleTotal(sale), 0);

  const fillSelect = (select, options, placeholder, selectedValue = '') => {
    select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` +
      options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join('');
    if (options.some((option) => option.value === selectedValue)) select.value = selectedValue;
  };

  const renderSelects = () => {
    const selectedBranch = els.saleBranch.value;
    const selectedFilterBranch = els.filterBranch.value;
    const selectedProduct = els.saleProduct.value;
    const selectedFilterProduct = els.filterProduct.value;
    const selectedPayment = els.salePayment.value;
    const selectedFilterPayment = els.filterPayment.value;
    const productOptions = state.productos.map((product) => ({
      value: product.id,
      label: `${product.name} · ${product.variety} (${product.stock} disponibles)`
    }));
    const branches = [...new Set([...BRANCHES, ...state.ventas.map((sale) => sale.branch)])];
    const branchOptions = branches.map((branch) => ({ value: branch, label: branch }));
    fillSelect(els.saleBranch, branchOptions, 'Selecciona una sede', selectedBranch);
    fillSelect(els.filterBranch, branchOptions, 'Todas las sedes', selectedFilterBranch);
    fillSelect(els.saleProduct, productOptions, 'Selecciona un producto', selectedProduct);
    fillSelect(els.filterProduct, productOptions, 'Todos los productos', selectedFilterProduct);
    fillSelect(els.salePayment, state.metodosPago.map((method) => ({ value: method, label: method })), 'Selecciona un método', selectedPayment);
    fillSelect(els.filterPayment, state.metodosPago.map((method) => ({ value: method, label: method })), 'Todos los métodos', selectedFilterPayment);
    els.productEmptyHint.hidden = state.productos.length > 0;
  };

  const renderProducts = () => {
    els.productsBody.innerHTML = state.productos.map((product) => `
      <tr>
        <td><strong>${escapeHtml(product.name)}</strong><span class="product-variety-label">${escapeHtml(product.variety)}</span></td>
        <td><span class="stock-badge ${product.stock === 0 ? 'stock-empty' : product.stock <= state.configuracion.stockMinimo ? 'stock-low' : 'stock-ok'}">${product.stock === 0 ? 'Agotado' : `${product.stock} disp.`}</span></td>
        <td>${money(product.price)}</td><td>${money(product.cost)}</td>
        <td>${money(product.price - product.cost)}</td>
        <td><div class="table-actions">
          <button class="icon-button" type="button" data-action="edit-product" data-id="${escapeHtml(product.id)}" aria-label="Editar ${escapeHtml(product.name)}" title="Editar">Editar</button>
          <button class="icon-button delete" type="button" data-action="delete-product" data-id="${escapeHtml(product.id)}" aria-label="Eliminar ${escapeHtml(product.name)}" title="Eliminar">×</button>
        </div></td>
      </tr>`).join('');
    els.productsEmpty.hidden = state.productos.length > 0;
    const lowStock = state.productos.filter((product) => product.stock <= state.configuracion.stockMinimo);
    els.stockAlert.hidden = lowStock.length === 0;
    if (lowStock.length) {
      els.stockAlert.innerHTML = `<strong>Atención: stock bajo o agotado</strong><span>${lowStock.map((product) => `${escapeHtml(product.name)} · ${escapeHtml(product.variety)} (${product.stock})`).join(' · ')}</span>`;
    }
  };

  const saleRows = (sales, showActions) => sales.map((sale) => `
    <tr>
      <td>${escapeHtml(dateLabel(sale.date))}</td>
      <td>${escapeHtml(sale.time || 'Sin hora')}</td>
      <td>${escapeHtml(sale.branch)}</td>
      <td>${escapeHtml([sale.customerFirstName, sale.customerLastName].filter(Boolean).join(' ') || 'No especificado')}</td>
      <td>${escapeHtml([sale.productName, sale.productVariety].filter(Boolean).join(' · '))}</td>
      <td>${escapeHtml(sale.quantity)}</td><td>${escapeHtml(sale.paymentMethod)}</td>
      <td>${money(sale.unitPrice)}</td><td><strong>${money(getSaleTotal(sale))}</strong></td>
      ${showActions ? `<td><div class="table-actions">
        <button class="icon-button" type="button" data-action="edit-sale" data-id="${escapeHtml(sale.id)}" aria-label="Editar venta de ${escapeHtml(sale.productName)}" title="Editar">Editar</button>
        <button class="icon-button delete" type="button" data-action="delete-sale" data-id="${escapeHtml(sale.id)}" aria-label="Eliminar venta de ${escapeHtml(sale.productName)}" title="Eliminar">×</button>
      </div></td>` : `<td>${money(getSaleProfit(sale))}</td>`}
    </tr>`).join('');

  const getFilteredSales = () => {
    const from = els.filterFrom.value;
    const to = els.filterTo.value;
    const productId = els.filterProduct.value;
    const branch = els.filterBranch.value;
    const payment = els.filterPayment.value;
    const term = els.filterSearch.value.trim().toLocaleLowerCase('es');
    return [...state.ventas]
      .filter((sale) => (!from || sale.date >= from) && (!to || sale.date <= to))
      .filter((sale) => !productId || sale.productId === productId)
      .filter((sale) => !branch || sale.branch === branch)
      .filter((sale) => !payment || sale.paymentMethod === payment)
      .filter((sale) => !term || `${sale.customerFirstName} ${sale.customerLastName} ${sale.productName} ${sale.productVariety} ${sale.branch} ${sale.paymentMethod}`.toLocaleLowerCase('es').includes(term))
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));
  };

  const renderSales = () => {
    const sales = [...state.ventas].sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));
    els.salesBody.innerHTML = saleRows(sales, true);
    els.salesEmpty.hidden = sales.length > 0;
    els.historyCount.textContent = `${sales.length} ${sales.length === 1 ? 'registro' : 'registros'}`;
  };

  const renderReports = () => {
    const sales = getFilteredSales();
    els.reportBody.innerHTML = saleRows(sales, false);
    els.reportEmpty.hidden = sales.length > 0;
    const revenue = sales.reduce((sum, sale) => sum + getSaleTotal(sale), 0);
    const profit = sales.reduce((sum, sale) => sum + getSaleProfit(sale), 0);
    els.reportSummary.textContent = `${sales.length} ${sales.length === 1 ? 'venta' : 'ventas'} · Ingresos ${money(revenue)} · Ganancia ${money(profit)}`;
  };

  const firstDayOfWeek = (date) => {
    const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    return monday;
  };
  const shiftDate = (date, days) => {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    result.setDate(result.getDate() + days);
    return result;
  };

  const renderComparison = () => {
    const today = new Date();
    const todayKey = localDateString(today);
    const weekStart = firstDayOfWeek(today);
    const prevWeekStart = shiftDate(weekStart, -7);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const prevMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const prevMonthEnd = shiftDate(monthStart, -1);
    const formats = new Intl.DateTimeFormat('es-VE', { day: 'numeric', month: 'long', year: 'numeric' });
    const weekEndKey = localDateString(shiftDate(weekStart, 6));
    const prevWeekEndKey = localDateString(shiftDate(prevWeekStart, 6));
    const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const comparisonValues = [
      [totalByDate(state.ventas, todayKey, todayKey), totalByDate(state.ventas, localDateString(shiftDate(today, -1)), localDateString(shiftDate(today, -1))), $('#compare-day'), $('#compare-day-note'), 'Ingresos del día'],
      [totalByDate(state.ventas, localDateString(weekStart), weekEndKey), totalByDate(state.ventas, localDateString(prevWeekStart), prevWeekEndKey), $('#compare-week'), $('#compare-week-note'), 'Ingresos de la semana'],
      [totalByDate(state.ventas, localDateString(monthStart), localDateString(monthEnd)), totalByDate(state.ventas, localDateString(prevMonthStart), localDateString(prevMonthEnd)), $('#compare-month'), $('#compare-month-note'), 'Ingresos del mes']
    ];
    $('#today-date').textContent = formats.format(today);
    $('#compare-month-caption').textContent = new Intl.DateTimeFormat('es-VE', { month: 'long', year: 'numeric' }).format(today);
    comparisonValues.forEach(([current, previous, valueElement, noteElement, defaultNote]) => {
      valueElement.textContent = money(current);
      const difference = current - previous;
      const percent = previous ? (difference / previous) * 100 : null;
      noteElement.textContent = percent === null ? defaultNote : `${difference >= 0 ? '↑' : '↓'} ${Math.abs(percent).toFixed(0)}% vs. período anterior`;
      noteElement.classList.toggle('positive', difference > 0 && previous > 0);
      noteElement.classList.toggle('negative', difference < 0 && previous > 0);
    });
  };

  const svgNoData = (message = 'Sin datos para mostrar') => `<div class="chart-empty">${escapeHtml(message)}</div>`;
  const svgText = (x, y, text, className = 'chart-label', anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${className}">${escapeHtml(text)}</text>`;

  const renderBarChart = (container, entries, { compact = false } = {}) => {
    if (!entries.some((entry) => entry.value > 0)) {
      container.innerHTML = svgNoData();
      return;
    }
    const width = 620;
    const height = compact ? 174 : 184;
    const left = compact ? 8 : 10;
    const right = 10;
    const top = 14;
    const bottom = compact ? 32 : 30;
    const chartWidth = width - left - right;
    const chartHeight = height - top - bottom;
    const max = Math.max(...entries.map((entry) => entry.value), 1);
    const slot = chartWidth / entries.length;
    const barWidth = Math.min(compact ? 35 : 52, slot * .54);
    let markup = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Gráfico de barras">`;
    for (let line = 0; line < 4; line += 1) {
      const y = top + chartHeight * line / 3;
      markup += `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" class="chart-gridline"/>`;
    }
    entries.forEach((entry, index) => {
      const barHeight = entry.value ? Math.max(2, entry.value / max * chartHeight) : 0;
      const x = left + slot * index + (slot - barWidth) / 2;
      const y = top + chartHeight - barHeight;
      markup += `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="4" class="chart-bar"><title>${escapeHtml(entry.label)}: ${money(entry.value)}</title></rect>`;
      if (!compact || entries.length <= 8) markup += svgText(x + barWidth / 2, Math.max(10, y - 5), entry.value ? (entry.displayValue ?? money(entry.value)) : '', 'chart-value');
      markup += svgText(x + barWidth / 2, height - 9, entry.label, 'chart-label');
    });
    container.innerHTML = `${markup}</svg>`;
  };

  const renderProductChart = () => {
    const grouped = new Map();
    state.ventas.forEach((sale) => {
      const item = grouped.get(sale.productId) || {
        name: [sale.productName, sale.productVariety].filter(Boolean).join(' · '),
        quantity: 0
      };
      item.quantity += Number(sale.quantity);
      grouped.set(sale.productId, item);
    });
    const entries = [...grouped.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
    const container = $('#products-chart');
    if (!entries.length) { container.innerHTML = svgNoData(); return; }
    const width = 620;
    const height = 174;
    const left = 112;
    const right = 35;
    const top = 12;
    const rowHeight = 29;
    const barMax = width - left - right;
    const max = Math.max(...entries.map((entry) => entry.quantity), 1);
    let markup = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Gráfico de productos más vendidos">`;
    entries.forEach((entry, index) => {
      const y = top + index * rowHeight;
      const label = entry.name.length > 17 ? `${entry.name.slice(0, 16)}…` : entry.name;
      const barWidth = entry.quantity / max * barMax;
      markup += svgText(left - 9, y + 13, label, 'chart-product-label', 'end');
      markup += `<rect x="${left}" y="${y}" width="${barMax}" height="15" rx="5" fill="#f5f3ed"/>`;
      markup += `<rect x="${left}" y="${y}" width="${barWidth}" height="15" rx="5" class="chart-product-bar"><title>${escapeHtml(entry.name)}: ${entry.quantity} unidades</title></rect>`;
      markup += svgText(Math.min(width - 13, left + barWidth + 15), y + 12, String(entry.quantity), 'chart-value', 'start');
    });
    container.innerHTML = `${markup}</svg>`;
  };

  const renderBranchRevenueChart = () => {
    const container = $('#branch-revenue-chart');
    const branches = [...new Set([...BRANCHES, ...state.ventas.map((sale) => sale.branch)])];
    const totals = new Map(branches.map((branch) => [branch, 0]));
    state.ventas.forEach((sale) => {
      totals.set(sale.branch, (totals.get(sale.branch) || 0) + getSaleTotal(sale));
    });
    const entries = [...totals].map(([label, value]) => ({ label, value }));
    const width = 620;
    const height = Math.max(174, entries.length * 29 + 14);
    const left = 120;
    const top = 10;
    const barMax = 330;
    const max = Math.max(...entries.map((entry) => entry.value), 1);
    let markup = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Ingresos acumulados por sede">`;
    entries.forEach((entry, index) => {
      const y = top + index * 29;
      const label = entry.label.length > 17 ? `${entry.label.slice(0, 16)}…` : entry.label;
      const barWidth = entry.value / max * barMax;
      markup += svgText(left - 9, y + 13, label, 'chart-product-label', 'end');
      markup += `<rect x="${left}" y="${y}" width="${barMax}" height="15" rx="5" fill="#eef3f8"/>`;
      markup += `<rect x="${left}" y="${y}" width="${barWidth}" height="15" rx="5" class="chart-branch-bar"><title>${escapeHtml(entry.label)}: ${money(entry.value)}</title></rect>`;
      markup += svgText(left + barWidth + 8, y + 12, money(entry.value), 'chart-value', 'start');
    });
    container.innerHTML = `${markup}</svg>`;
  };

  const renderProfitChart = () => {
    const revenue = state.ventas.reduce((sum, sale) => sum + getSaleTotal(sale), 0);
    const profit = state.ventas.reduce((sum, sale) => sum + getSaleProfit(sale), 0);
    const container = $('#profit-chart');
    if (!state.ventas.length) { container.innerHTML = svgNoData(); return; }
    const width = 620;
    const height = 174;
    const top = 15;
    const bottom = 31;
    const chartHeight = height - top - bottom;
    const max = Math.max(revenue, profit, 0);
    const min = Math.min(profit, 0);
    const range = max - min || 1;
    const zeroY = top + max / range * chartHeight;
    const scale = chartHeight / range;
    const items = [
      { label: 'Ingresos', value: revenue, x: 190, className: 'chart-bar' },
      { label: 'Ganancias', value: profit, x: 365, className: 'chart-bar-profit' }
    ];
    let markup = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Comparación de ingresos y ganancias"><line x1="70" y1="${zeroY}" x2="550" y2="${zeroY}" class="chart-gridline"/>`;
    items.forEach((item) => {
      const barHeight = Math.abs(item.value) * scale;
      const y = item.value >= 0 ? zeroY - barHeight : zeroY;
      markup += `<rect x="${item.x}" y="${y}" width="70" height="${Math.max(1, barHeight)}" rx="5" class="${item.className}"><title>${item.label}: ${money(item.value)}</title></rect>`;
      markup += svgText(item.x + 35, item.value >= 0 ? Math.max(10, y - 6) : Math.min(height - 17, y + barHeight + 13), money(item.value), 'chart-value');
      markup += svgText(item.x + 35, height - 9, item.label, 'chart-label');
    });
    container.innerHTML = `${markup}</svg>`;
  };

  const renderCharts = () => {
    const today = new Date();
    const daily = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = shiftDate(today, -offset);
      const key = localDateString(date);
      daily.push({ label: new Intl.DateTimeFormat('es-VE', { weekday: 'short' }).format(date).replace('.', ''), value: totalByDate(state.ventas, key, key) });
    }
    const weekly = [];
    const currentWeek = firstDayOfWeek(today);
    for (let offset = 7; offset >= 0; offset -= 1) {
      const start = shiftDate(currentWeek, -offset * 7);
      const end = shiftDate(start, 6);
      weekly.push({ label: `${String(start.getDate()).padStart(2, '0')}/${String(start.getMonth() + 1).padStart(2, '0')}`, value: totalByDate(state.ventas, localDateString(start), localDateString(end)) });
    }
    const monthly = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
      const start = new Date(today.getFullYear(), today.getMonth() - offset, 1);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
      monthly.push({ label: new Intl.DateTimeFormat('es-VE', { month: 'short' }).format(start).replace('.', ''), value: totalByDate(state.ventas, localDateString(start), localDateString(end)) });
    }
    renderBarChart($('#daily-chart'), daily);
    renderBarChart($('#weekly-chart'), weekly, { compact: true });
    renderBarChart($('#monthly-chart'), monthly, { compact: true });
    renderProductChart();
    renderBranchRevenueChart();
    renderProfitChart();
  };

  const getCustomerKey = (sale) =>
    `${sale.customerFirstName} ${sale.customerLastName}`.trim().toLocaleLowerCase('es');

  const renderCustomerAnalysis = () => {
    const customers = new Map();
    state.ventas.forEach((sale) => {
      const key = getCustomerKey(sale);
      if (!key) return;
      const customer = customers.get(key) || {
        name: `${sale.customerFirstName} ${sale.customerLastName}`.trim(),
        purchases: 0,
        units: 0,
        revenue: 0,
        lastPurchase: sale.date
      };
      customer.purchases += 1;
      customer.units += sale.quantity;
      customer.revenue += getSaleTotal(sale);
      if (sale.date > customer.lastPurchase) customer.lastPurchase = sale.date;
      customers.set(key, customer);
    });

    const rows = [...customers.values()].sort((a, b) =>
      b.purchases - a.purchases || b.revenue - a.revenue || a.name.localeCompare(b.name, 'es')
    );
    const returning = rows.filter((customer) => customer.purchases > 1).length;
    $('#returning-customers').textContent = String(returning);
    $('#returning-customers-note').textContent = rows.length
      ? `${rows.length} ${rows.length === 1 ? 'cliente identificado' : 'clientes identificados'}`
      : 'Sin clientes registrados';
    $('#customer-frequency').textContent = rows.length
      ? (state.ventas.filter((sale) => getCustomerKey(sale)).length / rows.length).toFixed(1)
      : '0';
    $('#customer-analysis-body').innerHTML = rows.map((customer) => `
      <tr>
        <td>${escapeHtml(customer.name)}</td>
        <td>${customer.purchases}</td>
        <td>${customer.units}</td>
        <td>${money(customer.revenue)}</td>
        <td>${money(customer.revenue / customer.purchases)}</td>
        <td>${escapeHtml(dateLabel(customer.lastPurchase))}</td>
        <td><span class="stock-badge ${customer.purchases > 1 ? 'stock-ok' : 'stock-low'}">${customer.purchases > 1 ? 'Recurrente' : 'Compra única'}</span></td>
      </tr>`).join('');
    $('#customer-analysis-empty').hidden = rows.length > 0;
  };

  const renderCommercialPerformance = () => {
    const byProduct = new Map();
    state.ventas.forEach((sale) => {
      const stats = byProduct.get(sale.productId) || {
        transactions: 0, units: 0, revenue: 0, costs: 0
      };
      stats.transactions += 1;
      stats.units += sale.quantity;
      stats.revenue += getSaleTotal(sale);
      stats.costs += getSaleCost(sale);
      byProduct.set(sale.productId, stats);
    });
    const rows = state.productos.map((product) => ({
      product,
      stats: byProduct.get(product.id) || { transactions: 0, units: 0, revenue: 0, costs: 0 }
    })).sort((a, b) =>
      b.stats.revenue - a.stats.revenue ||
      b.stats.units - a.stats.units ||
      a.product.name.localeCompare(b.product.name, 'es')
    );
    $('#commercial-performance-body').innerHTML = rows.map(({ product, stats }) => {
      const profit = stats.revenue - stats.costs;
      const margin = stats.revenue ? (profit / stats.revenue) * 100 : 0;
      return `<tr>
        <td><strong>${escapeHtml(product.name)}</strong><span class="product-variety-label">${escapeHtml(product.variety)}</span></td>
        <td>${stats.transactions}</td><td>${stats.units}</td>
        <td>${money(stats.revenue)}</td><td>${money(stats.costs)}</td>
        <td>${money(profit)}</td><td>${stats.revenue ? `${margin.toFixed(1)}%` : '—'}</td>
        <td>${product.stock}</td>
      </tr>`;
    }).join('');
    $('#commercial-performance-empty').hidden = rows.length > 0;
  };

  const renderDemandAnalysis = () => {
    const hourCounts = Array.from({ length: 24 }, () => 0);
    const weekdayCounts = Array.from({ length: 7 }, () => 0);
    const weekdayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    let timedSales = 0;
    state.ventas.forEach((sale) => {
      const date = parseDate(sale.date);
      if (date) weekdayCounts[date.getDay()] += 1;
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(sale.time || '')) {
        hourCounts[Number(sale.time.slice(0, 2))] += 1;
        timedSales += 1;
      }
    });

    const peakHourCount = Math.max(...hourCounts);
    const peakHour = peakHourCount ? hourCounts.indexOf(peakHourCount) : -1;
    $('#peak-hour').textContent = peakHour < 0 ? '—' : `${String(peakHour).padStart(2, '0')}:00`;
    $('#peak-hour-note').textContent = timedSales
      ? `${peakHourCount} ${peakHourCount === 1 ? 'compra' : 'compras'} · ${timedSales} con hora registrada`
      : state.ventas.length
        ? `0 de ${state.ventas.length} ventas tienen hora registrada`
        : 'Registra ventas con hora';
    renderBarChart($('#hourly-demand-chart'), hourCounts.map((count, hour) => ({
      label: `${String(hour).padStart(2, '0')}h`,
      value: count,
      displayValue: String(count)
    })), { compact: true });

    const peakDayCount = Math.max(...weekdayCounts);
    const peakDay = peakDayCount ? weekdayCounts.indexOf(peakDayCount) : -1;
    $('#peak-weekday').textContent = peakDay < 0 ? '—' : weekdayNames[peakDay];
    $('#peak-weekday-note').textContent = peakDay < 0
      ? 'Sin compras registradas'
      : `${peakDayCount} ${peakDayCount === 1 ? 'compra' : 'compras'} registradas`;
    renderBarChart($('#weekday-demand-chart'), weekdayNames.map((day, index) => ({
      label: day.slice(0, 3),
      value: weekdayCounts[index],
      displayValue: String(weekdayCounts[index])
    })), { compact: true });
  };

  const renderStats = () => {
    const sales = state.ventas;
    const units = sales.reduce((sum, sale) => sum + Number(sale.quantity), 0);
    const revenue = sales.reduce((sum, sale) => sum + getSaleTotal(sale), 0);
    const costs = sales.reduce((sum, sale) => sum + getSaleCost(sale), 0);
    $('#stat-revenue').textContent = money(revenue);
    $('#stat-count').textContent = String(sales.length);
    $('#stat-units').textContent = String(units);
    $('#stat-profit').textContent = money(revenue - costs);
    $('#stat-cost-foot').textContent = `Costos: ${money(costs)}`;
    $('#stat-revenue-foot').textContent = sales.length ? `Promedio por venta: ${money(revenue / sales.length)}` : 'De todas las ventas registradas';
    const productTotals = new Map();
    sales.forEach((sale) => {
      const item = productTotals.get(sale.productId) || {
        name: [sale.productName, sale.productVariety].filter(Boolean).join(' · '),
        quantity: 0
      };
      item.quantity += Number(sale.quantity);
      productTotals.set(sale.productId, item);
    });
    const best = [...productTotals.values()].sort((a, b) => b.quantity - a.quantity)[0];
    $('#stat-best-product').textContent = best?.name || '—';
    $('#stat-best-product-note').textContent = best ? `${best.quantity} ${best.quantity === 1 ? 'unidad' : 'unidades'} · más comprado` : 'Sin ventas registradas';
  };

  const renderAll = () => {
    renderSelects();
    renderProducts();
    renderSales();
    renderReports();
    renderStats();
    renderComparison();
    renderCharts();
    renderCustomerAnalysis();
    renderCommercialPerformance();
    renderDemandAnalysis();
    updateSalePreview();
    updateProductMargin();
  };

  const updateSalePreview = () => {
    const product = currentProduct();
    const quantity = Number(els.saleQuantity.value);
    const validQuantity = Number.isInteger(quantity) && quantity > 0 ? quantity : 0;
    const editingSale = state.ventas.find((sale) => sale.id === els.saleId.value);
    const availableStock = product
      ? product.stock + (editingSale?.productId === product.id ? editingSale.quantity : 0)
      : 0;
    els.unitPrice.textContent = money(product?.price || 0);
    els.saleTotal.textContent = money((product?.price || 0) * validQuantity);
    els.saleStock.textContent = product
      ? `Existencias disponibles: ${availableStock}${validQuantity > availableStock ? ' · Cantidad solicitada supera el stock' : ''}`
      : 'Existencias disponibles: —';
    els.saleStock.classList.toggle('stock-warning-text', Boolean(product && validQuantity > availableStock));
    els.saleSubmit.disabled = !state.productos.length;
  };

  const updateProductMargin = () => {
    const price = Number(els.productPrice.value) || 0;
    const cost = Number(els.productCost.value) || 0;
    els.productMargin.textContent = money(price - cost);
    els.productMargin.classList.toggle('negative', price > 0 && price < cost);
  };

  const resetSaleForm = () => {
    els.saleForm.reset();
    els.saleId.value = '';
    els.customerFirstName.value = '';
    els.customerLastName.value = '';
    els.saleDate.value = localDateString();
    els.saleTime.value = localTimeString();
    els.saleFormTitle.textContent = 'Registrar venta';
    els.saleSubmit.textContent = 'Guardar venta';
    els.saleCancel.hidden = true;
    updateSalePreview();
  };

  const resetProductForm = () => {
    els.productForm.reset();
    els.productId.value = '';
    els.productSubmit.textContent = 'Agregar producto';
    els.productCancel.hidden = true;
    updateProductMargin();
  };

  const handleSaleSubmit = (event) => {
    event.preventDefault();
    const product = currentProduct();
    const quantity = Number(els.saleQuantity.value);
    const date = els.saleDate.value;
    const time = els.saleTime.value;
    const branch = els.saleBranch.value;
    const paymentMethod = els.salePayment.value;
    const customerFirstName = els.customerFirstName.value.trim();
    const customerLastName = els.customerLastName.value.trim();
    if (!product) return showMessage('Selecciona un producto válido.', true);
    if (!customerFirstName || !customerLastName) return showMessage('Ingresa el nombre y apellido del cliente.', true);
    if (!Number.isInteger(quantity) || quantity <= 0) return showMessage('La cantidad debe ser un número entero mayor que cero.', true);
    if (!parseDate(date)) return showMessage('Selecciona una fecha válida para la venta.', true);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return showMessage('Selecciona una hora válida para la compra.', true);
    if (!branch || ![...BRANCHES, ...state.ventas.map((sale) => sale.branch)].includes(branch)) return showMessage('Selecciona una sede válida.', true);
    if (!state.metodosPago.includes(paymentMethod)) return showMessage('Selecciona un método de pago válido.', true);
    const existing = state.ventas.find((sale) => sale.id === els.saleId.value);
    const availableStock = product.stock + (existing?.productId === product.id ? existing.quantity : 0);
    if (quantity > availableStock) {
      return showMessage(`Stock insuficiente para "${product.name}". Disponible: ${availableStock}; solicitado: ${quantity}.`, true);
    }
    const sale = {
      id: existing?.id || makeId(), productId: product.id, productName: product.name,
      productVariety: product.variety,
      branch,
      quantity, unitPrice: product.price, unitCost: product.cost, paymentMethod, date,
      time,
      customerFirstName, customerLastName,
      createdAt: existing?.createdAt || new Date().toISOString()
    };
    state.productos = state.productos.map((item) => {
      let stock = item.stock;
      if (existing?.productId === item.id) stock += existing.quantity;
      if (item.id === product.id) stock -= quantity;
      return { ...item, stock };
    });
    if (existing) state.ventas = state.ventas.map((item) => item.id === existing.id ? sale : item);
    else state.ventas.push(sale);
    if (!persist()) return;
    renderAll();
    resetSaleForm();
    showMessage(existing ? 'La venta se actualizó correctamente.' : 'La venta se registró correctamente.');
  };

  const handleProductSubmit = (event) => {
    event.preventDefault();
    const id = els.productId.value;
    const name = els.productName.value.trim();
    const variety = els.productVariety.value.trim();
    const price = Number(els.productPrice.value);
    const cost = Number(els.productCost.value);
    const stock = Number(els.productStock.value);
    if (!name) return showMessage('Escribe el nombre del producto.', true);
    if (!variety) return showMessage('Escribe o selecciona una variedad para el producto.', true);
    if (!Number.isFinite(price) || price <= 0) return showMessage('El precio de venta debe ser mayor que cero.', true);
    if (!Number.isFinite(cost) || cost < 0) return showMessage('El costo no puede ser negativo.', true);
    if (!Number.isInteger(stock) || stock < 0) return showMessage('Las existencias deben ser un número entero igual o mayor que cero.', true);
    const duplicate = state.productos.some((product) =>
      product.id !== id &&
      product.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es') &&
      product.variety.toLocaleLowerCase('es') === variety.toLocaleLowerCase('es')
    );
    if (duplicate) {
      return showMessage('Ya existe esa variedad para este producto. Puedes editarla para actualizar sus existencias o precio.', true);
    }
    const product = { id: id || makeId(), name, variety, price, cost, stock };
    if (id) state.productos = state.productos.map((item) => item.id === id ? product : item);
    else state.productos.push(product);
    if (!persist()) return;
    renderAll();
    resetProductForm();
    showMessage(id ? 'El producto se actualizó correctamente.' : 'El producto se agregó correctamente.');
  };

  const handleTableAction = (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === 'edit-product') {
      const product = state.productos.find((item) => item.id === id);
      if (!product) return;
      els.productId.value = product.id;
      els.productName.value = product.name;
      els.productVariety.value = product.variety;
      els.productPrice.value = product.price;
      els.productCost.value = product.cost;
      els.productStock.value = product.stock;
      els.productSubmit.textContent = 'Guardar cambios';
      els.productCancel.hidden = false;
      updateProductMargin();
      $('#productos').scrollIntoView({ behavior: 'smooth', block: 'center' });
      els.productName.focus({ preventScroll: true });
    }
    if (action === 'delete-product') {
      const product = state.productos.find((item) => item.id === id);
      if (!product || !window.confirm(`¿Eliminar "${product.name}" del catálogo? Las ventas anteriores conservarán su información.`)) return;
      state.productos = state.productos.filter((item) => item.id !== id);
      if (!persist()) return;
      renderAll();
      if (els.productId.value === id) resetProductForm();
      showMessage('El producto se eliminó del catálogo.');
    }
    if (action === 'edit-sale') {
      const sale = state.ventas.find((item) => item.id === id);
      if (!sale) return;
      if (!state.productos.some((product) => product.id === sale.productId)) {
        return showMessage('El producto original fue eliminado. Esta venta se conserva en el historial y no se puede editar.', true);
      }
      els.saleId.value = sale.id;
      els.saleBranch.value = sale.branch;
      els.saleProduct.value = sale.productId;
      els.customerFirstName.value = sale.customerFirstName || '';
      els.customerLastName.value = sale.customerLastName || '';
      els.saleQuantity.value = sale.quantity;
      els.saleDate.value = sale.date;
      els.saleTime.value = sale.time || '';
      els.salePayment.value = sale.paymentMethod;
      els.saleFormTitle.textContent = 'Editar venta';
      els.saleSubmit.textContent = 'Guardar cambios';
      els.saleCancel.hidden = false;
      updateSalePreview();
      $('#ventas').scrollIntoView({ behavior: 'smooth', block: 'center' });
      els.saleQuantity.focus({ preventScroll: true });
    }
    if (action === 'delete-sale') {
      const sale = state.ventas.find((item) => item.id === id);
      if (!sale || !window.confirm(`¿Eliminar la venta de ${sale.quantity} unidad(es) de "${sale.productName}"?`)) return;
      state.ventas = state.ventas.filter((item) => item.id !== id);
      state.productos = state.productos.map((product) => product.id === sale.productId
        ? { ...product, stock: product.stock + sale.quantity }
        : product);
      if (!persist()) return;
      renderAll();
      if (els.saleId.value === id) resetSaleForm();
      showMessage('La venta se eliminó correctamente.');
    }
  };

  const csvCell = (value) => {
    const text = String(value ?? '');
    const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  };
  const exportCsv = () => {
    const sales = getFilteredSales();
    if (!sales.length) return showMessage('No hay ventas para exportar con los filtros seleccionados.', true);
    const rows = [
      ['Fecha', 'Hora', 'Sede', 'Nombre del cliente', 'Apellido del cliente', 'Producto', 'Cantidad', 'Método de pago', 'Precio unitario', 'Total', 'Costo', 'Ganancia'],
      ...sales.map((sale) => [sale.date, sale.time || 'Sin hora', sale.branch, sale.customerFirstName, sale.customerLastName, [sale.productName, sale.productVariety].filter(Boolean).join(' · '), sale.quantity, sale.paymentMethod, sale.unitPrice.toFixed(2), getSaleTotal(sale).toFixed(2), getSaleCost(sale).toFixed(2), getSaleProfit(sale).toFixed(2)])
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `CCP-STADISTICA-reporte-${localDateString()}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage(`${sales.length} ventas exportadas a CSV compatible con Excel.`);
  };

  const clearFilters = () => {
    els.filterFrom.value = '';
    els.filterTo.value = '';
    els.filterProduct.value = '';
    els.filterBranch.value = '';
    els.filterPayment.value = '';
    els.filterSearch.value = '';
    renderReports();
  };

  const VIEW_TITLES = {
    inicio: 'Resumen general',
    ventas: 'Registrar venta',
    productos: 'Productos',
    historial: 'Historial de ventas',
    estadisticas: 'Estadísticas',
    reportes: 'Reportes'
  };

  const activateView = (viewName, updateHash = false) => {
    const activeView = Object.hasOwn(VIEW_TITLES, viewName) ? viewName : 'inicio';
    document.querySelectorAll('[data-view-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.viewPanel !== activeView;
    });
    document.querySelectorAll('.main-nav .nav-link').forEach((link) => {
      const active = link.dataset.viewLink === activeView;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    $('#current-view-title').textContent = VIEW_TITLES[activeView];
    if (updateHash && window.location.hash !== `#${activeView}`) {
      window.location.hash = activeView;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setupNavigation = () => {
    const sidebar = $('#sidebar');
    const toggle = $('#menu-toggle');
    toggle.addEventListener('click', () => {
      const open = sidebar.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    });
    document.querySelectorAll('[data-view-link]').forEach((link) => {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        activateView(link.dataset.viewLink, true);
        sidebar.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Abrir menú');
      });
    });
    window.addEventListener('hashchange', () => activateView(window.location.hash.slice(1)));
    activateView(window.location.hash.slice(1));
  };

  const initialize = (data) => {
    state = normalizeData(data);
    $('#admin-name').textContent = state.administrador.nombre;
    $('#admin-role').textContent = `${state.administrador.cargo} · ${state.administrador.edad} años`;
    $('#today-label').textContent = new Intl.DateTimeFormat('es-VE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
    els.saleDate.value = localDateString();
    els.saleTime.value = localTimeString();
    els.saleForm.addEventListener('submit', handleSaleSubmit);
    els.productForm.addEventListener('submit', handleProductSubmit);
    els.saleProduct.addEventListener('change', updateSalePreview);
    els.saleQuantity.addEventListener('input', updateSalePreview);
    els.productPrice.addEventListener('input', updateProductMargin);
    els.productCost.addEventListener('input', updateProductMargin);
    els.saleCancel.addEventListener('click', resetSaleForm);
    els.productCancel.addEventListener('click', resetProductForm);
    els.productsBody.addEventListener('click', handleTableAction);
    els.salesBody.addEventListener('click', handleTableAction);
    [els.filterFrom, els.filterTo, els.filterProduct, els.filterBranch, els.filterPayment].forEach((input) => input.addEventListener('change', renderReports));
    els.filterSearch.addEventListener('input', renderReports);
    $('#clear-filters').addEventListener('click', clearFilters);
    $('#export-excel').addEventListener('click', exportCsv);
    $('#export-pdf').addEventListener('click', () => {
      if (!getFilteredSales().length) return showMessage('No hay ventas para exportar con los filtros seleccionados.', true);
      window.print();
    });
    setupNavigation();
    renderAll();
  };

  const loadData = async () => {
    let initialData;
    let fileModeNotice = false;
    try {
      if (window.location.protocol === 'file:') {
        initialData = FILE_PROTOCOL_INITIAL_DATA;
        fileModeNotice = true;
      } else {
        const response = await fetch('data.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`No fue posible leer data.json (HTTP ${response.status}).`);
        initialData = await response.json();
      }
    } catch (error) {
      document.body.innerHTML = `<main class="load-error"><h1>No se pudo iniciar CCP STADISTICA</h1><p>${escapeHtml(error.message)} Abre la aplicación desde un servidor local para que el navegador pueda leer el archivo de datos.</p></main>`;
      return;
    }

    let saved = null;
    let storageNotice = '';
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      storageAvailable = false;
      storageNotice = `El navegador bloqueó el almacenamiento local. Los cambios solo estarán disponibles mientras no cierres esta pestaña. Detalle: ${error.message}`;
    }

    try {
      initialize(saved ? JSON.parse(saved) : initialData);
      if (storageNotice) showMessage(storageNotice, true);
      else if (fileModeNotice) showMessage('Aplicación abierta directamente desde el archivo. Los datos se guardan en este navegador; data.json solo puede leerse desde un servidor.', false, true);
    } catch (error) {
      if (saved) {
        try {
          initialize(initialData);
          showMessage(`No se pudieron recuperar los datos guardados; se cargó la configuración inicial. El respaldo almacenado no fue modificado. Detalle: ${error.message}`, true);
        } catch (initialError) {
          document.body.innerHTML = `<main class="load-error"><h1>No se pudo iniciar CCP STADISTICA</h1><p>${escapeHtml(initialError.message)}</p></main>`;
        }
      } else {
        document.body.innerHTML = `<main class="load-error"><h1>No se pudo iniciar CCP STADISTICA</h1><p>${escapeHtml(error.message)}</p></main>`;
      }
    }
  };

  document.addEventListener('DOMContentLoaded', loadData);
})();
