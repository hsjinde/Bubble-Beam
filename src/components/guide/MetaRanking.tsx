import { Fragment, useCallback, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { toDeckNameTC } from "@/data/deck-name";
import { getDeck } from "@/data/decks";
import { META_TIER_ORDER } from "@/data/types";
import type { MetaDeck, MetaTier } from "@/data/types";
import { CardUsagePanel } from "./CardUsagePanel";
import { Chip } from "./Chip";
import { DeckQrPanel } from "./DeckQrPanel";
import { Decklist } from "./Decklist";
import { RankChangeBadge } from "./RankChangeBadge";
import { TierBadge } from "./TierBadge";
import { parseSet, toggleInParam, useDebouncedSearchParam, useDecksSearch } from "./useDecksSearch";

/**
 * 百分比一律兩位小數。上游給的是數字，52 與 51.96 並排時會變成「52%」對「51.96%」，
 * 同一欄的小數點對不齊、也像是兩種精度。
 */
const pct = (n: number) => `${n.toFixed(2)}%`;

/**
 * 迷你數據條：把窄值域的數字差異視覺化。value/min/max 定義尺標，marker 畫一條
 * 參考線（Wilson 下界用來標 50% 正負勝率分界，放大排名差異的同時守住統計誠實）。
 * aria-hidden：數字本身已提供給螢幕報讀者，條只是視覺輔助、不重複報讀。
 * 顏色：軌道 guide-tint；Wilson 下界用 guide-signal，使用率用中性的 ink-muted——
 * 一排兩條長條若同色就分不出主次。不碰 tier／屬性／漲跌色域。
 * 值在執行期不會變，所以不做寬度動畫（那只是在載入時晃一下，什麼也沒說明）。
 */
function StatBar({
  value,
  min,
  max,
  marker,
  tone = "signal",
}: {
  value: number;
  min: number;
  max: number;
  marker?: number;
  /** signal＝主資料（Wilson 下界，全頁唯一用強調色的資料）；neutral＝次要資料 */
  tone?: "signal" | "neutral";
}) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  const pct = clamp(((value - min) / (max - min)) * 100);
  const markerPct = marker != null ? clamp(((marker - min) / (max - min)) * 100) : null;
  return (
    <div
      className="relative mt-1 h-1.5 w-full overflow-hidden rounded-full bg-guide-track"
      aria-hidden="true"
    >
      <div
        className={`h-full rounded-full ${tone === "signal" ? "bg-guide-signal" : "bg-guide-ink-muted/50"}`}
        style={{ width: `${pct}%` }}
      />
      {markerPct != null && (
        // 表面色細線＋描邊（--guide-marker-ring 分淺／深給值）：在填色與軌道兩種背景都清楚。
        // 這條 50% 分界線是排行榜的招牌細節，只出現在 Wilson 長條上。
        <div
          className="absolute inset-y-0 w-px bg-guide-surface shadow-[0_0_0_0.5px_var(--guide-marker-ring)]"
          style={{ left: `${markerPct}%` }}
        />
      )}
    </div>
  );
}

/**
 * 牌組名雙行呈現：繁中在上、Limitless 英文原名小字在下。
 *
 * 英文一定要留著，不是排版裝飾——玩家拿它去 Limitless 對牌表，而 `toDeckNameTC()`
 * 翻不出來時（新寶可夢還沒進 pokemon-names.json）它就是唯一的顯示內容。
 */
function DeckName({ name, curated = false }: { name: string; curated?: boolean }) {
  const tc = toDeckNameTC(name);
  // 「附攻略」接在英文原名那一行後面：安靜的文字標記，不另佔一行、也不做成藥丸。
  // 它在展開鈕裡面，所以只能是文字，不能是另一個連結。
  const note = curated ? <span className="whitespace-nowrap">・附攻略</span> : null;
  if (!tc)
    return (
      <span className="flex min-w-0 flex-col items-start leading-tight">
        <span>{name}</span>
        {note && <span className="text-xs font-normal text-guide-ink-muted">{note}</span>}
      </span>
    );
  return (
    <span className="flex min-w-0 flex-col items-start leading-tight">
      <span>{tc}</span>
      <span className="text-xs font-normal text-guide-ink-muted">
        {name}
        {note}
      </span>
    </span>
  );
}

