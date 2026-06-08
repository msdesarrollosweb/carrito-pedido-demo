(function () {
  'use strict';

  const PHONE = '549151111111';
  const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSo7CnU77BGZoDTu52MewzWPD3NN0dOQ_1ckZJiafMDtp4W4nPLr7RVypqqP1s1jvnDHWVYH-734S7a/pub?output=csv';
  const LOCAL_CSV_URL = 'productos.csv';
  const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

  let products = [];
  let categories = ['Todos'];
  const state = { category: 'Todos', query: '', cart: new Map() };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function text(value) { return document.createTextNode(String(value)); }
  function setChildren(node, children) { if (node) node.replaceChildren(...children); }
  function normalize(value) { return String(value || '').trim(); }
  function safeText(value, max = 220) { return normalize(value).replace(/[<>]/g, '').slice(0, max); }
  function safePrice(value) {
    const clean = String(value || '0').replace(/[^0-9.,-]/g, '').replace(',', '.');
    const number = Number.parseFloat(clean);
    return Number.isFinite(number) && number >= 0 ? Math.round(number) : 0;
  }
  function safeBool(value) { return ['si', 'sí', 'true', '1', 'destacado', 'x'].includes(normalize(value).toLowerCase()); }
  function safeImg(value) {
    const img = safeText(value, 180);
    if (!img) return 'assets/img/hero-food.jpg';
    if (/^(assets\/img\/)[a-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(img)) return img;
    if (/^https:\/\//i.test(img)) return img;
    return 'assets/img/hero-food.jpg';
  }
  function findProduct(id) { return products.find((product) => product.id === id); }
  function cartQty(id) { return state.cart.get(id) || 0; }
  function cartCount() { return Array.from(state.cart.values()).reduce((sum, qty) => sum + qty, 0); }
  function cartTotal() { return Array.from(state.cart.entries()).reduce((sum, [id, qty]) => sum + (findProduct(id)?.price || 0) * qty, 0); }

  function parseCSV(csvText) {
    const rows = [];
    let row = [];
    let value = '';
    let inQuotes = false;
    const input = String(csvText || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < input.length; i += 1) {
      const char = input[i];
      const next = input[i + 1];
      if (char === '"') {
        if (inQuotes && next === '"') { value += '"'; i += 1; } else { inQuotes = !inQuotes; }
      } else if (char === ',' && !inQuotes) {
        row.push(value); value = '';
      } else if ((char === '\n' || char === '\r') && !inQuotes) {
        if (char === '\r' && next === '\n') i += 1;
        row.push(value); value = '';
        if (row.some((cell) => normalize(cell) !== '')) rows.push(row);
        row = [];
      } else {
        value += char;
      }
    }
    row.push(value);
    if (row.some((cell) => normalize(cell) !== '')) rows.push(row);
    return rows;
  }

  function rowsToProducts(rows) {
    if (!rows.length) return [];

    const headers = rows[0].map((header) => normalize(header).toLowerCase());
    const index = (...names) => names.map((name) => headers.indexOf(name)).find((position) => position >= 0) ?? -1;
    const cell = (row, ...names) => {
      const position = index(...names);
      return position >= 0 ? row[position] : '';
    };

    const required = [
      index('id'),
      index('categoria', 'category'),
      index('nombre', 'name'),
      index('descripcion', 'desc', 'description'),
      index('precio', 'price')
    ];

    if (required.some((position) => position === -1)) {
      console.warn('El Sheets/CSV no tiene las columnas requeridas. Usá: id, categoria, nombre, descripcion, precio, personas, imagen');
      return [];
    }

    return rows.slice(1).map((row) => ({
      id: safeText(cell(row, 'id'), 60),
      category: safeText(cell(row, 'categoria', 'category'), 60),
      name: safeText(cell(row, 'nombre', 'name'), 90),
      desc: safeText(cell(row, 'descripcion', 'desc', 'description'), 240),
      price: safePrice(cell(row, 'precio', 'price')),
      people: safeText(cell(row, 'personas', 'people'), 80) || 'unidad',
      img: safeImg(cell(row, 'imagen', 'img')),
      fallback: safeText(cell(row, 'emoji', 'fallback'), 8) || '🍽',
      featured: safeBool(cell(row, 'destacado', 'featured'))
    })).filter((product) => product.id && product.category && product.name && product.price >= 0);
  }

  async function fetchCSV(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`No se pudo cargar ${url}`);
    return response.text();
  }

  async function loadProducts() {
    const sources = [SHEET_CSV_URL, LOCAL_CSV_URL];
    for (const source of sources) {
      try {
        const csvText = await fetchCSV(source);
        const loaded = rowsToProducts(parseCSV(csvText));
        if (loaded.length) {
          products = loaded;
          categories = ['Todos', ...Array.from(new Set(products.map((product) => product.category)))];
          return;
        }
      } catch (error) {
        console.warn('Fuente de productos no disponible:', source, error);
      }
    }
    products = [];
    categories = ['Todos'];
  }

  function createButton(label, className, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.append(text(label));
    button.addEventListener('click', onClick);
    return button;
  }

  function imageErrorHandler(event) {
    const image = event.currentTarget;
    image.closest('.product-media')?.classList.add('image-error');
    image.closest('.hero-card')?.classList.add('image-error');
  }

  function renderCategories() {
    const select = $('#categorySelect');
    setChildren(select, categories.map((category) => {
      const option = document.createElement('option');
      option.value = category;
      option.selected = state.category === category;
      option.append(text(category));
      return option;
    }));
  }

  function productCard(product) {
    const card = document.createElement('article');
    card.className = 'product-card';

    const media = document.createElement('div');
    media.className = 'product-media';
    const img = document.createElement('img');
    img.src = product.img;
    img.alt = product.name;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', imageErrorHandler, { once: true });
    const fallback = document.createElement('div');
    fallback.className = 'fallback-media';
    fallback.append(text(product.fallback || '🍽'));
    media.append(img, fallback);

    const body = document.createElement('div');
    body.className = 'product-body';
    const pill = document.createElement('span');
    pill.className = 'kicker';
    pill.append(text(`${product.category} • ${product.people}`));
    const title = document.createElement('h3');
    title.append(text(product.name));
    const desc = document.createElement('p');
    desc.append(text(product.desc));

    const meta = document.createElement('div');
    meta.className = 'product-meta';
    const price = document.createElement('strong');
    price.className = 'price';
    price.append(text(money.format(product.price)));
    const controls = quantityControls(product.id);
    meta.append(price, controls);
    body.append(pill, title, desc, meta);
    card.append(media, body);
    return card;
  }

  function quantityControls(id) {
    const controls = document.createElement('div');
    controls.className = 'qty-controls';
    const minus = createButton('−', '', () => updateCart(id, -1));
    minus.setAttribute('aria-label', 'Quitar unidad');
    const count = document.createElement('span');
    count.dataset.qtyFor = id;
    count.append(text(cartQty(id)));
    const plus = createButton('+', '', () => updateCart(id, 1));
    plus.setAttribute('aria-label', 'Agregar unidad');
    controls.append(minus, count, plus);
    return controls;
  }

  function renderProducts() {
    const grid = $('#productsGrid');
    const normalized = state.query.trim().toLowerCase();
    const filtered = products.filter((product) => {
      const matchCategory = state.category === 'Todos' || product.category === state.category;
      const matchQuery = !normalized || `${product.name} ${product.desc} ${product.category}`.toLowerCase().includes(normalized);
      return matchCategory && matchQuery;
    });
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-cart';
      empty.append(text('No encontré productos con ese filtro. Probá con otra categoría o búsqueda.'));
      setChildren(grid, [empty]);
      return;
    }
    setChildren(grid, filtered.map(productCard));
    syncQtyLabels();
  }

  function renderFeatured() {
    const wrapper = $('#featuredPromos');
    const promos = products.filter((product) => product.featured);
    if (!promos.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-cart';
      empty.append(text('Todavía no hay combos destacados cargados.'));
      setChildren(wrapper, [empty]);
      return;
    }
    setChildren(wrapper, promos.map((product, index) => {
      const card = document.createElement('article');
      card.className = `promo-card${index === 0 ? ' best' : ''}`;
      const pill = document.createElement('span');
      pill.className = 'kicker';
      pill.append(text(product.people));
      const title = document.createElement('h3');
      title.append(text(product.name));
      const desc = document.createElement('p');
      desc.append(text(product.desc));
      const price = document.createElement('strong');
      price.append(text(money.format(product.price)));
      const btn = createButton('Agregar al carrito', 'btn btn-primary block', () => updateCart(product.id, 1, true));
      card.append(pill, title, desc, price, btn);
      return card;
    }));
  }

  function updateCart(id, delta, openAfter = false) {
    const current = cartQty(id);
    const next = Math.max(0, Math.min(99, current + delta));
    if (next === 0) state.cart.delete(id); else state.cart.set(id, next);
    syncCart();
    if (openAfter) openCart();
  }

  function syncQtyLabels() {
    $$('[data-qty-for]').forEach((node) => {
      node.textContent = String(cartQty(node.dataset.qtyFor));
    });
  }

  function syncCart() {
    syncQtyLabels();
    $$('[data-cart-count]').forEach((node) => { node.textContent = String(cartCount()); });
    $('#cartTotal').textContent = money.format(cartTotal());
    renderCartItems();
    updateWhatsappLink();
  }

  function renderCartItems() {
    const container = $('#cartItems');
    if (!state.cart.size) {
      const empty = document.createElement('div');
      empty.className = 'empty-cart';
      empty.append(text('Tu carrito está vacío. Sumá productos para enviar el pedido por WhatsApp.'));
      setChildren(container, [empty]);
      return;
    }
    const nodes = Array.from(state.cart.entries()).map(([id, qty]) => {
      const product = findProduct(id);
      if (!product) return null;
      const item = document.createElement('div');
      item.className = 'cart-item';
      const info = document.createElement('div');
      const name = document.createElement('strong');
      name.append(text(product.name));
      const detail = document.createElement('small');
      detail.append(text(`${qty} x ${money.format(product.price)} = ${money.format(product.price * qty)}`));
      info.append(name, detail);
      item.append(info, quantityControls(id));
      return item;
    }).filter(Boolean);
    setChildren(container, nodes);
  }

  function updateWhatsappLink() {
    const link = $('#sendWhatsapp');
    if (!state.cart.size) {
      link.href = '#productos';
      link.setAttribute('aria-disabled', 'true');
      return;
    }
    link.removeAttribute('aria-disabled');
    const name = safeText($('#customerName').value, 40);
    const date = safeText($('#eventDate').value, 20);
    const note = safeText($('#orderNote').value, 180);
    const lines = ['Hola! Quiero consultar por comida para un cumpleaños/evento.', ''];
    if (name) lines.push(`Nombre: ${name}`);
    if (date) lines.push(`Fecha del cumpleaños/evento: ${date}`);
    lines.push('Pedido:');
    state.cart.forEach((qty, id) => {
      const product = findProduct(id);
      if (product) lines.push(`- ${qty} x ${product.name} (${money.format(product.price)} c/u)`);
    });
    lines.push('');
    lines.push(`Total estimado: ${money.format(cartTotal())}`);
    if (note) lines.push(`Comentario: ${note}`);
    lines.push('', 'Quedo atento/a a disponibilidad, descuento por cantidad y forma de entrega/retiro.');
    link.href = `https://wa.me/${PHONE}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  function openCart() {
    const drawer = $('#cartDrawer');
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    $('#customerName').focus({ preventScroll: true });
  }

  function closeCart() {
    const drawer = $('#cartDrawer');
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function bindEvents() {
    $$('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', (event) => {
        const target = document.querySelector(link.getAttribute('href'));
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    $('#searchInput').addEventListener('input', (event) => {
      state.query = event.target.value;
      renderProducts();
    });
    $('#categorySelect').addEventListener('change', (event) => {
      state.category = event.target.value;
      renderProducts();
    });
    $$('[data-cart-open]').forEach((button) => button.addEventListener('click', openCart));
    $$('[data-cart-close]').forEach((button) => button.addEventListener('click', closeCart));
    $('#cartDrawer').addEventListener('click', (event) => { if (event.target.id === 'cartDrawer') closeCart(); });
    $('#clearCart').addEventListener('click', () => { state.cart.clear(); syncCart(); });
    ['customerName', 'eventDate', 'orderNote'].forEach((id) => {
      $(`#${id}`).addEventListener('input', updateWhatsappLink);
    });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeCart(); });
    $$('img[data-fallback]').forEach((img) => img.addEventListener('error', imageErrorHandler, { once: true }));
  }

  function addStructuredData() {
    const data = {
      '@context': 'https://schema.org',
      '@type': 'FoodEstablishment',
      name: 'Delicias de la tía',
      description: 'Venta de comida para cumpleaños y eventos: combos, paquetes por mayor y comida para eventos con pedidos por WhatsApp.',
      telephone: '+54 15 1111 1111',
      servesCuisine: ['Combos para eventos', 'Hamburguesas', 'Panchos', 'Pizzas', 'Empanadas', 'Snacks'],
      sameAs: [`https://wa.me/${PHONE}`]
    };
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(data);
    document.head.appendChild(script);
  }

  async function init() {
    await loadProducts();
    renderFeatured();
    renderCategories();
    renderProducts();
    bindEvents();
    syncCart();
    addStructuredData();
  }

  init();
}());
