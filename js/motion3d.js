/* ============================================================================
   DUBAI — 3D Motion & Spring Parallax Engine
   Smooth 60fps pointer tracking, ambient showroom drift, 3D card tilt,
   hanger pendulum physics, and drag-to-inspect garment rotation.
   Created & Directed by Abdul Razique
   ============================================================================ */

(function () {
  'use strict';

  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const root = document.documentElement;
  let enabled = !prefersReduced;

  // Global spring-smoothed pointer normalized to [-1, 1]
  let targetX = 0;
  let targetY = 0;
  let currX = 0;
  let currY = 0;
  let lastMoveTime = 0;
  let rafId = null;

  // Active drag state for Product Detail 3D garment inspection
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragRotY = 0;
  let dragRotX = 0;
  let targetDragY = 0;
  let targetDragX = 0;

  // Active hovered tilt target
  let activeTiltEl = null;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function applyGlobalVars(x, y) {
    root.style.setProperty('--px', x.toFixed(4));
    root.style.setProperty('--py', y.toFixed(4));
    root.style.setProperty('--spot-x', `${(50 + x * 28).toFixed(2)}%`);
    root.style.setProperty('--spot-y', `${(38 + y * 22).toFixed(2)}%`);
  }

  function tick(now) {
    if (!enabled) {
      rafId = null;
      return;
    }

    // Gentle ambient showroom breathing when pointer has been idle > 1.4s
    const idleMs = now - lastMoveTime;
    let aimX = targetX;
    let aimY = targetY;
    if (idleMs > 1400 && !isDragging) {
      const t = now * 0.00055;
      aimX = targetX * 0.45 + Math.sin(t) * 0.34;
      aimY = targetY * 0.45 + Math.cos(t * 0.85) * 0.2;
    }

    currX += (aimX - currX) * 0.075;
    currY += (aimY - currY) * 0.075;
    applyGlobalVars(currX, currY);

    // Smooth spring for Product Detail 3D garment inspection
    const heroItem = document.querySelector('#view-detail .ghost-item.is-selected, #view-detail .detail-bag-showcase');
    if (heroItem) {
      if (!isDragging && idleMs > 1600) {
        // Gentle idle showroom sway
        const t = now * 0.0009;
        targetDragY = Math.sin(t) * 8;
        targetDragX = Math.cos(t * 0.7) * 3;
      } else if (!isDragging && idleMs > 600) {
        // Soft spring return toward subtle mouse parallax
        targetDragY = currX * 14;
        targetDragX = -currY * 7;
      }
      dragRotY += (targetDragY - dragRotY) * 0.09;
      dragRotX += (targetDragX - dragRotX) * 0.09;
      heroItem.style.setProperty('--inspect-ry', `${dragRotY.toFixed(2)}deg`);
      heroItem.style.setProperty('--inspect-rx', `${dragRotX.toFixed(2)}deg`);
    }

    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (!enabled || rafId) return;
    rafId = requestAnimationFrame(tick);
  }

  function resetAllTransforms() {
    currX = 0;
    currY = 0;
    targetX = 0;
    targetY = 0;
    dragRotX = 0;
    dragRotY = 0;
    targetDragX = 0;
    targetDragY = 0;
    applyGlobalVars(0, 0);
    document.querySelectorAll('.is-tilting').forEach((el) => {
      el.classList.remove('is-tilting');
      el.style.removeProperty('--tilt-rx');
      el.style.removeProperty('--tilt-ry');
      el.style.removeProperty('--tilt-gx');
      el.style.removeProperty('--tilt-gy');
      el.style.removeProperty('--piece-ry');
      el.style.removeProperty('--piece-rz');
    });
    const heroItem = document.querySelector('#view-detail .ghost-item.is-selected, #view-detail .detail-bag-showcase');
    if (heroItem) {
      heroItem.style.setProperty('--inspect-ry', '0deg');
      heroItem.style.setProperty('--inspect-rx', '0deg');
    }
  }

  function updateToggleUI() {
    const btn = document.getElementById('toggle-3d-btn');
    if (!btn) return;
    btn.classList.toggle('is-off', !enabled);
    btn.setAttribute('aria-pressed', String(enabled));
    btn.innerHTML = enabled ? '3D Motion: <strong>ON</strong>' : '3D Motion: <strong>OFF</strong>';
    root.classList.toggle('motion-3d-enabled', enabled);
    root.classList.toggle('motion-3d-off', !enabled);
  }

  /* --------------------------------------------------------------------------
     Pointer Events — Global Parallax + Card 3D Tilt + Hanger Pendulum Swing
  -------------------------------------------------------------------------- */
  function bindPointerMotion() {
    window.addEventListener(
      'pointermove',
      (e) => {
        if (!enabled) return;
        lastMoveTime = performance.now();
        const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
        const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
        targetX = clamp(nx, -1, 1);
        targetY = clamp(ny, -1, 1);

        // Product Detail drag inspection
        if (isDragging) {
          const dx = e.clientX - dragStartX;
          const dy = e.clientY - dragStartY;
          targetDragY = clamp(dx * 0.28, -32, 32);
          targetDragX = clamp(-dy * 0.16, -16, 16);
          return;
        }

        // Individual 3D tilt for product cards & rail hangers
        const card = e.target.closest('.look-item-card, .catalog-card, .rail-piece, .bag-row');
        if (activeTiltEl && activeTiltEl !== card) {
          activeTiltEl.classList.remove('is-tilting');
          activeTiltEl.style.removeProperty('--tilt-rx');
          activeTiltEl.style.removeProperty('--tilt-ry');
          activeTiltEl.style.removeProperty('--piece-ry');
          activeTiltEl.style.removeProperty('--piece-rz');
          activeTiltEl = null;
        }

        if (card) {
          activeTiltEl = card;
          const rect = card.getBoundingClientRect();
          const px = clamp((e.clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
          const py = clamp((e.clientY - rect.top) / Math.max(rect.height, 1), 0, 1);
          const cx = px * 2 - 1;
          const cy = py * 2 - 1;

          card.classList.add('is-tilting');
          if (card.classList.contains('rail-piece')) {
            // Hanger swings physically on Z and rotates gently on Y
            card.style.setProperty('--piece-ry', `${(cx * 18).toFixed(2)}deg`);
            card.style.setProperty('--piece-rz', `${(cx * 4.5).toFixed(2)}deg`);
          } else if (card.classList.contains('look-item-card') || card.classList.contains('catalog-card')) {
            const strength = card.classList.contains('catalog-card') ? 6.5 : 13;
            const strengthX = card.classList.contains('catalog-card') ? 5 : 10;
            card.style.setProperty('--tilt-ry', `${(cx * strength).toFixed(2)}deg`);
            card.style.setProperty('--tilt-rx', `${(-cy * strengthX).toFixed(2)}deg`);
            card.style.setProperty('--tilt-gx', `${(px * 100).toFixed(1)}%`);
            card.style.setProperty('--tilt-gy', `${(py * 100).toFixed(1)}%`);
          } else if (card.classList.contains('bag-row')) {
            card.style.setProperty('--tilt-ry', `${(cx * 5).toFixed(2)}deg`);
            card.style.setProperty('--tilt-rx', `${(-cy * 4).toFixed(2)}deg`);
          }
        }
      },
      { passive: true }
    );

    window.addEventListener('pointerleave', () => {
      targetX = 0;
      targetY = 0;
      if (activeTiltEl) {
        activeTiltEl.classList.remove('is-tilting');
        activeTiltEl = null;
      }
    });

    // Drag-to-inspect in Product Detail view
    document.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      const visualCol = e.target.closest('#detail-visual-col');
      if (!visualCol || e.target.closest('button')) return;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastMoveTime = performance.now();
      visualCol.classList.add('is-dragging-3d');
      const hint = visualCol.querySelector('.inspect-3d-hint');
      if (hint) hint.classList.add('is-hidden');
    });

    window.addEventListener('pointerup', () => {
      if (!isDragging) return;
      isDragging = false;
      document.querySelectorAll('.is-dragging-3d').forEach((el) => el.classList.remove('is-dragging-3d'));
      lastMoveTime = performance.now();
    });

    // Footer 3D toggle
    document.addEventListener('click', (e) => {
      if (e.target.closest('#toggle-3d-btn')) {
        enabled = !enabled;
        updateToggleUI();
        if (enabled) {
          lastMoveTime = performance.now();
          startLoop();
        } else {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
          resetAllTransforms();
        }
      }
    });
  }

  function init() {
    updateToggleUI();
    bindPointerMotion();
    if (enabled) {
      lastMoveTime = 0; // Start immediately with gentle ambient 3D drift
      startLoop();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
