// @vitest-environment happy-dom
// Automated UI tests for Four in a Row's board.js and deck.js against the real rules runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifestJson from "../games/four-in-a-row/manifest.json" with { type: "json" };
import gameDef from "../games/four-in-a-row/rules.ts";
import { manifestSchema, seatEdges } from "../.games-service/packages/protocol/src/index.ts";
import { GameRuntime, VirtualClock } from "../.games-service/apps/table-host/src/runtime.ts";
// @ts-expect-error plain JS platform kit aliased by vitest
import { seatPositions } from "/shared/board-kit.js";
// @ts-expect-error plain JS UI module
import { mount as mountBoard } from "/games/four-in-a-row/board.js";
// @ts-expect-error plain JS UI module
import { mount as mountDeck, result as deckResult } from "/games/four-in-a-row/deck.js";

const manifest = manifestSchema.parse(manifestJson);

function startBoardGame(settings: Record<string, unknown> = {}, seed = 1) {
  const clock = new VirtualClock();
  const edges = seatEdges(2);
  const s = [
    { seat: 0, playerId: "p0", name: "Ann", kind: "human" as const, edge: edges[0] },
    { seat: 1, playerId: "p1", name: "Ben", kind: "human" as const, edge: edges[1] },
  ];
  const rt = new GameRuntime(manifest, gameDef, seed, { games: 3, firstSeat: "south", turnSeconds: 0, ...settings }, s, clock, {});
  return { rt, clock };
}

// Minimal DOMMatrix polyfill for happy-dom (handles matrix(...) and rotate(180deg) transforms for localFrame)
class SimpleDOMMatrix {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;
  constructor(init?: string) {
    if (!init || init === "none") return;
    const rot = /rotate\((-?[\d.]+)deg\)/.exec(init);
    if (rot) {
      const rad = (Number(rot[1]) * Math.PI) / 180;
      const cos = Math.round(Math.cos(rad) * 1e6) / 1e6;
      const sin = Math.round(Math.sin(rad) * 1e6) / 1e6;
      this.a = cos;
      this.b = sin;
      this.c = -sin;
      this.d = cos;
      return;
    }
    const mat = /matrix\(([^)]+)\)/.exec(init);
    if (mat) {
      const nums = mat[1].split(",").map((n) => Number(n.trim()));
      [this.a, this.b, this.c, this.d, this.e, this.f] = nums;
    }
  }
  multiply(o: SimpleDOMMatrix) {
    const out = new SimpleDOMMatrix();
    out.a = this.a * o.a + this.c * o.b;
    out.b = this.b * o.a + this.d * o.b;
    out.c = this.a * o.c + this.c * o.d;
    out.d = this.b * o.c + this.d * o.d;
    return out;
  }
}

function makeInfo(opts: {
  controlSeats?: number[];
  kind1?: "human" | "ai";
  frontEdge?: "south" | "north";
  prefs?: Record<string, unknown>;
  over?: boolean;
} = {}) {
  const seatEdges = ["south", "north"] as const;
  return {
    controlSeats: opts.controlSeats ?? [0, 1],
    boardControl: true,
    players: [
      { id: "p0", name: "Ann", kind: "human", location: "local", seat: 0, connected: true, ready: true, color: "#f2d24b" },
      { id: "p1", name: opts.kind1 === "ai" ? "Bot (AI)" : "Ben", kind: opts.kind1 ?? "human", location: "local", seat: 1, connected: true, ready: true, color: "#5fb7e8" },
    ],
    seatColors: {},
    seatEdges: [...seatEdges],
    seatPositions: seatPositions([...seatEdges]),
    frontEdge: opts.frontEdge ?? "south",
    rotation: opts.frontEdge === "north" ? 180 : 0,
    settings: {},
    prefs: opts.prefs ?? {},
    sound: true,
    timers: {},
    now: Date.now(),
    receivedAt: Date.now(),
    over: opts.over ?? false,
    aiThinking: [],
  };
}

/** Stub gridRef bounding box so pointer coordinates map cleanly onto the 672x576 grid (origin at 624, 274). */
function stubGridGeometry(root: HTMLElement) {
  const gridRef = root.querySelector(".fiar-grid-ref") as HTMLElement;
  gridRef.getBoundingClientRect = () =>
    ({ left: 624, top: 274, right: 624 + 672, bottom: 274 + 576, width: 672, height: 576, x: 624, y: 274, toJSON: () => ({}) }) as DOMRect;
  return gridRef;
}

