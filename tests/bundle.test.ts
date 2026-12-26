// Checks the repository as the Game Table console and tables see it: rules for players, cover size, bundle limits,
// manifest validation, SDK import name, naming consistency, and round-trip packing/unpacking/loading.
import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { packRepoTarball } from "../.games-service/apps/cloud/src/game-repos.ts";
import { BUNDLE_LIMITS, decodeBundle, safeBundlePath } from "../.games-service/packages/protocol/src/bundle.ts";
import { loadGames } from "../.games-service/apps/table-host/src/games.ts";
import { githubTarball } from "../.games-service/tests/tar.ts";
import { renderRules } from "../.games-service/apps/table-host/public/shared/markdown.js";
import { GAMES_DIR, ROOT, manifestSchema } from "./harness.ts";

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

async function repoFiles() {
  const files: Record<string, Buffer> = {};
  for (const p of await walk(GAMES_DIR)) files[relative(ROOT, p)] = await readFile(p);
  return files;
}

describe("rules for players and cover art", () => {
  it("renders how-to-play.md with matching title, valid images, and every manifest setting label", async () => {
    const md = await readFile(join(GAMES_DIR, "four-in-a-row", "how-to-play.md"), "utf8");
    const m = JSON.parse(await readFile(join(GAMES_DIR, "four-in-a-row", "manifest.json"), "utf8"));
    const { title, html } = renderRules(md, "/games/four-in-a-row/");
    expect(title).toBe(m.name);
    expect(html).not.toMatch(/!\[/);
    const imgs = [...html.matchAll(/<img src="\/games\/[^/]+\/([^"]+)"/g)].map((x) => x[1]);
    expect(imgs.length).toBeGreaterThanOrEqual(2);
    for (const src of imgs) await stat(join(GAMES_DIR, "four-in-a-row", src));
    for (const s of m.settings) expect(md, s.label).toContain(s.label);
  });

  it("starts with an In short section of 2 to 5 bullets within 90 words", async () => {
    const md = await readFile(join(GAMES_DIR, "four-in-a-row", "how-to-play.md"), "utf8");
    const sections = md.split(/^## /m);
    expect(sections[1]?.startsWith("In short\n")).toBe(true);
    const bullets = sections[1].split("\n").filter((l) => l.startsWith("- ")).length;
    expect(bullets).toBeGreaterThanOrEqual(2);
    expect(bullets).toBeLessThanOrEqual(5);
    expect(sections[1].split(/\s+/).length).toBeLessThanOrEqual(90);
  });

  it("keeps cover picture under 200 KB and ships safe SVG illustrations", async () => {
    const coverStat = await stat(join(GAMES_DIR, "four-in-a-row", "assets", "cover.jpg"));
    expect(coverStat.size).toBeGreaterThan(10_000);
    expect(coverStat.size).toBeLessThan(200 * 1024);

    for (const p of (await walk(GAMES_DIR)).filter((f) => f.endsWith(".svg"))) {
      const svg = await readFile(p, "utf8");
      expect(svg, p).toMatch(/^\s*<svg[\s>]/);
      expect(svg, p).toMatch(/<\/svg>\s*$/);
      for (const bad of [/<script/i, /<foreignObject/i, /\son\w+=/i, /href="(?!#)/i, /<image/i]) {
        expect(svg, `${p} ${bad}`).not.toMatch(bad);
      }
      expect(svg.length, p).toBeLessThan(40_000);
    }
  });
});

describe("as a Game Table bundle", () => {
  it("stays within bundle path and size limits", async () => {
    const files = await repoFiles();
    let total = 0;
    for (const [p, data] of Object.entries(files)) {
      expect(safeBundlePath(p), p).toBe(true);
      expect(data.length, p).toBeLessThanOrEqual(BUNDLE_LIMITS.fileBytes);
      total += data.length;
    }
    expect(total).toBeLessThanOrEqual(BUNDLE_LIMITS.totalBytes);
    expect(Object.keys(files).length).toBeLessThanOrEqual(BUNDLE_LIMITS.files);
  });

  it("validates manifest, imports SDK as @game-table/sdk, and uses only the name Four in a Row", async () => {
    const m = manifestSchema.parse(JSON.parse(await readFile(join(GAMES_DIR, "four-in-a-row", "manifest.json"), "utf8")));
    expect(m.id).toBe("four-in-a-row");
    expect(m.name).toBe("Four in a Row");
    for (const f of ["rules.ts", "board.js", "board.css", "deck.js", "deck.css", "how-to-play.md", "assets/looks.js", "assets/cover.jpg", "assets/board.svg"]) {
      await stat(join(GAMES_DIR, "four-in-a-row", f));
    }
    const rules = await readFile(join(GAMES_DIR, "four-in-a-row", "rules.ts"), "utf8");
    expect(rules).not.toMatch(/from\s+["'](\.\.\/)+(packages|apps|\.games-service)/);
    expect(rules).toMatch(/from\s+["']@game-table\/sdk["']/);

    // Check every text file in the repo uses only "Four in a Row"
    const banned = new RegExp(["conn", "ect[\\s-]*4|conn", "ect[\\s-]*four"].join(""), "i");
    const textFiles = [
      join(ROOT, "README.md"),
      ...(await walk(GAMES_DIR)).filter((f) => /\.(ts|js|css|json|md|svg)$/.test(f)),
      ...(await walk(join(ROOT, "tests"))).filter((f) => f.endsWith(".ts")),
    ];
    for (const f of textFiles) {
      const content = await readFile(f, "utf8");
      expect(content, relative(ROOT, f)).not.toMatch(banned);
    }
  });

  it("packs, unpacks, and loads on a table host cleanly", async () => {
    const tar = githubTarball("klaushofrichter/four-in-a-row-game", "abc1234", await repoFiles());
    const packed = packRepoTarball(tar, "klaushofrichter/four-in-a-row-game", "main");
    expect(packed.games.map((g) => g.id)).toEqual(["four-in-a-row"]);

    const b = decodeBundle(packed.payload, packed.hash);
    const dir = await mkdtemp(join(tmpdir(), "fiar-bundle-"));
    try {
      for (const [p, data] of Object.entries(b.files)) {
        await mkdir(dirname(join(dir, p)), { recursive: true });
        await writeFile(join(dir, p), data);
      }
      await writeFile(join(dir, "package.json"), '{"type":"module"}');
      const games = await loadGames(join(dir, "games"), { repo: "klaushofrichter/four-in-a-row-game@main", commit: "abc1234", hash: packed.hash });
      expect([...games.keys()]).toEqual(["four-in-a-row"]);
      expect(typeof games.get("four-in-a-row")!.def.setup).toBe("function");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