function ExpandedList({ deck }: { deck: MetaDeck }) {
  if (!deck.cards) return null;
  return (
    <div id={`deck-cards-${deck.rank}`} className="bg-guide-bg-panel px-4 py-4">
      {/*
        用 guide token 而非 text-slate-500：slate-500 沒有深色對應值，踩在深色的
        --guide-bg-panel（#0e1120）上只有 3.94:1，低於 12px 文字的 4.5:1。
        --guide-ink-muted 本來就分模式給值（淺 slate-600／深 #94a3b8），兩邊都過。
      */}
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-guide-ink-muted">
        {/* 桌面版表格已顯示這些欄位，手機版被隱藏，改在展開區補顯示 */}
        <span className="font-semibold text-guide-ink md:hidden">
          Wilson 下界 {pct(deck.wilsonLowerBoundPct)}・使用率 {pct(deck.sharePct)}・
          {deck.games.toLocaleString()} 場（{deck.record}）
        </span>
        {/* 淺色 hover 往深走（往亮走白字會掉到 2.62:1）；深色底是近白，再往白走看不出變化，改成冰藍 accent */}
        {deck.curatedId && (
          <Link
            to="/decks/$deckId"
            params={{ deckId: deck.curatedId }}
            className="inline-flex min-h-11 items-center rounded-full bg-guide-ink px-4 text-xs font-semibold text-guide-on-ink transition-colors hover:bg-guide-ink-deep dark:hover:bg-guide-accent"
          >
            查看完整攻略 →
          </Link>
        )}
        <span>
          建議牌表（取自該牌組近期最佳賽事獲勝紀錄）
          {deck.listSource && (
            <>
              ・
              <a
                href={deck.listSource}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-guide-ink"
              >
                查看賽事原牌表
              </a>
            </>
          )}
        </span>
      </div>
      <Decklist cards={deck.cards.map(({ id, count }) => ({ id, count }))} />
      <DeckQrPanel deckName={deck.name} />
      {deck.cardUsage && deck.cardUsage.length > 0 && deck.listsSampled && (
        <div className="mt-4">
          <CardUsagePanel usage={deck.cardUsage} listsSampled={deck.listsSampled} />
        </div>
      )}
    </div>
  );
}

