// Runs Four in a Row on a real games-service Table Host with fake phones and a board socket.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Deck, testHost, until } from "../.games-service/tests/helpers.ts";
import { LogStore } from "../.games-service/apps/table-host/src/logs.ts";
import { replay } from "../.games-service/apps/table-host/src/runtime.ts";
import { GAMES_DIR, loadGame } from "./harness.ts";

type Host = Awaited<ReturnType<typeof testHost>>;

describe("Four in a Row on the real Table Host", () => {
  let t: Host | undefined;
  let board: Deck | undefined;

  beforeEach(async () => {
    t = await testHost({ gamesDir: GAMES_DIR, aiDelayMs: 1 });
    board = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
  });

  afterEach(async () => {
    board?.close();
    await t?.close();
  });

  it("plays a complete 1-human vs 1-AI game via board drops and replays the saved log", async () => {
    const host = t!;
    const brd = board!;
    const ann = await host.joinDeck("Ann");
    await host.ok("POST", "/ai", {});
    await host.ok("POST", "/game/select", { gameId: "four-in-a-row", settings: { games: 1, firstSeat: "south", turnSeconds: 0 } });
    await ann.request("lobby", "ready", { ready: true });
    await host.ok("POST", "/game/start");

    const state0 = await host.ok("GET", "/state");
    const annPlayer = state0.players.find((p: any) => p.name === "Ann");
    expect(annPlayer).toBeTruthy();

    let minDrops = 0;
    for (let guard = 0; guard < 30; guard++) {
      const msg = await ann.waitView(
        (v) => v.view.over || (v.view.myTurn && v.view.board.filter((x: unknown) => x !== null).length >= minDrops),
      );
      if (msg.view.over) break;
      const dropsNow = msg.view.board.filter((x: unknown) => x !== null).length;
      const col = msg.view.legalCols[0];
      const ack = await brd.request("game", "intent", { playerId: annPlayer.id, name: "drop", payload: { col } });
      expect(ack.type).toBe("ack");
      minDrops = dropsNow + 2;
    }

    const finalMsg = await ann.waitView((v) => v.view.over);
    expect(finalMsg.view.over).toBe(true);

    // Replay saved log
    const game = await loadGame("four-in-a-row");
    const entry = await until(async () => ((await host.ok("GET", "/logs")) as { id: string }[]).find((l) => l.id.includes("four-in-a-row")), 10000);
    const { games } = await LogStore.unzip((await host.api("GET", `/logs/${entry.id}.zip`)).body as Buffer);
    expect(games.length).toBeGreaterThan(0);
    for (const log of games) {
      expect(replay(game.manifest, game.def, log)).toBe((log.at(-1) as any).stateHash);
    }
  });

  it("plays a 2-human 2-game match via board drops, alternates starting player, and replays cleanly", async () => {
    const host = t!;
    const brd = board!;
    const ann = await host.joinDeck("Ann");
    const ben = await host.joinDeck("Ben");
    await host.ok("POST", "/game/select", { gameId: "four-in-a-row", settings: { games: 2, firstSeat: "south", turnSeconds: 0 } });
    await ann.request("lobby", "ready", { ready: true });
    await ben.request("lobby", "ready", { ready: true });
    await host.ok("POST", "/game/start");

    const players = (await host.ok("GET", "/state")).players as { id: string; seat: number }[];
    const bySeat = Object.fromEntries(players.map((p) => [p.seat, p]));

    // Game 1: seat 0 starts and wins in col 0
    for (const [seat, col] of [[0, 0], [1, 1], [0, 0], [1, 1], [0, 0], [1, 1], [0, 0]] as [number, number][]) {
      expect((await brd.request("game", "intent", { playerId: bySeat[seat].id, name: "drop", payload: { col } })).type).toBe("ack");
    }
    await ann.waitView((v) => v.view.phase === "between" && v.view.gameWinner === 0);

    // Skip pause to start game 2: seat 1 starts!
    await host.ok("POST", "/game/skip-timer", { id: "nextGame" });
    const g2 = await ben.waitView((v) => v.view.gameNum === 2 && v.view.phase === "playing");
    expect(g2.view.myTurn).toBe(true);

    // Game 2: seat 1 wins in col 6
    for (const [seat, col] of [[1, 6], [0, 5], [1, 6], [0, 5], [1, 6], [0, 5], [1, 6]] as [number, number][]) {
      expect((await brd.request("game", "intent", { playerId: bySeat[seat].id, name: "drop", payload: { col } })).type).toBe("ack");
    }

    const annEnd = await ann.waitView((v) => v.view.over);
    const benEnd = await ben.waitView((v) => v.view.over);
    expect(annEnd.view.isDraw).toBe(true);
    expect(benEnd.view.isDraw).toBe(true);

    const game = await loadGame("four-in-a-row");
    const entry = await until(async () => ((await host.ok("GET", "/logs")) as { id: string }[]).find((l) => l.id.includes("four-in-a-row")), 10000);
    const { games } = await LogStore.unzip((await host.api("GET", `/logs/${entry.id}.zip`)).body as Buffer);
    for (const log of games) {
      expect(replay(game.manifest, game.def, log)).toBe((log.at(-1) as any).stateHash);
    }
  });
});
