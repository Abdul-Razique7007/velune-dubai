/* ============================================================================
   DUBAI — Interactive Application Engine
   Created & Directed by Abdul Razique
   ============================================================================ */

(function () {
  'use strict';

  const DATA = window.DUBAI_DATA;
  const STORAGE_KEY = 'dubai_store_cart_v1';

  const AUTO_SLIDE_MS = 3800;

  const state = {
    view: 'looks',             // 'looks' | 'rail' | 'catalog' | 'detail' | 'bag'
    activeLookIndex: 2,        // Starts on LOOK 03 / 03 — Off duty (matches reel)
    autoSlideEnabled: true,
    autoSlidePaused: false,
    railFilter: 'all',
    catalogFilter: 'all',
    catalogQuery: '',
    catalogSort: 'featured',
    catalogOpenSizeId: null,   // Inline quick size picker inside Catalog card
    selectedProductId: 'satin-slip',
    selectedSize: null,
    detailOrigin: 'rail',      // 'rail' | 'looks'
    detailJustAdded: false,
    promoApplied: false,
    cart: loadCart(),
    checkoutPayment: 'card',
    checkoutDelivery: 'express',
    orderConfirmation: null,
  };

  /* --------------------------------------------------------------------------
     Utilities
  -------------------------------------------------------------------------- */
  function loadCart() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((item) => DATA.products[item.productId]) : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.cart));
    } catch {
      // Ignore storage quota errors in restricted contexts
    }
  }

  function formatAED(amount) {
    return `${Math.round(amount).toLocaleString('en-US')} AED`;
  }

  function totalItemCount() {
    return state.cart.reduce((sum, item) => sum + item.qty, 0);
  }

  function subtotalAmount() {
    return state.cart.reduce((sum, item) => {
      const product = DATA.products[item.productId];
      return sum + (product ? product.price * item.qty : 0);
    }, 0);
  }

  function isInBag(productId) {
    return state.cart.some((item) => item.productId === productId);
  }

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('toast-notice');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2300);
  }

  let burstTimer = null;
  function playBagBurstAnimation(product) {
    const stage = document.getElementById('bag-drop-stage');
    const rig = document.getElementById('bag-drop-rig');
    const dropImg = document.getElementById('bag-drop-item-img');
    if (!stage || !rig || !dropImg) return;

    if (product && product.image) {
      dropImg.src = product.image;
      dropImg.alt = product.name || '';
    }

    // Position the burgundy bag cleanly in the lower-center zone (matches reel)
    rig.style.setProperty('--bag-x', state.view === 'detail' ? '-9vw' : '-2vw');

    stage.classList.remove('is-playing');
    void stage.offsetWidth;
    stage.classList.add('is-playing');

    clearTimeout(burstTimer);
    burstTimer = setTimeout(() => {
      stage.classList.remove('is-playing');
    }, 1520);
  }

  function updateBagBadge(bump = false) {
    const badge = document.getElementById('bag-badge');
    if (!badge) return;
    const count = totalItemCount();
    badge.textContent = String(count);
    badge.classList.toggle('has-items', count > 0);
    if (bump) {
      badge.classList.remove('is-bump');
      void badge.offsetWidth;
      badge.classList.add('is-bump');
    }
  }

  function addItemToCart(productId, size) {
    const product = DATA.products[productId];
    if (!product) return;
    const resolvedSize = product.isBag ? 'One Size' : size;
    if (!resolvedSize) return;

    const existing = state.cart.find(
      (item) => item.productId === productId && item.size === resolvedSize
    );
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        productId,
        size: resolvedSize,
        qty: 1,
        addedAt: Date.now(),
      });
    }

    saveCart();
    playBagBurstAnimation(product);
    setTimeout(() => updateBagBadge(true), 760);
    showToast(`${product.name} (${resolvedSize}) added to your bag`);
  }

  /* --------------------------------------------------------------------------
     Header Underline & View Navigation
  -------------------------------------------------------------------------- */
  function positionNavUnderline() {
    const underline = document.getElementById('nav-underline');
    const activeTab = document.querySelector(`.nav-tab[data-nav="${state.view === 'detail' ? 'rail' : state.view}"]`);
    if (!underline || !activeTab) {
      if (underline) underline.style.opacity = '0';
      return;
    }
    underline.style.opacity = '1';
    underline.style.width = `${activeTab.offsetWidth}px`;
    underline.style.transform = `translateX(${activeTab.offsetLeft}px)`;
  }

  function setView(nextView, options = {}) {
    state.view = nextView;
    const views = document.querySelectorAll('.view');
    views.forEach((v) => {
      v.classList.remove('is-active', 'is-returning-from-bag');
    });

    const target = document.getElementById(`view-${nextView}`);
    if (target) {
      target.classList.add('is-active');
      if (options.returnFromBag) {
        target.classList.add('is-returning-from-bag');
      }
    }

    document.querySelectorAll('.nav-tab').forEach((tab) => {
      const tabKey = tab.getAttribute('data-nav');
      const isActive = tabKey === nextView || (nextView === 'detail' && tabKey === 'rail');
      tab.classList.toggle('is-active', isActive);
      if (isActive) {
        tab.setAttribute('aria-current', 'page');
      } else {
        tab.removeAttribute('aria-current');
      }
    });

    positionNavUnderline();
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (nextView === 'looks') {
      renderLooksView();
      restartAutoSlide();
    } else {
      stopAutoSlide();
    }
    if (nextView === 'rail') renderRailView();
    if (nextView === 'catalog') renderCatalogView();
    if (nextView === 'detail') renderDetailView();
    if (nextView === 'bag') renderBagView();
  }

  /* --------------------------------------------------------------------------
     Auto-Slide Engine for 3D Looks Carousel
  -------------------------------------------------------------------------- */
  let autoSlideTimer = null;

  function stopAutoSlide() {
    if (autoSlideTimer) {
      clearInterval(autoSlideTimer);
      autoSlideTimer = null;
    }
  }

  function isAnyModalOpen() {
    return Boolean(document.querySelector('.modal-backdrop:not([hidden])'));
  }

  function updateAutoSlideVisuals() {
    const dotsWrap = document.getElementById('carousel-dots');
    const toggleBtn = document.getElementById('auto-slide-toggle');
    const running =
      state.autoSlideEnabled &&
      !state.autoSlidePaused &&
      state.view === 'looks' &&
      !document.hidden &&
      !isAnyModalOpen();

    if (dotsWrap) {
      dotsWrap.classList.toggle('is-auto-running', running);
      dotsWrap.style.setProperty('--slide-ms', `${AUTO_SLIDE_MS}ms`);
    }
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(state.autoSlideEnabled));
      toggleBtn.setAttribute(
        'aria-label',
        state.autoSlideEnabled ? 'Pause auto slide' : 'Resume auto slide'
      );
      toggleBtn.innerHTML = state.autoSlideEnabled
        ? '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3.5" y="3" width="3" height="10" rx="0.6"/><rect x="9.5" y="3" width="3" height="10" rx="0.6"/></svg>'
        : '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 3.1a.5.5 0 0 1 .76-.43l7.4 4.9a.5.5 0 0 1 0 .86l-7.4 4.9a.5.5 0 0 1-.76-.43V3.1Z"/></svg>';
    }
  }

  function restartAutoSlide() {
    stopAutoSlide();
    updateAutoSlideVisuals();
    if (!state.autoSlideEnabled || state.view !== 'looks') return;
    autoSlideTimer = setInterval(() => {
      if (state.autoSlidePaused || state.view !== 'looks' || document.hidden || isAnyModalOpen()) {
        return;
      }
      stepLook(1, false);
    }, AUTO_SLIDE_MS);
  }

  /* --------------------------------------------------------------------------
     VIEW 1: LOOKS (3D Lookbook Carousel)
  -------------------------------------------------------------------------- */
  function ensureCarouselSlides(stage) {
    if (stage.querySelectorAll('.look-slide').length === DATA.looks.length) return;
    stage.innerHTML = DATA.looks
      .map((look, i) => `
        <div class="look-slide" data-look-index="${i}" role="button" tabindex="0" aria-label="View ${look.title}">
          <img class="cutout-img" src="${look.modelImage}" alt="${look.title} — DUBAI lookbook" />
          <span class="model-floor-shadow" aria-hidden="true"></span>
        </div>
      `)
      .join('');
  }

  function renderLooksView() {
    const stage = document.getElementById('carousel-stage');
    const dotsWrap = document.getElementById('carousel-dots');
    const infoCol = document.getElementById('looks-info-col');
    if (!stage || !dotsWrap || !infoCol) return;

    const total = DATA.looks.length;
    const activeIdx = state.activeLookIndex;
    const prevIdx = (activeIdx - 1 + total) % total;
    const nextIdx = (activeIdx + 1) % total;

    // Keep slide DOM nodes persistent so CSS 3D transitions animate smoothly
    ensureCarouselSlides(stage);
    stage.querySelectorAll('.look-slide').forEach((slide, i) => {
      slide.classList.remove('is-center', 'is-prev', 'is-next');
      if (i === activeIdx) {
        slide.classList.add('is-center');
        slide.setAttribute('tabindex', '-1');
      } else {
        slide.classList.add(i === prevIdx ? 'is-prev' : 'is-next');
        slide.setAttribute('tabindex', '0');
      }
    });

    dotsWrap.innerHTML = DATA.looks
      .map((look, i) => `
        <button type="button" class="carousel-dot ${i === activeIdx ? 'is-active' : ''}" data-look-index="${i}" role="tab" aria-selected="${i === activeIdx}" aria-label="Select ${look.title}">
          ${i === activeIdx ? '<span class="dot-progress" aria-hidden="true"></span>' : ''}
        </button>
      `)
      .join('');
    updateAutoSlideVisuals();

    const look = DATA.looks[activeIdx];
    const productsHtml = look.productIds
      .map((pid) => {
        const p = DATA.products[pid];
        const added = p.isBag && isInBag(p.id);
        const btnClass = added ? 'btn-burgundy' : 'btn-primary';
        const btnLabel = p.isBag ? (added ? 'In bag' : 'Add to bag') : 'Select size';
        return `
          <article class="look-item-card">
            <button type="button" class="look-item-thumb ${p.isBag ? 'is-bag' : ''}" data-open-product="${p.id}" aria-label="Explore ${p.name}">
              <img class="cutout-img" src="${p.image}" alt="${p.name}" />
            </button>
            <div class="look-item-meta">
              <span class="look-item-name">${p.name}</span>
              <span class="look-item-price">${formatAED(p.price)}</span>
            </div>
            <button type="button" class="btn ${btnClass} look-item-btn" data-look-action="${p.isBag ? 'quick-add' : 'select-size'}" data-product-id="${p.id}">
              ${btnLabel}
            </button>
          </article>
        `;
      })
      .join('');

    infoCol.innerHTML = `
      <div class="look-header">
        <span class="micro-label">${look.indexLabel}</span>
        <h1 class="display-serif look-title">${look.title}</h1>
        <p class="look-caption">${look.caption}</p>
      </div>
      <div class="look-items-grid">${productsHtml}</div>
      <div class="looks-helper-bar">
        <span>Same-day Dubai courier</span>
        <span aria-hidden="true">·</span>
        <button type="button" class="looks-helper-link" data-nav="catalog">Browse full catalog →</button>
      </div>
    `;
  }

  function stepLook(delta, resetTimer = true) {
    const total = DATA.looks.length;
    state.activeLookIndex = (state.activeLookIndex + delta + total) % total;
    renderLooksView();
    if (resetTimer) restartAutoSlide();
  }

  /* --------------------------------------------------------------------------
     VIEW 2: THE RAIL (Suspended Horizontal Clothing Rack)
  -------------------------------------------------------------------------- */
  function renderRailView() {
    const filterWrap = document.getElementById('rail-filters');
    const rackWrap = document.getElementById('rail-garments');
    const countLabel = document.getElementById('rail-count-label');
    if (!filterWrap || !rackWrap || !countLabel) return;

    filterWrap.innerHTML = DATA.railCategories
      .map((cat) => `
        <button type="button" class="rail-filter-btn ${state.railFilter === cat.id ? 'is-active' : ''}" data-rail-filter="${cat.id}" role="tab" aria-selected="${state.railFilter === cat.id}">
          ${cat.label}
        </button>
      `)
      .join('');

    let matchingCount = 0;
    rackWrap.innerHTML = DATA.railOrder
      .map((pid) => {
        const p = DATA.products[pid];
        const matches = state.railFilter === 'all' || p.category === state.railFilter;
        if (matches) matchingCount += 1;
        return `
          <button type="button" class="rail-piece ${matches ? '' : 'is-dimmed'}" data-open-product="${p.id}" data-origin="rail" aria-label="Explore ${p.name}, ${formatAED(p.price)}">
            <div class="rail-piece-img-wrap">
              <img class="cutout-img" src="${p.image}" alt="${p.name} on wooden hanger" />
            </div>
            <div class="rail-piece-tooltip">
              <strong>${p.name}</strong>
              <span>${formatAED(p.price)}</span>
            </div>
          </button>
        `;
      })
      .join('');

    const padded = String(matchingCount).padStart(2, '0');
    countLabel.textContent = `${padded} ${matchingCount === 1 ? 'PIECE' : 'PIECES'}`;
  }

  /* --------------------------------------------------------------------------
     VIEW 3: PRODUCT DETAIL (Ghosted Rail + Product Stack + FLIP Morph)
  -------------------------------------------------------------------------- */
  let pendingFlipRect = null;
  let shouldAnimateDetail = false;

  function openProductDetail(productId, origin = 'rail', sourceEl = null) {
    const product = DATA.products[productId];
    if (!product) return;
    if (sourceEl) {
      const img = sourceEl.querySelector('img') || sourceEl;
      pendingFlipRect = img.getBoundingClientRect();
    } else {
      pendingFlipRect = null;
    }
    state.selectedProductId = productId;
    state.selectedSize = product.isBag ? 'One Size' : null;
    state.detailOrigin = origin;
    state.detailJustAdded = false;
    shouldAnimateDetail = true;
    setView('detail');
  }

  function renderDetailView() {
    const visualCol = document.getElementById('detail-visual-col');
    const infoCol = document.getElementById('detail-info-col');
    if (!visualCol || !infoCol) return;

    const p = DATA.products[state.selectedProductId] || DATA.products['satin-slip'];
    const look = DATA.looks.find((l) => l.id === p.lookId);

    const backText = state.detailOrigin === 'looks' && look ? `Back to ${look.title}` : 'Back to the rail';

    if (p.isBag) {
      visualCol.innerHTML = `
        <div class="detail-bag-showcase">
          <img class="cutout-img" src="${p.image}" alt="${p.name}" />
          <span class="detail-floor-shadow" aria-hidden="true"></span>
        </div>
        <span class="inspect-3d-hint" aria-hidden="true">Move or drag to inspect in 3D</span>
        <button type="button" class="back-link detail-back-btn" id="detail-back-btn">
          <span aria-hidden="true">←</span> <span>${backText}</span>
        </button>
      `;
    } else {
      const allRail = DATA.railOrder;
      const selIdx = Math.max(0, allRail.indexOf(p.id));
      // Keep a balanced 7-piece curved crescent centered on the selected garment
      const half = 3;
      let start = Math.max(0, selIdx - half);
      let end = Math.min(allRail.length, start + 7);
      if (end - start < 7) start = Math.max(0, end - 7);
      const visibleRail = allRail.slice(start, end);
      const centerPos = Math.floor(visibleRail.length / 2);

      const rackHtml = visibleRail
        .map((pid, idx) => {
          const item = DATA.products[pid];
          const isSelected = pid === p.id;
          // Arc angle for curved 3D crescent showroom rack
          const offsetFromCenter = idx - centerPos;
          const arcAngle = offsetFromCenter * -5.5;
          return `
            <button type="button" class="ghost-item ${isSelected ? 'is-selected' : ''}" style="--arc-ry:${arcAngle}deg;" ${isSelected ? 'disabled aria-current="true"' : `data-open-product="${pid}" aria-label="Switch to ${item.name}"`}>
              <img class="cutout-img" src="${item.image}" alt="${item.name}" />
            </button>
          `;
        })
        .join('');

      visualCol.innerHTML = `
        <div class="detail-ghost-rack" aria-label="Browse other pieces on the rail">
          <div class="ghost-rail-bar" aria-hidden="true"></div>
          ${rackHtml}
        </div>
        <span class="inspect-3d-hint" aria-hidden="true">Move or drag to inspect in 3D</span>
        <button type="button" class="back-link detail-back-btn" id="detail-back-btn">
          <span aria-hidden="true">←</span> <span>${backText}</span>
        </button>
      `;
    }

    const sizeHtml = p.isBag
      ? `
        <div class="size-section">
          <div class="size-header">
            <span class="micro-label">SIZE</span>
          </div>
          <div class="size-grid" style="grid-template-columns: 140px;">
            <button type="button" class="size-btn is-selected" disabled>One Size</button>
          </div>
        </div>
      `
      : `
        <div class="size-section">
          <div class="size-header">
            <span class="micro-label">SELECT SIZE</span>
            <button type="button" class="size-guide-link" id="open-size-modal">Size guide</button>
          </div>
          <div class="size-grid" role="radiogroup" aria-label="Select size">
            ${p.sizes
              .map((sz) => `
                <button type="button" class="size-btn ${state.selectedSize === sz ? 'is-selected' : ''}" data-select-size="${sz}" role="radio" aria-checked="${state.selectedSize === sz}">
                  ${sz}
                </button>
              `)
              .join('')}
          </div>
          <p class="size-error" id="size-error" aria-live="polite"></p>
        </div>
      `;

    const ctaClass = state.detailJustAdded ? 'btn-primary' : 'btn-burgundy';
    const ctaText = state.detailJustAdded ? 'Added to bag' : 'Add to bag';

    const st = shouldAnimateDetail ? 'detail-stagger' : '';
    shouldAnimateDetail = false;

    infoCol.innerHTML = `
      <span class="micro-label ${st}" style="--stagger:0">${p.categoryLabel}</span>
      <h1 class="display-serif detail-title ${st}" style="--stagger:1">${p.name}</h1>
      <p class="detail-price ${st}" style="--stagger:2">${formatAED(p.price)}</p>
      <div class="detail-swatch-row ${st}" style="--stagger:3">
        <span class="swatch-dot" style="background:${p.colorHex};" aria-hidden="true"></span>
        <span>${p.color} / ${p.material}</span>
      </div>
      <p class="detail-description ${st}" style="--stagger:4">${p.description}</p>
      <div class="${st}" style="--stagger:5">${sizeHtml}</div>
      <div class="detail-cta-stack ${st}" style="--stagger:6">
        <button type="button" class="btn ${ctaClass} btn-block btn-arrow" id="detail-add-btn">
          <span>${ctaText}</span>
          <span aria-hidden="true">→</span>
        </button>
        ${look ? `
          <button type="button" class="detail-look-link" data-jump-look="${look.id}">
            <span>Styled in <em>${look.title}</em></span>
            <span>View look →</span>
          </button>
        ` : ''}
      </div>
      <div class="detail-accordion ${st}" style="--stagger:7">
        <details>
          <summary>Fabric &amp; Care</summary>
          <p>${p.care}</p>
        </details>
        <details>
          <summary>Dubai Delivery &amp; Returns</summary>
          <p>Same-day courier delivery across Downtown Dubai, DIFC, Marina, and Palm Jumeirah on orders placed before 7:00 PM GST. Complimentary over 1,000 AED. Free 14-day exchanges.</p>
        </details>
      </div>
    `;

    // FLIP shared-element glide from clicked rail/look item into hero spot
    if (pendingFlipRect) {
      const from = pendingFlipRect;
      pendingFlipRect = null;
      const heroImg = visualCol.querySelector('.ghost-item.is-selected img, .detail-bag-showcase img');
      if (heroImg) {
        const to = heroImg.getBoundingClientRect();
        if (to.width > 0 && to.height > 0) {
          const dx = from.left + from.width / 2 - (to.left + to.width / 2);
          const dy = from.top + from.height / 2 - (to.top + to.height / 2);
          const sx = Math.max(0.35, Math.min(1.6, from.width / to.width));
          const sy = Math.max(0.35, Math.min(1.6, from.height / to.height));
          heroImg.animate(
            [
              { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
              { transform: 'translate(0px, 0px) scale(1, 1)' },
            ],
            {
              duration: 620,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }
          );
        }
      }
    }
  }

  /* --------------------------------------------------------------------------
     VIEW 4: CATALOG (Filterable, Searchable & Sortable Collection Grid)
  -------------------------------------------------------------------------- */
  function getFilteredCatalog() {
    const q = state.catalogQuery.trim().toLowerCase();
    let list = DATA.catalogOrder.map((id) => DATA.products[id]).filter(Boolean);

    if (state.catalogFilter !== 'all') {
      list = list.filter((p) => p.category === state.catalogFilter);
    }

    if (q) {
      list = list.filter((p) => {
        const hay = `${p.name} ${p.color} ${p.material} ${p.category} ${p.categoryLabel} ${p.description}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (state.catalogSort === 'price-asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (state.catalogSort === 'price-desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (state.catalogSort === 'name-asc') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }

  function renderCatalogView() {
    const filtersWrap = document.getElementById('catalog-filters');
    const gridWrap = document.getElementById('catalog-grid');
    const countLabel = document.getElementById('catalog-count-label');
    const searchInput = document.getElementById('catalog-search');
    const sortSelect = document.getElementById('catalog-sort');
    if (!filtersWrap || !gridWrap || !countLabel) return;

    if (searchInput && searchInput.value !== state.catalogQuery) {
      searchInput.value = state.catalogQuery;
    }
    if (sortSelect && sortSelect.value !== state.catalogSort) {
      sortSelect.value = state.catalogSort;
    }

    filtersWrap.innerHTML = DATA.catalogCategories
      .map((cat) => {
        const count =
          cat.id === 'all'
            ? DATA.catalogOrder.length
            : DATA.catalogOrder.filter((id) => DATA.products[id]?.category === cat.id).length;
        return `
          <button type="button" class="catalog-filter-pill ${state.catalogFilter === cat.id ? 'is-active' : ''}" data-catalog-filter="${cat.id}" role="tab" aria-selected="${state.catalogFilter === cat.id}">
            ${cat.label} <span class="pill-count">${String(count).padStart(2, '0')}</span>
          </button>
        `;
      })
      .join('');

    const items = getFilteredCatalog();
    const total = DATA.catalogOrder.length;
    countLabel.textContent = `THE COLLECTION · ${String(items.length).padStart(2, '0')} OF ${String(total).padStart(2, '0')} PIECES`;

    if (items.length === 0) {
      gridWrap.innerHTML = `
        <div class="catalog-empty">
          <p class="display-serif catalog-empty-title">No pieces found</p>
          <p class="modal-copy">No items match "${state.catalogQuery}". Try another color, fabric, or category.</p>
          <button type="button" class="btn btn-outline" id="catalog-reset-btn">Reset filters</button>
        </div>
      `;
      return;
    }

    gridWrap.innerHTML = items
      .map((p) => {
        const added = isInBag(p.id);
        const sizeOpen = !p.isBag && state.catalogOpenSizeId === p.id;
        return `
          <article class="catalog-card">
            <button type="button" class="catalog-card-media ${p.isBag ? 'is-bag' : ''}" data-open-product="${p.id}" data-origin="catalog" aria-label="Explore ${p.name}">
              <img class="cutout-img" src="${p.image}" alt="${p.name}" loading="lazy" />
              ${added ? '<span class="catalog-inbag-tag">In bag</span>' : ''}
            </button>

            <div class="catalog-card-body">
              <div class="catalog-card-top">
                <span class="micro-label">${p.categoryLabel}</span>
                <span class="catalog-card-price">${formatAED(p.price)}</span>
              </div>

              <button type="button" class="catalog-card-title" data-open-product="${p.id}" data-origin="catalog">
                ${p.name}
              </button>

              <div class="catalog-card-swatch">
                <span class="swatch-dot" style="background:${p.colorHex};" aria-hidden="true"></span>
                <span>${p.color} · ${p.material}</span>
              </div>

              ${sizeOpen ? `
                <div class="catalog-quick-sizes" role="group" aria-label="Quick add size for ${p.name}">
                  ${p.sizes.map((sz) => `
                    <button type="button" class="quick-size-btn" data-quick-add-size="${sz}" data-product-id="${p.id}">${sz}</button>
                  `).join('')}
                </div>
              ` : `
                <div class="catalog-card-actions">
                  ${p.isBag ? `
                    <button type="button" class="btn ${added ? 'btn-burgundy' : 'btn-primary'} catalog-action-btn" data-catalog-quick-bag="${p.id}">
                      ${added ? 'In bag' : 'Add to bag'}
                    </button>
                  ` : `
                    <button type="button" class="btn btn-primary catalog-action-btn" data-catalog-toggle-size="${p.id}">
                      Quick add
                    </button>
                  `}
                  <button type="button" class="btn btn-outline catalog-explore-btn" data-open-product="${p.id}" data-origin="catalog">
                    Details
                  </button>
                </div>
              `}
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* --------------------------------------------------------------------------
     VIEW 5: YOUR BAG (Split Model Portrait + Live Cart)
  -------------------------------------------------------------------------- */
  function getFeaturedBagLook() {
    if (state.cart.length > 0) {
      const latest = state.cart[state.cart.length - 1];
      const product = DATA.products[latest.productId];
      if (product) {
        const match = DATA.looks.find((l) => l.id === product.lookId);
        if (match) return match;
      }
    }
    return DATA.looks[1]; // Default to After hours (burgundy slip dress)
  }

  function renderBagView() {
    const modelCol = document.getElementById('bag-model-col');
    const panelCol = document.getElementById('bag-panel-col');
    if (!modelCol || !panelCol) return;

    const featuredLook = getFeaturedBagLook();
    modelCol.innerHTML = `
      <div class="bag-model-3d">
        <img class="cutout-img" src="${featuredLook.modelImage}" alt="${featuredLook.title} — DUBAI" />
        <span class="model-floor-shadow" aria-hidden="true"></span>
      </div>
      <span class="bag-model-caption">${featuredLook.indexLabel} · ${featuredLook.title}</span>
    `;

    const count = totalItemCount();
    const padded = String(count).padStart(2, '0');

    if (state.cart.length === 0) {
      panelCol.innerHTML = `
        <div class="bag-header-row">
          <h1 class="display-serif bag-title">Your bag</h1>
          <span class="bag-count-num">00</span>
        </div>
        <div class="bag-empty">
          <p>Your bag is currently empty. Explore our curated looks, browse the 13-piece rail, or shop the full 15-piece catalog.</p>
          <button type="button" class="btn btn-burgundy btn-block" id="keep-shopping-btn">Keep shopping</button>
          <button type="button" class="btn btn-outline btn-block" data-nav="catalog">Browse catalog</button>
        </div>
      `;
      return;
    }

    const subtotal = subtotalAmount();
    const remaining = Math.max(0, DATA.brand.freeShippingThreshold - subtotal);
    const progressPct = Math.min(100, (subtotal / DATA.brand.freeShippingThreshold) * 100);
    const discount = state.promoApplied ? Math.round(subtotal * DATA.brand.promoPercent) : 0;
    const shipping = remaining === 0 ? 0 : DATA.brand.standardCourierFee;
    const grandTotal = subtotal - discount + shipping;

    const rowsHtml = state.cart
      .map((item, idx) => {
        const p = DATA.products[item.productId];
        return `
          <div class="bag-row">
            <div class="bag-row-thumb">
              <img class="cutout-img" src="${p.image}" alt="${p.name}" />
            </div>
            <div class="bag-row-details">
              <button type="button" class="bag-row-title" data-open-product="${p.id}">${p.name}</button>
              <span class="bag-row-sub">${p.color} / ${item.size}</span>
              <div class="bag-qty-controls">
                <button type="button" class="qty-btn" data-qty-delta="-1" data-cart-index="${idx}" aria-label="Decrease quantity of ${p.name}">−</button>
                <span class="qty-val">${item.qty}</span>
                <button type="button" class="qty-btn" data-qty-delta="1" data-cart-index="${idx}" aria-label="Increase quantity of ${p.name}">+</button>
                <button type="button" class="bag-remove-btn" data-remove-index="${idx}">Remove</button>
              </div>
            </div>
            <div class="bag-row-price">${formatAED(p.price * item.qty)}</div>
          </div>
        `;
      })
      .join('');

    panelCol.innerHTML = `
      <div class="bag-header-row">
        <h1 class="display-serif bag-title">Your bag</h1>
        <span class="bag-count-num">${padded}</span>
      </div>

      <div class="shipping-meter">
        <span>${remaining === 0 ? 'Complimentary same-day Dubai courier unlocked' : `Add ${formatAED(remaining)} more for complimentary Dubai courier`}</span>
        <div class="shipping-track"><div class="shipping-fill" style="width:${progressPct}%"></div></div>
      </div>

      <div class="bag-items-list">${rowsHtml}</div>

      <form class="promo-bar" id="promo-form">
        <input class="promo-input" id="promo-input" type="text" placeholder="Promo code (try DUBAI10)" value="${state.promoApplied ? DATA.brand.promoCode : ''}" ${state.promoApplied ? 'readonly' : ''} aria-label="Promo code" />
        <button type="submit" class="btn btn-outline">${state.promoApplied ? 'Applied' : 'Apply'}</button>
      </form>

      <div class="bag-summary">
        <div class="summary-row"><span>Subtotal</span><span>${formatAED(subtotal)}</span></div>
        ${state.promoApplied ? `<div class="summary-row is-discount"><span>DUBAI10 (10% off)</span><span>−${formatAED(discount)}</span></div>` : ''}
        <div class="summary-row"><span>Dubai Courier</span><span>${shipping === 0 ? 'Complimentary' : formatAED(shipping)}</span></div>
        <div class="summary-row is-total"><span>Total</span><span>${formatAED(grandTotal)}</span></div>
      </div>

      <div class="bag-actions">
        <button type="button" class="btn btn-burgundy btn-block btn-arrow" id="open-checkout-btn">
          <span>Proceed to checkout</span>
          <span aria-hidden="true">→</span>
        </button>
        <button type="button" class="btn btn-outline btn-block" id="keep-shopping-btn">Keep shopping</button>
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     Dubai Checkout Modal Flow
  -------------------------------------------------------------------------- */
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
    updateAutoSlideVisuals();
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = true;
    if (!isAnyModalOpen()) {
      document.body.style.overflow = '';
    }
    if (state.view === 'looks' && state.autoSlideEnabled) {
      restartAutoSlide();
    } else {
      updateAutoSlideVisuals();
    }
  }

  function renderCheckoutModal() {
    const container = document.getElementById('checkout-content');
    if (!container) return;

    if (state.orderConfirmation) {
      const c = state.orderConfirmation;
      container.innerHTML = `
        <div class="order-confirmation">
          <span class="micro-label">DUBAI · ORDER CONFIRMED</span>
          <h2 class="display-serif modal-title" id="checkout-title">Thank you, ${c.firstName}</h2>
          <div class="confirm-ref">${c.ref}</div>
          <p class="modal-copy" style="max-width:440px;">
            Your order has been registered for <strong>${c.deliveryLabel}</strong> to <strong>${c.area}, ${c.emirate}</strong>. A digital receipt would be sent to <strong>${c.email}</strong>.
          </p>
          <div class="checkout-summary-box" style="width:100%; max-width:380px; text-align:left;">
            <div class="summary-row"><span>Items</span><span>${c.itemCount}</span></div>
            <div class="summary-row"><span>Payment</span><span>${c.paymentLabel}</span></div>
            <div class="summary-row is-total"><span>Total</span><span>${formatAED(c.total)}</span></div>
          </div>
          <p class="modal-fineprint">Showcase store created by Abdul Razique — no real payment was charged.</p>
          <button type="button" class="btn btn-burgundy btn-block" style="max-width:320px;" id="confirm-done-btn">Continue exploring</button>
        </div>
      `;
      return;
    }

    const subtotal = subtotalAmount();
    const discount = state.promoApplied ? Math.round(subtotal * DATA.brand.promoPercent) : 0;
    const baseShipping = subtotal >= DATA.brand.freeShippingThreshold ? 0 : DATA.brand.standardCourierFee;
    const shipping = state.checkoutDelivery === 'pickup' ? 0 : baseShipping;
    const total = subtotal - discount + shipping;

    const miniItems = state.cart
      .map((item) => {
        const p = DATA.products[item.productId];
        return `<div class="checkout-mini-item"><span>${item.qty}× ${p.name} (${item.size})</span><span>${formatAED(p.price * item.qty)}</span></div>`;
      })
      .join('');

    container.innerHTML = `
      <span class="micro-label">DUBAI · CHECKOUT</span>
      <h2 class="display-serif modal-title" id="checkout-title">Complete your order</h2>
      <div class="checkout-grid">
        <form class="checkout-form" id="checkout-form">
          <div class="form-row-2">
            <div class="field">
              <label for="co-name">Full name</label>
              <input id="co-name" name="name" type="text" required placeholder="Layla Al Mansoori" />
            </div>
            <div class="field">
              <label for="co-phone">UAE mobile</label>
              <input id="co-phone" name="phone" type="tel" required placeholder="+971 50 123 4567" />
            </div>
          </div>

          <div class="field">
            <label for="co-email">Email</label>
            <input id="co-email" name="email" type="email" required placeholder="layla@example.ae" />
          </div>

          <div class="form-row-2">
            <div class="field">
              <label for="co-emirate">Emirate</label>
              <select id="co-emirate" name="emirate">
                ${DATA.emirates.map((em) => `<option value="${em}">${em}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="co-area">District / Area</label>
              <select id="co-area" name="area">
                ${DATA.dubaiAreas.map((ar) => `<option value="${ar}">${ar}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field">
            <label for="co-address">Building / Apartment / Street</label>
            <input id="co-address" name="address" type="text" required placeholder="Boulevard Plaza Tower 1, Apt 1402" />
          </div>

          <div class="field">
            <label>Delivery method</label>
            <div class="radio-group">
              <label class="radio-card ${state.checkoutDelivery === 'express' ? 'is-active' : ''}">
                <span><input type="radio" name="delivery" value="express" ${state.checkoutDelivery === 'express' ? 'checked' : ''} /> Same-day Dubai courier (2–4 hrs)</span>
                <strong>${baseShipping === 0 ? 'Free' : formatAED(baseShipping)}</strong>
              </label>
              <label class="radio-card ${state.checkoutDelivery === 'pickup' ? 'is-active' : ''}">
                <span><input type="radio" name="delivery" value="pickup" ${state.checkoutDelivery === 'pickup' ? 'checked' : ''} /> Collect — DIFC Gate Village</span>
                <strong>Free</strong>
              </label>
            </div>
          </div>

          <div class="field">
            <label>Payment</label>
            <div class="radio-group">
              <label class="radio-card ${state.checkoutPayment === 'card' ? 'is-active' : ''}">
                <span><input type="radio" name="payment" value="card" ${state.checkoutPayment === 'card' ? 'checked' : ''} /> Card / Apple Pay (Demo)</span>
              </label>
              <label class="radio-card ${state.checkoutPayment === 'cod' ? 'is-active' : ''}">
                <span><input type="radio" name="payment" value="cod" ${state.checkoutPayment === 'cod' ? 'checked' : ''} /> Cash on Delivery (UAE)</span>
              </label>
            </div>
          </div>

          <button type="submit" class="btn btn-burgundy btn-block">Place order — ${formatAED(total)}</button>
          <p class="modal-fineprint" style="margin:2px 0 0;">Interactive demo storefront by Abdul Razique. No real payment is charged.</p>
        </form>

        <aside class="checkout-summary-box">
          <span class="micro-label">ORDER SUMMARY</span>
          ${miniItems}
          <div style="border-top:1px solid var(--hairline); padding-top:10px; display:flex; flex-direction:column; gap:6px;">
            <div class="summary-row"><span>Subtotal</span><span>${formatAED(subtotal)}</span></div>
            ${state.promoApplied ? `<div class="summary-row is-discount"><span>DUBAI10</span><span>−${formatAED(discount)}</span></div>` : ''}
            <div class="summary-row"><span>Delivery</span><span>${shipping === 0 ? 'Complimentary' : formatAED(shipping)}</span></div>
            <div class="summary-row is-total"><span>Total</span><span>${formatAED(total)}</span></div>
          </div>
        </aside>
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     Global Event Delegation
  -------------------------------------------------------------------------- */
  function bindEvents() {
    document.addEventListener('click', (e) => {
      const target = e.target;

      // Primary navigation
      const navBtn = target.closest('[data-nav]');
      if (navBtn) {
        const dest = navBtn.getAttribute('data-nav');
        if (dest === 'looks') setView('looks');
        else if (dest === 'rail') setView('rail');
        else if (dest === 'catalog') setView('catalog');
        else if (dest === 'bag') setView('bag');
        return;
      }

      // Carousel arrows
      if (target.closest('#look-prev')) {
        stepLook(-1);
        return;
      }
      if (target.closest('#look-next')) {
        stepLook(1);
        return;
      }

      // Auto-slide pause/resume button
      if (target.closest('#auto-slide-toggle')) {
        state.autoSlideEnabled = !state.autoSlideEnabled;
        if (state.autoSlideEnabled) restartAutoSlide();
        else {
          stopAutoSlide();
          updateAutoSlideVisuals();
        }
        return;
      }

      // Clicking adjacent model or dot
      const lookTarget = target.closest('[data-look-index]');
      if (lookTarget) {
        const idx = Number(lookTarget.getAttribute('data-look-index'));
        if (idx !== state.activeLookIndex) {
          state.activeLookIndex = idx;
          renderLooksView();
          restartAutoSlide();
        }
        return;
      }

      // Look item action buttons
      const actionBtn = target.closest('[data-look-action]');
      if (actionBtn) {
        const action = actionBtn.getAttribute('data-look-action');
        const pid = actionBtn.getAttribute('data-product-id');
        if (action === 'quick-add') {
          addItemToCart(pid, 'One Size');
          renderLooksView();
        } else {
          openProductDetail(pid, 'looks', actionBtn.closest('.look-item-card'));
        }
        return;
      }

      // Open product detail from thumbnail, rail piece, ghost rack, or bag title
      const openProd = target.closest('[data-open-product]');
      if (openProd) {
        const pid = openProd.getAttribute('data-open-product');
        const origin = openProd.getAttribute('data-origin') || (state.view === 'looks' ? 'looks' : 'rail');
        openProductDetail(pid, origin, openProd);
        return;
      }

      // Rail horizontal scroll arrows
      if (target.closest('#rail-scroll-prev')) {
        const scroller = document.querySelector('.rail-scroll-viewport');
        if (scroller) scroller.scrollBy({ left: -380, behavior: 'smooth' });
        return;
      }
      if (target.closest('#rail-scroll-next')) {
        const scroller = document.querySelector('.rail-scroll-viewport');
        if (scroller) scroller.scrollBy({ left: 380, behavior: 'smooth' });
        return;
      }

      // Rail filter buttons
      const filterBtn = target.closest('[data-rail-filter]');
      if (filterBtn) {
        state.railFilter = filterBtn.getAttribute('data-rail-filter');
        renderRailView();
        return;
      }

      // Catalog filter pills
      const catFilterBtn = target.closest('[data-catalog-filter]');
      if (catFilterBtn) {
        state.catalogFilter = catFilterBtn.getAttribute('data-catalog-filter');
        state.catalogOpenSizeId = null;
        renderCatalogView();
        return;
      }

      // Catalog reset button
      if (target.closest('#catalog-reset-btn')) {
        state.catalogFilter = 'all';
        state.catalogQuery = '';
        state.catalogSort = 'featured';
        state.catalogOpenSizeId = null;
        renderCatalogView();
        return;
      }

      // Catalog inline quick size toggle
      const toggleSizeBtn = target.closest('[data-catalog-toggle-size]');
      if (toggleSizeBtn) {
        const pid = toggleSizeBtn.getAttribute('data-catalog-toggle-size');
        state.catalogOpenSizeId = state.catalogOpenSizeId === pid ? null : pid;
        renderCatalogView();
        return;
      }

      // Catalog inline quick size add
      const quickSizeBtn = target.closest('[data-quick-add-size]');
      if (quickSizeBtn) {
        const pid = quickSizeBtn.getAttribute('data-product-id');
        const sz = quickSizeBtn.getAttribute('data-quick-add-size');
        addItemToCart(pid, sz);
        state.catalogOpenSizeId = null;
        renderCatalogView();
        return;
      }

      // Catalog quick add for bags
      const quickBagBtn = target.closest('[data-catalog-quick-bag]');
      if (quickBagBtn) {
        const pid = quickBagBtn.getAttribute('data-catalog-quick-bag');
        addItemToCart(pid, 'One Size');
        renderCatalogView();
        return;
      }

      // Detail back link
      if (target.closest('#detail-back-btn')) {
        if (state.detailOrigin === 'looks') setView('looks');
        else if (state.detailOrigin === 'catalog') setView('catalog');
        else setView('rail');
        return;
      }

      // Jump to look from detail view
      const jumpLook = target.closest('[data-jump-look]');
      if (jumpLook) {
        const lookId = jumpLook.getAttribute('data-jump-look');
        const idx = DATA.looks.findIndex((l) => l.id === lookId);
        if (idx >= 0) state.activeLookIndex = idx;
        setView('looks');
        return;
      }

      // Size buttons in detail view
      const sizeBtn = target.closest('[data-select-size]');
      if (sizeBtn) {
        state.selectedSize = sizeBtn.getAttribute('data-select-size');
        state.detailJustAdded = false;
        renderDetailView();
        return;
      }

      // Add to bag CTA in detail view
      if (target.closest('#detail-add-btn')) {
        const p = DATA.products[state.selectedProductId];
        if (!p) return;
        if (state.detailJustAdded) {
          setView('bag');
          return;
        }
        if (!p.isBag && !state.selectedSize) {
          const err = document.getElementById('size-error');
          if (err) err.textContent = 'Please select a size to add this piece to your bag.';
          return;
        }
        addItemToCart(p.id, state.selectedSize || 'One Size');
        state.detailJustAdded = true;
        renderDetailView();
        return;
      }

      // Cart quantity steppers
      const qtyBtn = target.closest('[data-qty-delta]');
      if (qtyBtn) {
        const idx = Number(qtyBtn.getAttribute('data-cart-index'));
        const delta = Number(qtyBtn.getAttribute('data-qty-delta'));
        const item = state.cart[idx];
        if (item) {
          item.qty += delta;
          if (item.qty <= 0) state.cart.splice(idx, 1);
          saveCart();
          updateBagBadge(false);
          renderBagView();
        }
        return;
      }

      // Cart remove button
      const remBtn = target.closest('[data-remove-index]');
      if (remBtn) {
        const idx = Number(remBtn.getAttribute('data-remove-index'));
        state.cart.splice(idx, 1);
        saveCart();
        updateBagBadge(false);
        renderBagView();
        return;
      }

      // Keep shopping — exact reel dual-panel slide wipe (model exits right, Looks enters left)
      if (target.closest('#keep-shopping-btn')) {
        const curtain = document.getElementById('bag-exit-curtain');
        const curtainImg = document.getElementById('bag-exit-model-img');
        const bagModel = document.querySelector('#bag-model-col img');
        if (curtain && curtainImg && bagModel) {
          curtainImg.src = bagModel.src;
          curtain.classList.remove('is-wiping');
          void curtain.offsetWidth;
          curtain.classList.add('is-wiping');
          setTimeout(() => curtain.classList.remove('is-wiping'), 820);
        }
        setView('looks', { returnFromBag: true });
        return;
      }

      // Modals open/close
      if (target.closest('#open-size-modal')) {
        openModal('size-modal');
        return;
      }
      if (target.closest('#open-creator-modal')) {
        openModal('creator-modal');
        return;
      }
      if (target.closest('#open-checkout-btn')) {
        state.orderConfirmation = null;
        renderCheckoutModal();
        openModal('checkout-modal');
        return;
      }
      if (target.closest('#confirm-done-btn')) {
        closeModal('checkout-modal');
        state.orderConfirmation = null;
        setView('looks', { returnFromBag: true });
        return;
      }

      const closeBtn = target.closest('[data-close-modal]');
      if (closeBtn) {
        closeModal(closeBtn.getAttribute('data-close-modal'));
        return;
      }

      if (target.classList.contains('modal-backdrop')) {
        closeModal(target.id);
      }
    });

    // Promo code submit & checkout submit
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'promo-form') {
        e.preventDefault();
        const input = document.getElementById('promo-input');
        const code = (input?.value || '').trim().toUpperCase();
        if (code === DATA.brand.promoCode) {
          state.promoApplied = true;
          showToast('DUBAI10 applied — 10% off your order');
          renderBagView();
        } else {
          showToast('Try promo code DUBAI10 for 10% off');
        }
      }

      if (e.target.id === 'checkout-form') {
        e.preventDefault();
        const fd = new FormData(e.target);
        const fullName = String(fd.get('name') || 'Guest').trim();
        const firstName = fullName.split(/\s+/)[0] || 'Guest';
        const subtotal = subtotalAmount();
        const discount = state.promoApplied ? Math.round(subtotal * DATA.brand.promoPercent) : 0;
        const baseShipping = subtotal >= DATA.brand.freeShippingThreshold ? 0 : DATA.brand.standardCourierFee;
        const shipping = state.checkoutDelivery === 'pickup' ? 0 : baseShipping;
        const refNum = Math.floor(1000 + Math.random() * 9000);

        state.orderConfirmation = {
          firstName,
          email: String(fd.get('email') || ''),
          emirate: String(fd.get('emirate') || 'Dubai'),
          area: String(fd.get('area') || 'Downtown Dubai'),
          deliveryLabel: state.checkoutDelivery === 'pickup' ? 'Click & Collect (DIFC Gate Village)' : 'Same-day Dubai courier',
          paymentLabel: state.checkoutPayment === 'cod' ? 'Cash on Delivery (UAE)' : 'Card / Apple Pay',
          itemCount: totalItemCount(),
          total: subtotal - discount + shipping,
          ref: `DXB-${refNum}`,
        };

        state.cart = [];
        state.promoApplied = false;
        saveCart();
        updateBagBadge(true);
        renderCheckoutModal();
      }
    });

    // Catalog live search & sort
    document.addEventListener('input', (e) => {
      if (e.target.id === 'catalog-search') {
        state.catalogQuery = e.target.value;
        renderCatalogView();
      }
    });

    // Checkout radio card updates & Catalog sort
    document.addEventListener('change', (e) => {
      if (e.target.id === 'catalog-sort') {
        state.catalogSort = e.target.value;
        renderCatalogView();
        return;
      }
      if (e.target.name === 'delivery') {
        state.checkoutDelivery = e.target.value;
        renderCheckoutModal();
      }
      if (e.target.name === 'payment') {
        state.checkoutPayment = e.target.value;
        document.querySelectorAll('input[name="payment"]').forEach((inp) => {
          inp.closest('.radio-card')?.classList.toggle('is-active', inp.checked);
        });
      }
    });

    // Keyboard navigation
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop:not([hidden])').forEach((m) => closeModal(m.id));
      }
      if (state.view === 'looks' && document.activeElement?.tagName !== 'INPUT') {
        if (e.key === 'ArrowLeft') stepLook(-1);
        if (e.key === 'ArrowRight') stepLook(1);
      }
    });

    // Touch swipe on carousel
    let touchStartX = null;
    const stage = document.getElementById('carousel-stage');
    if (stage) {
      stage.addEventListener('touchstart', (e) => {
        touchStartX = e.touches[0].clientX;
      }, { passive: true });
      stage.addEventListener('touchend', (e) => {
        if (touchStartX === null) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        if (Math.abs(dx) > 45) stepLook(dx < 0 ? 1 : -1);
        touchStartX = null;
      }, { passive: true });
    }

    // Single clean hover-pause delegation for product cards and carousel controls
    const pauseSelector = '.look-items-grid, .carousel-controls';
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (e.target.closest(pauseSelector) && !state.autoSlidePaused) {
        state.autoSlidePaused = true;
        updateAutoSlideVisuals();
      }
    });
    document.addEventListener('pointerout', (e) => {
      if (e.pointerType !== 'mouse') return;
      const fromPause = e.target.closest(pauseSelector);
      const toPause = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest(pauseSelector) : null;
      if (fromPause && !toPause && state.autoSlidePaused) {
        state.autoSlidePaused = false;
        restartAutoSlide();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopAutoSlide();
        updateAutoSlideVisuals();
      } else if (state.view === 'looks' && state.autoSlideEnabled) {
        restartAutoSlide();
      }
    });

    window.addEventListener('resize', positionNavUnderline);
  }

  /* --------------------------------------------------------------------------
     Init
  -------------------------------------------------------------------------- */
  function preloadAssets() {
    const urls = new Set();
    DATA.looks.forEach((l) => urls.add(l.modelImage));
    Object.values(DATA.products).forEach((p) => urls.add(p.image));
    urls.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }

  function init() {
    preloadAssets();
    updateBagBadge(false);
    bindEvents();
    renderLooksView();
    restartAutoSlide();
    requestAnimationFrame(positionNavUnderline);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(positionNavUnderline);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