export function MetaRanking({ decks }: { decks: MetaDeck[] }) {
  const { search, patch } = useDecksSearch();
  /*
   * Tier 改成多選（原本是單選＋一顆「全部」）。同一頁下方的精選攻略本來就是多選，
   * 兩個長得一樣的篩選卻有不同語意是使用者最容易踩的那種坑。空集合＝全部，
   * 不需要「全部」那顆按鈕——按掉最後一個選取就自然回到全部。
   */
  const tiers = parseSet<MetaTier>(search.tier, META_TIER_ORDER);
  const commitQuery = useCallback((q: string | undefined) => patch({ q }), [patch]);
  const [query, setQuery] = useDebouncedSearchParam(search.q, commitQuery);
  // Set 支援多列同時展開＋一鍵全展開（power user 並排比較牌表），取代原本單一展開。
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  // 使用率條的尺標上界：取本批最大使用率，讓熱度差（可達 ~29 倍）撐滿條寬。
  const maxShare = Math.max(...decks.map((d) => d.sharePct), 0.01);

  const availableTiers = META_TIER_ORDER.filter((t) => decks.some((d) => d.tier === t));
  const toggleTier = (t: MetaTier) => patch(toggleInParam("tier", META_TIER_ORDER, t));

  // Tier 與搜尋算在同一個 visibleDecks 裡，展開全部與 aria-live 計數才不會各說各話
  const visibleDecks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return decks.filter((d) => {
      if (tiers.size && !tiers.has(d.tier)) return false;
      if (!q) return true;
      // 也比對繁中名：這是繁中站，玩家想找的是「密勒頓」而不是 Miraidon。
      // 兩份中文都比對：`toDeckNameTC()` 逐字翻上游牌組名（沒攻略的牌組也有中文可搜），
      // 策展名則是攻略頁的概念名，未必逐字相同（「Mega Lucario ex Lucario」翻出來是
      // 「Mega路卡利歐ex 路卡利歐」，策展名只叫「Mega路卡利歐ex」）。
      const curated = d.curatedId ? (getDeck(d.curatedId)?.name ?? "") : "";
      const tc = toDeckNameTC(d.name) ?? "";
      return `${d.name} ${tc} ${curated}`.toLowerCase().includes(q);
    });
  }, [decks, search.tier, query]); // eslint-disable-line react-hooks/exhaustive-deps -- tiers 由 search.tier 導出
  const expandableRanks = visibleDecks.filter((d) => d.cards).map((d) => d.rank);
  const allExpanded =
    expandableRanks.length > 0 && expandableRanks.every((r) => expandedRows.has(r));

  const toggleRow = (rank: number) =>
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rank)) next.delete(rank);
      else next.add(rank);
      return next;
    });
  const toggleAll = () => setExpandedRows(allExpanded ? new Set() : new Set(expandableRanks));

  return (
    <div>
      {/*
        搜尋框的三個樣式決定與 CuratedDecks 那個完全相同，是量出來的：邊框 guide-ink
        （5.5:1，WCAG 1.4.11）、placeholder slate-500（4.76:1）、**不要加
        focus:outline-none**。要改先回去讀 CuratedDecks 裡的完整說明。

        label 寫「排行榜」而非「牌組」：這頁有兩個搜尋框（另一個在下方精選攻略區），
        標籤是唯一能讓人知道自己在搜哪一份清單的線索。
      */}
      <div className="mb-3">
        <label htmlFor="meta-search" className="text-xs font-semibold text-guide-ink">
          搜尋排行榜
        </label>
        <input
          id="meta-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="中英文牌組名，如「密勒頓」或 Miraidon"
          className="mt-1 block min-h-11 w-full rounded-lg border border-guide-field bg-guide-surface px-3 text-sm text-guide-ink-body placeholder:text-slate-500 dark:placeholder:text-slate-400 sm:max-w-sm"
        />
      </div>

      {/* 控制列：Tier 篩選（多選）＋ 展開全部。次要輔助控制，min-h-9 密集但仍可觸控。 */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {/*
          role="group" 只包 Tier 按鈕，不含「展開全部」——後者不是篩選條件，
          放進來會讓螢幕報讀者聽到「依 Tier 篩選，展開全部」。內層自己是 flex，
          外層仍是同一個 flex 容器，所以底下那顆按鈕的 ml-auto 照樣推到最右。
        */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="依 Tier 篩選排行榜（可複選）"
        >
          <span className="mr-1 text-xs font-medium text-guide-ink-muted">Tier</span>
          {availableTiers.map((t) => (
            <Chip key={t} active={tiers.has(t)} onClick={() => toggleTier(t)}>
              {t}
            </Chip>
          ))}
          {(tiers.size > 0 || query.trim() !== "") && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                patch({ q: undefined, tier: undefined });
              }}
              className="min-h-9 rounded-full px-3 text-sm font-medium text-guide-ink-deep underline transition-colors hover:text-guide-ink"
            >
              清除篩選
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={toggleAll}
          disabled={expandableRanks.length === 0}
          className="ml-auto min-h-9 rounded-full border border-guide-tint bg-guide-surface px-3.5 text-sm font-medium text-guide-ink transition-colors hover:border-guide-accent disabled:cursor-not-allowed disabled:opacity-40"
        >
          {allExpanded ? "收合全部" : "展開全部"}
        </button>
      </div>
      {/* 篩選結果宣告給螢幕報讀者（Sam persona：狀態變化要被 announce） */}
      <p className="sr-only" aria-live="polite">
        顯示 {visibleDecks.length} / {decks.length} 套牌組
        {tiers.size ? `（Tier ${[...tiers].join("、")}）` : ""}
        {query.trim() ? `（搜尋「${query.trim()}」）` : ""}
      </p>

      {visibleDecks.length === 0 ? (
        // 沒有這段的話 0 結果會渲染成一張只剩表頭的表，看起來像壞掉而不是「沒找到」
        <p className="rounded-xl border border-dashed border-guide-tint bg-guide-surface/60 p-8 text-center text-sm text-guide-ink-muted">
          排行榜裡沒有符合的牌組。Top {decks.length} 只收錄上榜牌組，冷門牌組不會出現在這裡。
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-guide-tint bg-guide-surface">
          <table className="w-full text-sm tabular-nums md:min-w-[640px]">
            <thead>
              <tr className="border-b border-guide-tint bg-guide-bg-highlight text-left text-guide-ink-muted">
                <th
                  scope="col"
                  className="px-2 py-2.5 font-medium whitespace-nowrap text-xs md:px-3"
                  title="名次；旁邊是與上次更新相比的變化"
                >
                  #
                </th>
                <th scope="col" className="px-2 py-2.5 font-medium text-xs md:px-3">
                  Tier
                </th>
                <th scope="col" className="px-2 py-2.5 font-medium text-xs md:px-3">
                  牌組
                </th>
                <th
                  scope="col"
                  className="hidden px-3 py-2.5 text-right font-medium text-xs md:table-cell"
                  title="Wilson score 95% 信賴下界"
                >
                  Wilson 下界
                </th>
                <th scope="col" className="px-2 py-2.5 text-right font-medium text-xs md:px-3">
                  勝率
                </th>
                <th
                  scope="col"
                  className="hidden px-3 py-2.5 text-right font-medium text-xs md:table-cell"
                >
                  使用率
                </th>
                <th
                  scope="col"
                  className="hidden px-3 py-2.5 text-right font-medium text-xs md:table-cell"
                >
                  場數 (W-L-T)
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleDecks.map((d) => {
                const isExpanded = expandedRows.has(d.rank);
                const expandable = !!d.cards;
                return (
                  <Fragment key={d.rank}>
                    <tr
                      className={`border-b border-guide-bg transition-colors duration-150 hover:bg-guide-bg-highlight/80 last:border-0 ${
                        d.tier === "S" ? "bg-guide-bg-highlight/90" : ""
                      }`}
                    >
                      <td className="px-2 py-2 whitespace-nowrap md:px-3">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-semibold text-guide-ink">{d.rank}</span>
                          <RankChangeBadge deck={d} />
                        </span>
                      </td>
                      <td className="px-2 py-2 md:px-3">
                        <TierBadge tier={d.tier} />
                      </td>
                      <td className="px-2 py-2 font-semibold text-guide-ink-body md:px-3">
                        {expandable ? (
                          <button
                            type="button"
                            onClick={() => toggleRow(d.rank)}
                            aria-expanded={isExpanded}
                            aria-controls={`deck-cards-${d.rank}`}
                            // min-h-11：手機上這是本頁主要互動，原本只有 20px 高
                            className="flex min-h-11 w-full cursor-pointer items-center gap-2 text-left text-guide-ink-body transition-colors hover:text-guide-ink"
                          >
                            <DeckName name={d.name} curated={!!d.curatedId} />
                            <ChevronDown
                              aria-hidden="true"
                              strokeWidth={1.5}
                              className={`h-4 w-4 shrink-0 text-guide-ink-muted transition-transform duration-150 ${
                                isExpanded ? "rotate-180" : ""
                              }`}
                            />
                          </button>
                        ) : (
                          <DeckName name={d.name} curated={!!d.curatedId} />
                        )}
                      </td>
                      <td className="hidden px-3 py-2 md:table-cell">
                        <div className="ml-auto flex w-24 flex-col items-end">
                          <span className="font-semibold text-guide-ink-body">
                            {pct(d.wilsonLowerBoundPct)}
                          </span>
                          <StatBar value={d.wilsonLowerBoundPct} min={45} max={55} marker={50} />
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right text-guide-ink-muted md:px-3">
                        {pct(d.winratePct)}
                      </td>
                      <td className="hidden px-3 py-2 md:table-cell">
                        <div className="ml-auto flex w-20 flex-col items-end">
                          <span className="text-guide-ink-muted">{pct(d.sharePct)}</span>
                          <StatBar value={d.sharePct} min={0} max={maxShare} tone="neutral" />
                        </div>
                      </td>
                      {/* 與左邊「勝率」欄同一個 token，別再各自寫一套 slate 色階 */}
                      <td className="hidden px-3 py-2 text-right whitespace-nowrap text-guide-ink-muted md:table-cell">
                        {d.games.toLocaleString()} ({d.record})
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="border-b border-guide-bg last:border-0">
                        <td colSpan={7} className="p-0">
                          <ExpandedList deck={d} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
