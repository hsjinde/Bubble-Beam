// One-shot: fetch expansion metadata (code, release date, card count, packs) and
// write a local index for the /decks/schedule timeline.
//
// Data source: flibustier/pokemon-tcg-pocket-database — the same upstream the
// card index comes from (see fetch-cards.mjs).
//
// Caveats this script deliberately does NOT paper over:
//   - Upstream's Traditional Chinese set names are community-filled (for a long
//     time only the earliest sets had one; most do since 2026-12). `nameTC` is written when upstream
//     has it and left out otherwise, so generated and hand-maintained data stay
//     separable. The 繁中 names the site actually renders come from the
//     hand-written src/data/set-names-tc.json, merged in at read time by
//     src/data/schedule.ts — that overlay OVERRIDES whatever lands here, because
//     upstream's own 繁中 names have had typos (A1a was once 幻遊鳥, not 幻遊島).
//     Adding a name here is therefore not enough; the overlay is the source of truth.
//   - Upstream lags on unreleased sets. Anything not yet listed there belongs in
//     events.json as an upcoming entry, not here.
//
// Usage:
//   node scripts/fetch-sets.mjs
import { writeFile } from "node:fs/promises";

const SRC =
  "https://raw.githubusercontent.com/flibustier/pokemon-tcg-pocket-database/main/dist/sets.json";
const OUT = new URL("../src/data/sets.json", import.meta.url);

const res = await fetch(SRC);
if (!res.ok) throw new Error(`fetch sets failed: ${res.status}`);
const raw = await res.json();

// 上游用系列（"A"／"B"）分組，攤平成單一時間序列
const sets = [];
for (const [series, entries] of Object.entries(raw)) {
  for (const s of entries) {
    if (!s.releaseDate) continue;
    sets.push({
      code: s.code,
      series,
      releaseDate: s.releaseDate,
      // promo 系列沒有卡數，寫 0 不如省略，前端才能分辨「沒有資料」與「真的是 0」
      ...(typeof s.count === "number" ? { count: s.count } : {}),
      nameEN: s.name?.en ?? s.code,
      // promo 系列上游把代號（PROMO-A）填進 zh，那不是繁中名，略過才會退回英文原名
      ...(s.name?.zh && s.name.zh !== s.code ? { nameTC: s.name.zh } : {}),
      packs: s.packs ?? [],
    });
  }
}
sets.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.code.localeCompare(b.code));

await writeFile(OUT, JSON.stringify(sets, null, 2));
console.log(
  `wrote sets.json: ${sets.length} sets (${sets.filter((s) => s.nameTC).length} with upstream 繁中名), ` +
    `${sets[0].releaseDate} → ${sets[sets.length - 1].releaseDate}`,
);