function colClientXY(col: number, facing: "south" | "north" = "south") {
  const frac = facing === "north" ? (6.5 - col) / 7 : (col + 0.5) / 7;
  return { clientX: 624 + 672 * frac, clientY: 274 + 288 };
}

function firePointer(el: Element, type: string, clientX: number, clientY: number, pointerId = 1) {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as any;
  ev.clientX = clientX;
  ev.clientY = clientY;
  ev.pointerId = pointerId;
  ev.button = 0;
  el.dispatchEvent(ev);
}

describe("Four in a Row board & phone UI", () => {
  let root: HTMLElement;
  let sounds: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as any).DOMMatrix = SimpleDOMMatrix;
    // Stub WAAPI animate + Web Audio so drop animations and sound tracking run deterministically in happy-dom
    (Element.prototype as any).animate = vi.fn(() => ({ cancel: vi.fn(), finished: Promise.resolve() }));
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    sounds = [];
    (window as any).gameTableSounds = sounds;
    (window as any).AudioContext = class {
      state = "running";
      sampleRate = 8000;
      currentTime = 0;
      destination = {};
      resume = () => Promise.resolve();
      createGain = () => ({ gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { return this; } });
      createBuffer = () => ({ getChannelData: () => new Float32Array(2400) });
      createBufferSource = () => ({ buffer: null, connect() { return this; }, start() {}, stop() {} });
      createBiquadFilter = () => ({ type: "", frequency: { value: 0 }, Q: { value: 0 }, connect() { return this; } });
      createOscillator = () => ({ type: "", frequency: { value: 0 }, connect() { return this; }, start() {}, stop() {} });
    };

    document.body.innerHTML = "";
    // Pre-mark stylesheets so board-kit's useStyles() doesn't attempt external CSS fetches in happy-dom
    for (const href of ["/games/four-in-a-row/board.css", "/games/four-in-a-row/deck.css"]) {
      if (!document.querySelector(`link[data-kit="${href}"]`)) {
        const l = document.createElement("link");
        l.dataset.kit = href;
        document.head.appendChild(l);
      }
    }
    root = document.createElement("div");
    document.body.appendChild(root);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("defers winning rings, winner text, score bump, and Next button until the winning disc lands", () => {
    const { rt } = startBoardGame({ games: 2, firstSeat: "south" }, 1);
    const inst = mountBoard(root, { gameId: "four-in-a-row", act: vi.fn(), skipTimer: vi.fn() });
    stubGridGeometry(root);
    const info = makeInfo({ controlSeats: [0], kind1: "ai" });

    // Build 3 in a row vertically in col 0 for seat 0
    for (const [s, c] of [[0, 0], [1, 1], [0, 0], [1, 1], [0, 0], [1, 1]] as [number, number][]) {
      rt.submit(s, { name: "drop", payload: { col: c } }, "board");
      inst.update(rt.boardView(), [], info);
    }

    // Winning 4th drop in col 0 (row 2)
    rt.submit(0, { name: "drop", payload: { col: 0 } }, "board");
    const droppedEv = { name: "dropped", data: { seat: 0, col: 0, row: 2, game: 1, moveId: 7 } };
    const endedEv = { name: "gameEnded", data: { game: 1, winner: 0, winCells: [14, 21, 28, 35] } };
    inst.update(rt.boardView(), [droppedEv, endedEv], info);

    // IMMEDIATELY while disc is still falling: NO winning rings, NO "wins", Next button hidden, score still 0!
    expect(root.querySelectorAll(".fiar-win-ring").length).toBe(0);
    expect(root.querySelector(".fiar-turn")!.textContent).not.toContain("wins");
    expect((root.querySelector(".fiar-next-btn") as HTMLElement).hidden).toBe(true);
    expect(root.querySelector(".fiar-s-val")!.textContent).toBe("0");

    // Empty-event lobby update arriving mid-fall must NOT spoil the win early
    inst.update(rt.boardView(), [], info);
    expect(root.querySelectorAll(".fiar-win-ring").length).toBe(0);

    // Once the disc hits row 2 (~380 ms): all 4 rings light up, "wins game 1" appears, score becomes 1!
    vi.advanceTimersByTime(450);
    expect(root.querySelectorAll(".fiar-win-ring").length).toBe(4);
    expect(root.querySelector(".fiar-turn")!.textContent).toContain("wins game 1");
    expect((root.querySelector(".fiar-next-btn") as HTMLElement).hidden).toBe(false);
    expect(root.querySelector(".fiar-s-val")!.textContent).toBe("1");

    inst.destroy();
  });

  it("does not stutter or spam sounds when sliding a finger within a full column", () => {
    const { rt } = startBoardGame({ games: 1, firstSeat: "south" }, 2);
    // Fill col 0 completely (6 alternating discs, no 4 in a row)
    for (let k = 0; k < 6; k++) rt.submit(k % 2, { name: "drop", payload: { col: 0 } }, "board");

    const act = vi.fn().mockResolvedValue({ ok: true });
    const inst = mountBoard(root, { gameId: "four-in-a-row", act });
    stubGridGeometry(root);
    inst.update(rt.boardView(), [], makeInfo({ controlSeats: [0], kind1: "ai" }));

    const hitEl = root.querySelector(".fiar-hit")!;
    const pt = colClientXY(0, "south");
    sounds.length = 0;

    firePointer(hitEl, "pointerdown", pt.clientX, pt.clientY);
    for (let k = 0; k < 25; k++) {
      // Slide around inside column 0 (width is 96px, so +/-20px stays firmly inside col 0)
      firePointer(hitEl, "pointermove", pt.clientX + (k % 5) * 4 - 8, pt.clientY + (k % 3) * 10);
    }
    firePointer(hitEl, "pointerup", pt.clientX, pt.clientY);

    expect(sounds.filter((s) => s === "fiar-full").length).toBe(1);
    expect(act).not.toHaveBeenCalled();
    inst.destroy();
  });

  it("notices an already-down finger when the turn arrives and accepts quick drops without a 1.5s lockout", () => {
    const { rt } = startBoardGame({ games: 1, firstSeat: "south" }, 3);
    const act = vi.fn().mockResolvedValue({ ok: true });
    const inst = mountBoard(root, { gameId: "four-in-a-row", act });
    stubGridGeometry(root);
    const info = makeInfo({ controlSeats: [0], kind1: "ai" });

    // Human plays col 3 -> now it's AI's turn (seat 1)
    rt.submit(0, { name: "drop", payload: { col: 3 } }, "board");
    inst.update(rt.boardView(), [], info);

    // Human touches col 4 WHILE it is still AI's turn -> nothing should show!
    const hitEl = root.querySelector(".fiar-hit")!;
    const pt4 = colClientXY(4, "south");
    firePointer(hitEl, "pointerdown", pt4.clientX, pt4.clientY);
    expect((root.querySelector(".fiar-preview") as HTMLElement).hidden).toBe(true);
    expect((root.querySelector(".fiar-ghost") as HTMLElement).hidden).toBe(true);

    // AI drops in col 2 -> it is now Human's turn while AI's disc is still falling!
    rt.submit(1, { name: "drop", payload: { col: 2 } }, "ai");
    inst.update(rt.boardView(), [{ name: "dropped", data: { seat: 1, col: 2, row: 5, game: 1, moveId: 2 } }], info);

    // Already-down finger on col 4 is noticed IMMEDIATELY without lifting or waiting 1.5s!
    expect((root.querySelector(".fiar-preview") as HTMLElement).hidden).toBe(false);
    expect((root.querySelector(".fiar-ghost") as HTMLElement).hidden).toBe(false);

    // Lifting drops into col 4 right away!
    firePointer(hitEl, "pointerup", pt4.clientX, pt4.clientY);
    expect(act).toHaveBeenCalledWith(0, "drop", { col: 4 });
    inst.destroy();
  });

  it("slides sideways to change columns, cancels when sliding off, and turns smoothly between two humans", () => {
    const { rt } = startBoardGame({ games: 2, firstSeat: "south" }, 4);
    const act = vi.fn().mockResolvedValue({ ok: true });
    const inst = mountBoard(root, { gameId: "four-in-a-row", act });
    stubGridGeometry(root);
    const info = makeInfo({ controlSeats: [0, 1], kind1: "human" });
    inst.update(rt.boardView(), [], info);

    const hitEl = root.querySelector(".fiar-hit")!;
    const pt1 = colClientXY(1, "south");
    const pt5 = colClientXY(5, "south");

    // Slide off cancels
    firePointer(hitEl, "pointerdown", pt1.clientX, pt1.clientY);
    firePointer(hitEl, "pointermove", 100, pt1.clientY);
    expect((root.querySelector(".fiar-preview") as HTMLElement).hidden).toBe(true);
    firePointer(hitEl, "pointerup", 100, pt1.clientY);
    expect(act).not.toHaveBeenCalled();

    // Slide col 1 -> col 5 drops in col 5
    firePointer(hitEl, "pointerdown", pt1.clientX, pt1.clientY);
    firePointer(hitEl, "pointermove", pt5.clientX, pt5.clientY);
    firePointer(hitEl, "pointerup", pt5.clientX, pt5.clientY);
    expect(act).toHaveBeenCalledWith(0, "drop", { col: 5 });

    // Server applies drop -> board stays South while falling, then turns North!
    rt.submit(0, { name: "drop", payload: { col: 5 } }, "board");
    inst.update(rt.boardView(), [{ name: "dropped", data: { seat: 0, col: 5, row: 5, game: 1, moveId: 1 } }], info);
    expect((root.querySelector(".fiar-root") as HTMLElement).dataset.facing).toBe("south");

    vi.advanceTimersByTime(600);
    expect((root.querySelector(".fiar-root") as HTMLElement).dataset.facing).toBe("north");

    // Finish turn animation and verify touch while facing North hits North's logical column 2
    vi.advanceTimersByTime(500);
    act.mockClear();
    const ptNorth2 = colClientXY(2, "north");
    firePointer(hitEl, "pointerdown", ptNorth2.clientX, ptNorth2.clientY);
    firePointer(hitEl, "pointerup", ptNorth2.clientX, ptNorth2.clientY);
    expect(act).toHaveBeenCalledWith(1, "drop", { col: 2 });

    inst.destroy();
  });

  it("engraves column numbers 1–7, clears discs on Game 2, and syncs live looks to phone deck", () => {
    const { rt, clock } = startBoardGame({ games: 2, firstSeat: "south" }, 5);
    const boardInst = mountBoard(root, { gameId: "four-in-a-row", act: vi.fn() });
    const phoneRoot = document.createElement("div");
    document.body.appendChild(phoneRoot);
    const phoneInst = mountDeck(phoneRoot, { gameId: "four-in-a-row", seat: 0, vibrate: vi.fn() });

    const prefs = { field: "porcelain", discs: "stone", table: "linen", autoTurn: false };
    const info = makeInfo({ controlSeats: [0], kind1: "ai", prefs });
    boardInst.update(rt.boardView(), [], info);
    phoneInst.update(rt.view(0), [], { ...info, seat: 0 });

    // Column numbers 1..7 engraved on front plate SVG
    const labels = [...root.querySelectorAll(".fiar-front-svg text")].map((t) => t.textContent);
    expect(labels).toEqual(["1", "2", "3", "4", "5", "6", "7"]);

    // Phone miniature shares exact chosen look
    const mini = phoneRoot.querySelector(".fmd-stage") as HTMLElement;
    expect(mini.dataset.field).toBe("porcelain");
    expect(mini.dataset.table).toBe("linen");

    // Play out Game 1 and advance to Game 2 -> 0 stale discs on board!
    for (const [s, c] of [[0, 0], [1, 1], [0, 0], [1, 1], [0, 0], [1, 1], [0, 0]] as [number, number][]) {
      rt.submit(s, { name: "drop", payload: { col: c } }, "board");
      boardInst.update(rt.boardView(), [], info);
    }
    expect(root.querySelectorAll(".fiar-disc").length).toBe(7);

    clock.advance();
    boardInst.update(rt.boardView(), [{ name: "gameStarted", data: { game: 2, starter: 1 } }], info);
    expect(root.querySelectorAll(".fiar-disc").length).toBe(0);

    // Phone result() uses "Better luck next game." for loser
    const html = deckResult({ text: "x", highlights: { winner: 1, winnerName: "Ben", isDraw: false, board: Array(42).fill(null) } }, { seat: 0, color: () => "#5fb7e8" });
    expect(html).toContain("Better luck next game.");

    boardInst.destroy();
    phoneInst.destroy();
  });
});
