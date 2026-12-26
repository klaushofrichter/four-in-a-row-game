// Four in a Row board UI (1920x1080): heirloom physical tabletop object with 4-layer depth,
// touch-and-slide column aiming, gravity + bounce physics, material-matched Web Audio, live looks,
// and smooth turn-to-player orientation.
import { esc, html, localFrame, ping, playerColor, playSound, remainingMs, ROT, seatPlates, useStyles } from "/shared/board-kit.js";
import { COLS, DISC_OPTIONS, discSvg, FIELD_OPTIONS, frontPlateSvg, resolveLooks, ROWS, TABLE_OPTIONS } from "/games/four-in-a-row/assets/looks.js";

const PITCH = 96;
const HOLE_R = 39;
const PAD_X = 28;
const PAD_TOP = 24;
const PAD_BOT = 36;
const GRID_W = COLS * PITCH; // 672
const GRID_H = ROWS * PITCH; // 576
const CAB_W = GRID_W + PAD_X * 2; // 728
const CAB_H = GRID_H + PAD_TOP + PAD_BOT; // 636
const DISC_SIZE = 82;
const TRAY_H = 92;

const TROPHY_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 15.9V18h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 13H8a4 4 0 0 1-4-4V6h3V4zm-1 4v1a2 2 0 0 0 2 2V8H6zm12 0h-2v3a2 2 0 0 0 2-2V8z"/></svg>`;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

function dropRowOf(board, col) {
  if (col < 0 || col >= COLS) return -1;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + col] === null) return r;
  }
  return -1;
}

/** Gravity + two damped physical bounces for dropping into `row` (0 = top .. 5 = bottom). */
function computeDropPhysics(row) {
  const startY = -PITCH * 0.92;
  const endY = row * PITCH;
  const dist = endY - startY;
  // ~195 ms for top row, ~415 ms for bottom row
  const tFall = Math.round(135 + Math.sqrt(dist) * 11.2);
  const b1H = Math.min(34, Math.max(12, dist * 0.11));
  const b2H = Math.min(11, Math.max(4, b1H * 0.3));
  const tB1 = Math.round(82 + Math.sqrt(b1H) * 14);
  const tB2 = Math.round(52 + Math.sqrt(b2H) * 9);
  const total = tFall + tB1 + tB2;

  const oFall = tFall / total;
  const oPeak1 = (tFall + tB1 * 0.5) / total;
  const oHit2 = (tFall + tB1) / total;
  const oPeak2 = (tFall + tB1 + tB2 * 0.5) / total;

  const keyframes = [
    { transform: `translateY(${startY}px)`, offset: 0, easing: "cubic-bezier(0.55, 0.04, 0.85, 0.32)" },
    { transform: `translateY(${endY}px)`, offset: oFall, easing: "cubic-bezier(0.22, 0.65, 0.38, 1)" },
    { transform: `translateY(${endY - b1H}px)`, offset: oPeak1, easing: "cubic-bezier(0.55, 0.06, 0.82, 0.38)" },
    { transform: `translateY(${endY}px)`, offset: oHit2, easing: "cubic-bezier(0.22, 0.65, 0.38, 1)" },
    { transform: `translateY(${endY - b2H}px)`, offset: oPeak2, easing: "cubic-bezier(0.55, 0.06, 0.82, 0.38)" },
    { transform: `translateY(${endY}px)`, offset: 1 },
  ];

  return { startY, endY, tFall, tHit2: tFall + tB1, total, keyframes };
}

// ---------- Material-aware Web Audio synthesis ----------

let noiseBuf = null;
function getNoise(ctx) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function knock(ctx, out, t, { freq = 1100, q = 2.6, gain = 0.45, decay = 0.055 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.15);
  src.stop(t + decay + 0.02);
}

