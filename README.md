# Four in a Row for Game Table

![Four in a Row cover art: handcrafted walnut and brass 7x6 board on emerald baize felt](games/four-in-a-row/assets/cover.jpg)

A tactile **Four in a Row** game crafted for [Game Table](https://games.skylar.technology) ([`games-service`](https://github.com/klaushofrichter/games-service)). Drop discs into a 7×6 grid directly on the tabletop touchscreen, watch them glide behind the perforated front face with realistic bounce and material-matched audio, and line up four in a row — head-to-head across the table or solo against an AI player.

## Highlights

- **1 or 2 players:** Play head-to-head across the table or sit down alone and add an AI player (*Easy*, *Medium*, or *Hard*).
- **Match play:** Choose 1–9 games per match; players alternate who goes first each game.
- **Natural tabletop orientation:**
  - With two local players sitting opposite (south and north), discs fall toward the active player and the playing field smoothly turns 180° to face the next player after each disc lands.
  - Against an AI player, or on a remote player's own board, the field always faces the human player.
  - Switch *Turn field to active player* off in board settings to lock orientation to the table's turn button.
- **Touch & slide controls:** Touch any column to float your disc above it and preview where it will land, slide sideways to switch columns, lift to drop, or slide off the field to cancel. Full columns visibly shake to say no.
- **Custom heirloom looks (live mid-game, remembered between games, shared with phones):**
  - **Field:** *Walnut & Brass*, *Painted Metal*, *Frosted Glass*, *Porcelain*
  - **Discs:** *Lacquer*, *Polished Stone*, *Minted Coins*, *Sea Glass* — every disc pairs player colour with a distinct embossed emblem (**✦** vs **◎**) so both sides stay readable for colour-blind players on every material combination.
  - **Table:** *Emerald Baize*, *Mahogany*, *Dark Slate*, *Warm Linen*
- **Phone deck:** Shows whose turn it is, who won, match scores, and a live miniature of the playing field rendered in the exact same chosen looks.

## Screenshots

| Facing South (Walnut & Brass / Lacquer / Emerald Baize) | Facing North (after smooth 180° turn) |
| --- | --- |
| ![Board facing south](docs/media/board-south.png) | ![Board facing north](docs/media/board-north.png) |

| Painted Metal / Minted Coins / Dark Slate | Frosted Glass / Sea Glass / Mahogany | Porcelain / Polished Stone / Warm Linen |
| --- | --- | --- |
| ![Painted Metal and Minted Coins](docs/media/look-metal-coins.png) | ![Frosted Glass and Sea Glass](docs/media/look-glass.png) | ![Porcelain and Polished Stone](docs/media/look-porcelain-stone.png) |

| Phone (your turn) | Phone (winner screen) |
| --- | --- |
| <img src="docs/media/phone-turn.png" width="280" alt="Phone turn status with live miniature field"> | <img src="docs/media/phone-win.png" width="280" alt="Phone end-of-game winner screen"> |

## Running locally

Requires **Node.js 26** on macOS or Linux. Clone [`games-service`](https://github.com/klaushofrichter/games-service) beside this repository and start a local offline table:

```sh
git clone https://github.com/klaushofrichter/games-service
cd games-service
scripts/local-table.sh --offline --extra ../four-in-a-row-game
```

Open `http://localhost:8080/board/` (or the port printed on startup). Scan the QR code from phones on the same Wi-Fi, or enable *Advanced › Developer settings › Play from the board* to test solo on one screen.

## Development & testing

```sh
npm install
GAMES_SERVICE_DIR=../games-service npm run setup   # or `npm run setup` to clone .games-service
npm run typecheck
npm test
```

When changing anything inside `games/four-in-a-row/`, bump its calendar version (`YYYY.MM.DD.N`) in `games/four-in-a-row/manifest.json`:

```sh
node .games-service/scripts/check-game-versions.ts --base origin/main --fix
```

## Repository layout

| Path | Description |
| --- | --- |
| `games/four-in-a-row/manifest.json` | Manifest, match settings, AI options, and viewer columns |
| `games/four-in-a-row/rules.ts` | Pure deterministic rules and Easy/Medium/Hard AI (`@game-table/sdk`) |
| `games/four-in-a-row/assets/looks.js` | Shared SVG faceplate masks, disc materials, emblems, and phone mini-field renderer |
| `games/four-in-a-row/board.js`, `board.css` | 1920×1080 board UI, touch-and-slide aiming, gravity/bounce physics, sound, and orientation |
| `games/four-in-a-row/deck.js`, `deck.css` | Phone deck UI showing turn status, matching miniature field, and winner |
| `games/four-in-a-row/how-to-play.md` | In-phone rules for players |
| `games/four-in-a-row/assets/cover.jpg` | Custom cover illustration (< 200 KB) |
| `games/four-in-a-row/assets/board.svg` | Rules illustration |
| `tests/` | Vitest suite: rules, AI, exact replay, board & phone UI (`board.test.ts`), real Table Host, and bundle/naming validation |
| `docs/guide-feedback.md` | Notes on unclear or missing details in the Game Table developer guide |

## License

[MIT](LICENSE)

Developed by Gemini Neon (High).
