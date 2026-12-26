# Game Table Developer Guide Feedback

Notes collected while building `four-in-a-row-game` against [`games-service`](https://github.com/klaushofrichter/games-service) (commit `3bb6875`) using `https://games.skylar.technology/llms.txt` and `docs/developers/game-development.md`.

## 1. `deck.js` `result()` does not receive `prefs`

- **Where:** `docs/developers/game-development.md`, Section 8 (*The end of a game*) and Section 10 (*The phone UI (`deck.js`)*).
- **What was unclear / limiting:** `export function result(summary, { seat, name, color, assetUrl })` is passed `{ seat, name, color, assetUrl }`, without `prefs` (the game's display looks). If a game draws a miniature board in `result()` that matches the chosen looks (`info.prefs`), it has to cache `prefs` in module scope during `update()`, which still falls back to default looks if the player reloads their phone after the game ends. Also, `result()` is documented only in Section 8 and not cross-referenced from Section 10's `deck.js` snippet.
- **Suggestion:** Pass `prefs` (or `info`) in `result()`'s second argument, and mention `export function result(...)` in Section 10.

## 2. Detecting a remote player's board vs. the table's own board for custom orientation

- **Where:** `docs/developers/game-development.md`, Section 9 (*The board UI (`board.js`)* — *Facing* and *`info` on the board*).
- **What was unclear:** For a two-player game that turns its playing field toward the active player on the table's own board while always facing the player on a remote board, `info` does not include an explicit `remote` boolean. A game has to infer it from `info.controlSeats` (length 1 vs. 2) and `info.players[seat].location`.
- **Suggestion:** Document clearly how `info.controlSeats`, `info.frontEdge`, and `info.rotation` behave on the table's board vs. a remote player's board vs. a remote watcher's board (or expose `info.remote`).

## 3. Cover pictures are not documented

- **Where:** `docs/developers/game-development.md` (Sections 3, 4, 9, 11) and `llms.txt`.
- **What was unclear:** Neither the guide nor `llms.txt` mentions cover pictures, size budgets, or where they are used. `manifestSchema` has no cover field and lobby tiles are text-only.
- **Suggestion:** State the convention for game cover artwork (location under `assets/`, recommended format and file-size target such as 60–160 KB) and note where it appears (`how-to-play.md`, `README.md`, website).

## 4. Section 14 (`Testing`) lists `rt.over` but omits `rt.summary`

- **Where:** `docs/developers/game-development.md`, Section 14 (*Testing — Rules*).
- **What was unclear:** Section 14 lists `rt.view(seat)`, `rt.boardView()`, `rt.state` and `rt.over`, without mentioning `rt.summary`. Since `isOver(state)` returns `GameSummary | null`, it is easy to assume `rt.over` holds the summary, whereas `rt.over` is a `boolean` and the summary is on `rt.summary`.
- **Suggestion:** Mention both `rt.over` (boolean) and `rt.summary` (`GameSummary | null`).

## 5. Section 15 (`.games-service/` in `.gitignore`) does not ignore symlinks

- **Where:** `docs/developers/game-development.md`, Section 15 (*A game repository of your own*).
- **What was unclear:** `scripts/games-service.sh` creates `.games-service` as a symlink when `GAMES_SERVICE_DIR=../games-service` is set. Putting `.games-service/` (with a trailing slash) in `.gitignore` does not ignore a symlink in Git.
- **Suggestion:** Recommend `.games-service` (without a trailing slash) in `.gitignore`.

## 6. Section 4 (`players`): 1-human-vs-AI games use `[2]`, not `{ min: 1, max: 2 }`

- **Where:** `docs/developers/game-development.md`, Sections 4 and 7.
- **What was unclear:** Two-player games that one person can play against an AI must set `"players": [2]` with `"ai": { "supported": true }` so the lobby seats the AI as the second player. Setting `min: 1` lets a 1-seat game start with no AI opponent.
- **Suggestion:** Add one sentence under `players` in Section 4 clarifying this pattern.

## 7. Section 5 & Section 6: `onSeatChanged` / `onSeatJoined` parameter naming

- **Where:** `docs/developers/game-development.md`, Sections 5 and 6.
- **What was unclear:** Section 5's top snippet writes `onSeatChanged(state, seat, ctx)` and `onSeatJoined(state, seat, ctx)` (reusing `seat`, which is a numeric index in `onIntent` and `view`), whereas the hook receives `seatInfo: SeatInfo` (`{ seat, playerId, name, kind, edge }`). Section 6's table also omits `edge`.
- **Suggestion:** Use `seatInfo` in the Section 5 overview and include `edge` in Section 6.

## 8. Section 14 (`tests/helpers.ts`): board intents and `waitView` history matching

- **Where:** `docs/developers/game-development.md`, Section 14 (*Testing — Host*).
- **What was unclear:**
  - The guide does not show how to open a board WebSocket (`Deck.connect(t.base, { role: "board", key: "test-key" })`) to test `boardIntents` (`board.request("game", "intent", { playerId, name, payload })`).
  - `deck.waitView(pred)` checks already-received `deck.messages` from the start, so a loop waiting on `v.view.myTurn` matches stale views unless guarded on state progression.
- **Suggestion:** Add a two-line board-intent example and note that `waitView` scans previously received messages first.

## 9. Section 14 (`local-table.sh`): `CLOUD_URL=` vs `--offline`

- **Where:** `docs/developers/game-development.md`, Section 14 (*A table on your computer*).
- **What was unclear:** One example still shows `CLOUD_URL= scripts/local-table.sh --extra ../my-games` right above `--offline`, even though `--offline` already clears `CLOUD_URL`.
- **Suggestion:** Use `--offline --extra ../my-games` consistently.