function dropSound(phys, look) {
  const { field, discs } = look;
  return (ctx, t0, out) => {
    const t1 = t0 + phys.tFall / 1000;
    const t2 = t0 + phys.tHit2 / 1000;
    const t3 = t0 + phys.total / 1000;

    // Gentle slot entry click
    knock(ctx, out, t0, { freq: 1400, q: 2.2, gain: 0.16, decay: 0.028 });

    if (discs === "coins" || field === "metal") {
      ping(ctx, out, t1, { freq: 1850, partials: [1, 1.54, 2.38], decay: 0.18, gain: 0.28 });
      knock(ctx, out, t1, { freq: 2400, q: 4, gain: 0.26, decay: 0.04 });
      ping(ctx, out, t2, { freq: 1920, partials: [1, 1.54], decay: 0.1, gain: 0.14 });
      ping(ctx, out, t3, { freq: 2050, partials: [1], decay: 0.06, gain: 0.06 });
    } else if (discs === "glass" || field === "glass" || field === "porcelain") {
      ping(ctx, out, t1, { freq: 2350, partials: [1, 2.12], decay: 0.16, gain: 0.24 });
      knock(ctx, out, t1, { freq: 1900, q: 3.5, gain: 0.22, decay: 0.038 });
      ping(ctx, out, t2, { freq: 2420, partials: [1, 2.12], decay: 0.09, gain: 0.11 });
      ping(ctx, out, t3, { freq: 2480, partials: [1], decay: 0.05, gain: 0.05 });
    } else if (discs === "stone") {
      knock(ctx, out, t1, { freq: 680, q: 2.0, gain: 0.56, decay: 0.07 });
      ping(ctx, out, t1, { freq: 340, partials: [1, 1.85], decay: 0.09, gain: 0.2 });
      knock(ctx, out, t2, { freq: 760, q: 2.2, gain: 0.28, decay: 0.045 });
      knock(ctx, out, t3, { freq: 820, q: 2.5, gain: 0.12, decay: 0.03 });
    } else {
      // Walnut + Lacquer warm wooden clack
      knock(ctx, out, t1, { freq: 980, q: 2.8, gain: 0.52, decay: 0.062 });
      ping(ctx, out, t1, { freq: 520, partials: [1, 2.04], decay: 0.11, gain: 0.18 });
      knock(ctx, out, t2, { freq: 1080, q: 3.0, gain: 0.26, decay: 0.042 });
      knock(ctx, out, t3, { freq: 1180, q: 3.2, gain: 0.12, decay: 0.028 });
    }
  };
}

function fullColSound(ctx, t0, out) {
  knock(ctx, out, t0, { freq: 320, q: 1.8, gain: 0.36, decay: 0.07 });
  knock(ctx, out, t0 + 0.08, { freq: 260, q: 1.8, gain: 0.3, decay: 0.08 });
}

function winSound(ctx, t0, out) {
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, k) => {
    ping(ctx, out, t0 + k * 0.085, { freq, partials: [1, 2.0], decay: 0.45, gain: 0.23 });
  });
}

function drawSound(ctx, t0, out) {
  ping(ctx, out, t0, { freq: 440, partials: [1, 1.5], decay: 0.24, gain: 0.18 });
  ping(ctx, out, t0 + 0.14, { freq: 392, partials: [1, 1.5], decay: 0.28, gain: 0.16 });
}

/** Decide which edge the playing field should face right now. */
function targetFacingEdge(v, i, autoTurn) {
  if (!autoTurn) return i.frontEdge ?? "south";
  const ctrl = i.controlSeats ?? [];
  // Single controlled seat (1 human vs AI, 1 human vs remote, or a remote player's own board): always face them
  if (ctrl.length === 1) {
    return i.seatEdges?.[ctrl[0]] ?? i.frontEdge ?? "south";
  }
  // Two local humans sitting opposite (South and North): face whoever is to move (or winner at end)
  if (ctrl.length >= 2) {
    const focusSeat = v.over ? (v.winner ?? v.lastMove?.seat ?? v.turn) : v.phase === "between" ? (v.gameWinner ?? v.lastMove?.seat ?? v.turn) : v.turn;
    return i.seatEdges?.[focusSeat] ?? i.frontEdge ?? "south";
  }
  // Watcher or AI-only simulation on table
  return i.frontEdge ?? "south";
}

export function mount(root, ctx = {}) {
  useStyles("/games/four-in-a-row/board.css");

  const box = html(`<div class="fiar-root" data-table="emerald" data-field="walnut" data-discs="lacquer">
    <div class="fiar-table-surface" aria-hidden="true"></div>
    <div class="fiar-wrap">
      <div class="fiar-side left">
        <div class="fiar-status-emblem" aria-hidden="true"></div>
        <div class="fiar-turn display"></div>
        <div class="fiar-sub"></div>
        <div class="fiar-clock"></div>
      </div>

      <div class="fiar-assembly" style="width:${CAB_W}px;height:${TRAY_H + CAB_H}px">
        <div class="fiar-tray" style="height:${TRAY_H}px">
          <div class="fiar-preview" hidden></div>
          <div class="fiar-full-badge" hidden>Column full</div>
        </div>
        <div class="fiar-cabinet" style="width:${CAB_W}px;height:${CAB_H}px">
          <div class="fiar-back"></div>
          <div class="fiar-discs" style="left:${PAD_X}px;top:${PAD_TOP}px;width:${GRID_W}px;height:${GRID_H}px"></div>
          <div class="fiar-front"></div>
          <div class="fiar-overlay" style="left:${PAD_X}px;top:${PAD_TOP}px;width:${GRID_W}px;height:${GRID_H}px">
            <div class="fiar-ghost" hidden></div>
            <div class="fiar-wins"></div>
          </div>
          <div class="fiar-grid-ref" style="left:${PAD_X}px;top:${PAD_TOP}px;width:${GRID_W}px;height:${GRID_H}px"></div>
        </div>
        <div class="fiar-hit" role="application" aria-label="Four in a Row playing field"></div>
      </div>

      <div class="fiar-side right">
        <div class="fiar-match-pill">
          <div class="eyebrow fiar-game-label"></div>
          <div class="fiar-scores"></div>
          <div class="fiar-draws" hidden></div>
          <div class="fiar-last-move"></div>
        </div>
        <button type="button" class="primary fiar-next-btn" hidden>Next game</button>
      </div>
    </div>
  </div>`);

  root.appendChild(box);

  const wrap = box.querySelector(".fiar-wrap");
  const frontEl = box.querySelector(".fiar-front");
  const discsLayer = box.querySelector(".fiar-discs");
  const winsLayer = box.querySelector(".fiar-wins");
  const ghostEl = box.querySelector(".fiar-ghost");
  const previewEl = box.querySelector(".fiar-preview");
  const fullBadgeEl = box.querySelector(".fiar-full-badge");
  const gridRef = box.querySelector(".fiar-grid-ref");
  const hitEl = box.querySelector(".fiar-hit");
  const nextBtn = box.querySelector(".fiar-next-btn");

  let view = null;
  let info = null;
  let currentLook = resolveLooks({});
  let frontKey = "";

  // DOM disc map keyed by cell index 0..41 -> { el, seat, styleKey }
  const discEls = new Map();
  let lastAnimatedMoveId = 0;

  // Orientation & pacing timers
  let displayedEdge = "south";
  let initializedEdge = false;
  let turnTimer = null;
  let scheduledTurnEdge = null;
  let idleTimer = null;
  let idleResolvers = [];
  let dropAnimating = false;
  let fullShakeTimer = null;

  // Touch & slide pointer state
  let activePointerId = null;
  let aimCol = null;
  let pendingDrop = false;

  function clearIdleWait() {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    dropAnimating = false;
    box.dataset.busy = "0";
    const list = idleResolvers;
    idleResolvers = [];
    for (const r of list) r();
  }

  function holdIdle(ms) {
    if (prefersReducedMotion() || ms <= 0) {
      clearIdleWait();
      return;
    }
    dropAnimating = true;
    box.dataset.busy = "1";
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(clearIdleWait, ms);
  }

  function applyEdge(edge, animate = true) {
    displayedEdge = edge;
    const deg = ROT[edge] ?? 0;
    wrap.classList.toggle("no-turn-anim", !animate || prefersReducedMotion());
    wrap.style.transform = `rotate(${deg}deg)`;
    box.dataset.facing = edge;
  }

  function emblemOf(v, seat) {
    return v?.players?.find((p) => p.seat === seat)?.emblem ?? (seat === 0 ? "star" : "ring");
  }

  function canInteract() {
    if (!view || !info || !ctx.act) return false;
    if (view.phase !== "playing" || view.over) return false;
    if (pendingDrop || dropAnimating) return false;
    return (info.controlSeats ?? []).includes(view.turn);
  }

  function clearAim() {
    aimCol = null;
    previewEl.hidden = true;
    ghostEl.hidden = true;
  }

  function showFullColumnFeedback(col) {
    const cx = PAD_X + (col + 0.5) * PITCH;
    fullBadgeEl.style.left = `${cx}px`;
    fullBadgeEl.hidden = false;
    fullBadgeEl.classList.remove("shake");
    void fullBadgeEl.offsetWidth;
    fullBadgeEl.classList.add("shake");
    playSound(info, "fiar-full", fullColSound);
    if (fullShakeTimer !== null) clearTimeout(fullShakeTimer);
    fullShakeTimer = setTimeout(() => {
      fullBadgeEl.hidden = true;
    }, 850);
  }

  function showAimAt(col) {
    if (!view || !info) return;
    const row = dropRowOf(view.board, col);
    if (row < 0) {
      clearAim();
      showFullColumnFeedback(col);
      return;
    }
    aimCol = col;
    fullBadgeEl.hidden = true;

    const colColor = playerColor(info, view.turn);
    const emb = emblemOf(view, view.turn);
    const leftPx = PAD_X + col * PITCH + (PITCH - DISC_SIZE) / 2;
    previewEl.style.left = `${leftPx}px`;
    previewEl.style.width = `${DISC_SIZE}px`;
    previewEl.style.height = `${DISC_SIZE}px`;
    previewEl.innerHTML = discSvg(colColor, emb, currentLook.discs, `prev-${view.turn}-${col}`);
    previewEl.hidden = false;

    const gx = col * PITCH + (PITCH - HOLE_R * 2) / 2;
    const gy = row * PITCH + (PITCH - HOLE_R * 2) / 2;
    ghostEl.style.left = `${gx}px`;
    ghostEl.style.top = `${gy}px`;
    ghostEl.style.width = `${HOLE_R * 2}px`;
    ghostEl.style.height = `${HOLE_R * 2}px`;
    ghostEl.style.setProperty("--ghost-color", colColor);
    ghostEl.hidden = false;
  }

  /** Map a screen pointer event into local grid coordinates (handles 0deg, 180deg, CSS scale, and remote boards). */
  function pointerToColumn(e) {
    const rect = gridRef.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const inv = localFrame(gridRef);
    const pt = inv(e.clientX - cx, e.clientY - cy);
    const lx = pt.x + GRID_W / 2;
    const ly = pt.y + GRID_H / 2;

    const inX = lx >= -PAD_X && lx <= GRID_W + PAD_X;
    const inY = ly >= -(TRAY_H + PAD_TOP + 16) && ly <= GRID_H + PAD_BOT + 12;
    if (!inX || !inY) return { inBounds: false, col: -1 };
    const col = Math.max(0, Math.min(COLS - 1, Math.floor((lx / GRID_W) * COLS)));
    return { inBounds: true, col };
  }

  hitEl.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || activePointerId !== null) return;
    if (!canInteract()) return;
    const hit = pointerToColumn(e);
    if (!hit.inBounds) return;
    activePointerId = e.pointerId;
    try {
      hitEl.setPointerCapture?.(e.pointerId);
    } catch {}
    showAimAt(hit.col);
  });

  hitEl.addEventListener("pointermove", (e) => {
    if (activePointerId !== e.pointerId) return;
    if (!canInteract()) {
      activePointerId = null;
      clearAim();
      return;
    }
    const hit = pointerToColumn(e);
    if (!hit.inBounds) {
      clearAim();
      return;
    }
    if (hit.col !== aimCol) {
      showAimAt(hit.col);
    }
  });

  function finishPointer(e, commit) {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    try {
      hitEl.releasePointerCapture?.(e.pointerId);
    } catch {}

    const colToDrop = aimCol;
    clearAim();
    if (!commit || colToDrop === null || !canInteract()) return;
    if (dropRowOf(view.board, colToDrop) < 0) {
      showFullColumnFeedback(colToDrop);
      return;
    }
    pendingDrop = true;
    ctx.act(view.turn, "drop", { col: colToDrop }).then((r) => {
      if (!r?.ok) {
        pendingDrop = false;
      }
    });
  }

  hitEl.addEventListener("pointerup", (e) => finishPointer(e, true));
  hitEl.addEventListener("pointercancel", (e) => finishPointer(e, false));

  nextBtn.addEventListener("click", () => {
    if (!view || !info || view.phase !== "between" || !info.boardControl || !ctx.skipTimer) return;
    nextBtn.disabled = true;
    ctx.skipTimer("nextGame").then(() => {
      nextBtn.disabled = false;
    });
  });

  const tick = setInterval(() => {
    const clockEl = box.querySelector(".fiar-clock");
    if (!view || !info || view.over) {
      clockEl.textContent = "";
      return;
    }
    if (view.phase === "playing") {
      const ms = remainingMs(info, "turn");
      clockEl.textContent = ms === null ? "" : `${Math.ceil(ms / 1000)} s`;
    } else if (view.phase === "between") {
      const ms = remainingMs(info, "nextGame");
      clockEl.textContent = ms === null ? "" : `Next game in ${Math.ceil(ms / 1000)} s`;
    } else {
      clockEl.textContent = "";
    }
  }, 200);

  function syncFrontPlate(look) {
    if (frontKey === look.field) return;
    frontKey = look.field;
    frontEl.innerHTML = frontPlateSvg(
      look.field,
      { w: CAB_W, h: CAB_H, padX: PAD_X, padTop: PAD_TOP, pitch: PITCH, holeR: HOLE_R },
      `fp-${look.field}`,
    );
  }

  function syncDiscs(v, i, look, droppedEvent) {
    let dropPhys = null;
    const dropIdx = droppedEvent ? droppedEvent.row * COLS + droppedEvent.col : -1;

    for (let idx = 0; idx < COLS * ROWS; idx++) {
      const seat = v.board[idx];
      const existing = discEls.get(idx);

      if (seat === null || seat === undefined) {
        if (existing) {
          existing.el.remove();
          discEls.delete(idx);
        }
        continue;
      }

      const col = idx % COLS;
      const row = Math.floor(idx / COLS);
      const color = playerColor(i, seat);
      const emb = emblemOf(v, seat);
      const styleKey = `${seat}|${color}|${emb}|${look.discs}`;
      const leftPx = col * PITCH + (PITCH - DISC_SIZE) / 2;
      const topOffset = (PITCH - DISC_SIZE) / 2;

      let el;
      let isNew = false;
      if (existing && existing.styleKey === styleKey) {
        el = existing.el;
      } else {
        if (existing) existing.el.remove();
        el = html(`<div class="fiar-disc" data-idx="${idx}" data-seat="${seat}" data-col="${col}" data-row="${row}" style="left:${leftPx}px;top:${topOffset}px;width:${DISC_SIZE}px;height:${DISC_SIZE}px;transform:translateY(${row * PITCH}px)">${discSvg(color, emb, look.discs, `d-${idx}-${look.discs}`)}</div>`);
        discsLayer.appendChild(el);
        discEls.set(idx, { el, seat, styleKey });
        isNew = true;
      }

      // Animate newly dropped disc falling behind the perforated faceplate with realistic bounce
      const shouldAnimate =
        droppedEvent &&
        idx === dropIdx &&
        droppedEvent.moveId !== lastAnimatedMoveId &&
        !prefersReducedMotion();

      if (shouldAnimate || (isNew && droppedEvent && idx === dropIdx && !prefersReducedMotion())) {
        lastAnimatedMoveId = droppedEvent.moveId;
        dropPhys = computeDropPhysics(row);
        el.animate(dropPhys.keyframes, { duration: dropPhys.total, fill: "forwards" });
      }
    }

    return dropPhys;
  }

  function syncWinRings(v) {
    const winCells = v.winCells ?? [];
    if (winCells.length === 0) {
      winsLayer.innerHTML = "";
      return;
    }
    winsLayer.innerHTML = winCells
      .map((idx) => {
        const col = idx % COLS;
        const row = Math.floor(idx / COLS);
        const cx = col * PITCH + PITCH / 2;
        const cy = row * PITCH + PITCH / 2;
        const r = HOLE_R + 3;
        return `<div class="fiar-win-ring" style="left:${cx - r}px;top:${cy - r}px;width:${r * 2}px;height:${r * 2}px"></div>`;
      })
      .join("");
  }

  return {
    update(v, events, i) {
      view = v;
      info = i;
      pendingDrop = false;
      if (!canInteract()) {
        activePointerId = null;
        clearAim();
      }

      const look = resolveLooks(i.prefs);
      currentLook = look;
      box.dataset.table = look.table;
      box.dataset.field = look.field;
      box.dataset.discs = look.discs;
      syncFrontPlate(look);

      const dropped = events.find((e) => e.name === "dropped")?.data ?? null;
      const ended = events.find((e) => e.name === "gameEnded")?.data ?? null;

      // Sync discs & trigger gravity drop animation if a disc just dropped
      const dropPhys = syncDiscs(v, i, look, dropped);
      syncWinRings(v);

      // Sounds
      if (dropped) {
        const phys = dropPhys ?? computeDropPhysics(dropped.row);
        playSound(i, "fiar-drop", dropSound(phys, look));
      }
      if (ended) {
        const delay = dropPhys ? dropPhys.tFall + 120 : 80;
        setTimeout(() => {
          if (ended.winner !== null) playSound(i, "fiar-win", winSound);
          else playSound(i, "fiar-draw", drawSound);
        }, delay);
      }

      // Orientation: keep facing steady while a disc falls, then smoothly turn to next player.
      // Empty-event updates (e.g. lobby/prefs sync) must NOT cancel a pending post-drop turn to the same edge.
      const desiredEdge = targetFacingEdge(v, i, look.autoTurn);

      if (!initializedEdge) {
        initializedEdge = true;
        applyEdge(desiredEdge, false);
      } else if (dropPhys && desiredEdge !== displayedEdge) {
        if (turnTimer !== null) clearTimeout(turnTimer);
        scheduledTurnEdge = desiredEdge;
        const waitBeforeTurn = dropPhys.total + 120;
        const turnDuration = prefersReducedMotion() ? 0 : 700;
        holdIdle(waitBeforeTurn + turnDuration);
        turnTimer = setTimeout(() => {
          turnTimer = null;
          scheduledTurnEdge = null;
          applyEdge(desiredEdge, true);
        }, waitBeforeTurn);
      } else if (turnTimer !== null && scheduledTurnEdge === desiredEdge) {
        // Keep the scheduled post-drop turn running undisturbed
      } else {
        if (turnTimer !== null) {
          clearTimeout(turnTimer);
          turnTimer = null;
          scheduledTurnEdge = null;
        }
        if (desiredEdge !== displayedEdge) {
          applyEdge(desiredEdge, true);
          if (!dropPhys) holdIdle(prefersReducedMotion() ? 0 : 680);
        }
        if (dropPhys) {
          holdIdle(dropPhys.total + (ended ? 240 : 90));
        }
      }

      // Left minimal status panel (faces the same edge as the playing field)
      // On light tabletops (linen), use high-contrast espresso ink for the name so yellow/light player colors stay crisp.
      const emblemEl = box.querySelector(".fiar-status-emblem");
      const turnEl = box.querySelector(".fiar-turn");
      const subEl = box.querySelector(".fiar-sub");
      const nameColor = (col) => (look.table === "linen" ? "var(--table-ink)" : col);

      if (v.over) {
        if (v.winner !== null) {
          const wCol = playerColor(i, v.winner);
          emblemEl.innerHTML = discSvg(wCol, emblemOf(v, v.winner), look.discs, `st-win-${look.discs}`);
          turnEl.innerHTML = `<span style="color:${nameColor(wCol)}">${esc(v.winnerName)}</span> wins!`;
          subEl.textContent = v.games > 1 ? `Match complete` : `Four in a row`;
        } else {
          emblemEl.innerHTML = `<span class="fiar-draw-mark">4</span>`;
          turnEl.textContent = "Draw";
          subEl.textContent = "Evenly matched";
        }
      } else if (v.phase === "between") {
        if (v.gameWinner !== null) {
          const gwCol = playerColor(i, v.gameWinner);
          emblemEl.innerHTML = discSvg(gwCol, emblemOf(v, v.gameWinner), look.discs, `st-gw-${look.discs}`);
          turnEl.innerHTML = `<span style="color:${nameColor(gwCol)}">${esc(v.gameWinnerName)}</span> wins game ${v.gameNum}`;
          subEl.textContent = "Four in a row";
        } else {
          emblemEl.innerHTML = `<span class="fiar-draw-mark">=</span>`;
          turnEl.textContent = `Game ${v.gameNum} tied`;
          subEl.textContent = "Full grid";
        }
      } else {
        const tCol = playerColor(i, v.turn);
        emblemEl.innerHTML = discSvg(tCol, emblemOf(v, v.turn), look.discs, `st-turn-${v.turn}-${look.discs}`);
        turnEl.innerHTML = `<span style="color:${nameColor(tCol)}">${esc(v.turnName)}</span>`;
        const activePlayer = i.players?.find((p) => p.seat === v.turn);
        subEl.textContent = activePlayer?.kind === "ai" ? "Thinking…" : "Your turn";
      }

      // Right minimal score & move panel
      box.querySelector(".fiar-game-label").textContent = v.games > 1 ? `Game ${v.gameNum} of ${v.games}` : "Match";
      box.querySelector(".fiar-scores").innerHTML = v.players
        .map((p) => {
          const col = playerColor(i, p.seat);
          const isTurn = !v.over && v.phase === "playing" && v.turn === p.seat;
          return `<div class="fiar-score-row ${isTurn ? "active" : ""}" style="--pcolor:${col}">
            <span class="fiar-s-disc">${discSvg(col, p.emblem, look.discs, `sc-${p.seat}-${look.discs}`)}</span>
            <span class="fiar-s-name">${esc(p.name)}</span>
            ${v.games > 1 ? `<span class="fiar-s-val">${p.score}</span>` : ""}
          </div>`;
        })
        .join("");

      const drawsEl = box.querySelector(".fiar-draws");
      if (v.games > 1 && v.draws > 0) {
        drawsEl.hidden = false;
        drawsEl.textContent = `${v.draws} ${v.draws === 1 ? "draw" : "draws"}`;
      } else {
        drawsEl.hidden = true;
      }

      nextBtn.hidden = !(v.phase === "between" && i.boardControl && !!ctx.skipTimer);
      nextBtn.disabled = false;

      const lastMoveEl = box.querySelector(".fiar-last-move");
      const latest = Array.isArray(v.recentMoves) ? v.recentMoves.find((m) => !m.meta) : null;
      if (latest) {
        const c = playerColor(i, latest.seat ?? 0);
        lastMoveEl.innerHTML = `<span class="fiar-move-dot" style="background:${c}"></span><span>${esc(latest.name ?? "?")} · Col ${(latest.col ?? 0) + 1}${latest.auto ? " (auto)" : ""}</span>`;
        lastMoveEl.hidden = false;
      } else {
        lastMoveEl.innerHTML = "";
        lastMoveEl.hidden = true;
      }

      // Standard seat plates around the edges + gold Winner badge (section 9)
      const activeSeat = v.over ? v.winner : v.phase === "between" ? v.gameWinner : v.turn;
      seatPlates(
        root,
        i,
        (seat) => {
          const p = v.players.find((x) => x.seat === seat);
          if (!p) return "";
          const badge = v.over && v.winner === seat ? `<span class="fiar-winner-badge">${TROPHY_SVG}Winner</span>` : "";
          const scoreTxt = v.games > 1 ? `${p.score} ${p.score === 1 ? "win" : "wins"}` : "";
          const turnTxt = !v.over && v.phase === "playing" && seat === v.turn ? "Your turn" : "";
          const symbolTxt = p.emblem === "star" ? "✦" : "◎";
          const parts = [symbolTxt, scoreTxt, turnTxt].filter(Boolean);
          return `${badge}${parts.join(" · ")}`;
        },
        { active: activeSeat },
      );
    },

    whenIdle() {
      if (idleTimer === null && !dropAnimating) return Promise.resolve();
      return new Promise((resolve) => idleResolvers.push(resolve));
    },

    settings({ info: curInfo, setPrefs }) {
      const look = resolveLooks(curInfo.prefs);
      return [
        {
          type: "choice",
          label: "Field",
          value: look.field,
          options: FIELD_OPTIONS,
          onChange: (value) => setPrefs({ field: value }),
        },
        {
          type: "choice",
          label: "Discs",
          value: look.discs,
          options: DISC_OPTIONS,
          onChange: (value) => setPrefs({ discs: value }),
        },
        {
          type: "choice",
          label: "Table",
          value: look.table,
          options: TABLE_OPTIONS,
          onChange: (value) => setPrefs({ table: value }),
        },
        {
          type: "toggle",
          label: "Turn field to active player",
          hint: "When two people sit opposite at the table, smoothly turn the field after each drop. Switch off to use the table's turn button instead.",
          value: look.autoTurn,
          onChange: (value) => setPrefs({ autoTurn: Boolean(value) }),
        },
      ];
    },

    destroy() {
      clearInterval(tick);
      if (turnTimer !== null) clearTimeout(turnTimer);
      if (fullShakeTimer !== null) clearTimeout(fullShakeTimer);
      clearIdleWait();
    },
  };
}
