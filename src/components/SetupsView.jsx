/**
 * Setups — Coils | Gap-Ups in Downtrends | Market Movers.
 *
 * Coils: Sector agrees (CROSSING/PULLBACK) on top, then every other coil
 * sorted by 12-1 momentum. Market Movers: coils that broke out,
 * watchlist movers, and stock-specific 5%+ moves with what coincided; the
 * other scanners (volume, 52W, streak, upper circuit) are tags on those rows.
 */

import { useCallback, useEffect, useMemo, useState, Fragment } from "react";
import {
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { PremiumOverlay } from "./Premium.jsx";
import { useAuth } from "../auth.jsx";
import UpdateBanner from "./UpdateBanner.jsx";
import { CoilBar, HeadCell, MultiSelect, TvCopyButton, WhyRow, useTableSort } from "./ui.jsx";
import { BookmarkButton } from "../watchlist.jsx";
import { C } from "../theme.js";
import { num, pct } from "../format.js";
import { EVIDENCE_WINDOW, STAT_STRIPS } from "../evidence.js";
import { getCarryIntraday, getGapFade, getScanners } from "../api.js";
import { MarketMovers } from "./ScannersView.jsx";
import GapFadeView from "./GapFadeView.jsx";

const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const FREE_PREVIEW = 3;
const COL_SPAN = 15;

const TABLE_SX = {
  "& .MuiTableCell-stickyHeader, & .MuiTableCell-head": {
    bgcolor: "#0e0f12",
    fontFamily: MONO,
    fontSize: 11,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    py: 1.4,
  },
};

const TREND_STYLE = {
  "↑↑": { color: C.good, label: "Accelerating" },
  "↑": { color: C.good, label: "Growing" },
  "→": { color: "#c4a46a", label: "Flat" },
  "↓": { color: C.bad, label: "Declining" },
  "?": { color: C.muted, label: "No data" },
};

const TAG = {
  agree: {
    label: "Sector agrees",
    color: C.good,
    tip: "This stock's sector is waking up or resting after a verified volume surge — the strongest coil group in the 3-year test.",
  },
  momentum: {
    label: "Strong momentum",
    color: C.good,
    tip: "Up 26%+ over the past year, skipping the last month (top third of coils). Aug 2024 – Nov 2026: +2.0% vs the market at 40 sessions, against +0.8% for the bottom third; both halves agree. Names trading ₹113 cr+ a day did not show it (+0.6%).",
  },
  cluster: {
    label: "Sector cluster",
    color: C.accent,
    tip: "Three or more other coils in the same industry today. Aug 2024 – Nov 2026: +2.5% vs the market at 40 sessions (56% beat it); with strong momentum too, +4.0% (61%). Both halves agree.",
  },
  tight: {
    label: "Tight range",
    color: C.accent,
    tip: "20-day high-to-low range of 10% or less. Among strong-momentum coils, Aug 2024 – Nov 2026: +2.5% vs the market at 40 sessions (55% beat it), against +1.5% for the widest third. With 92%+ of the 52-week high and RSI 52+ as well: +3.5% (62%).",
  },
  nearHigh: {
    label: "Near 52w high",
    color: C.accent,
    tip: "At 92% or more of the 52-week high. Among strong-momentum coils, Aug 2024 – Nov 2026: +2.7% vs the market at 40 sessions (56% beat it), against +1.9% for those at 85–92%.",
  },
  results: {
    label: "Results due",
    color: C.warn,
    tip: "Board meeting for results within 10 sessions (NSE calendar). Coils this close to results moved more both ways: Aug 2024 – Sep 2026, 16% ended 10%+ ahead of the market at 20 sessions and 11% ended 10%+ behind, against 10% and 7% with no results near. Not a recommendation.",
  },
};

// attic/coil_traits.py: top third of 12-1 momentum across coil days; 3+ other coils in the industry.
const MOMENTUM_MIN = 0.26;
const CLUSTER_MIN = 3;
// attic/coil_momentum.py: splits that held in both halves within strong-momentum coils.
const TIGHT_MAX = 0.10;
const NEAR_HIGH_MIN = 0.92;
// attic/coil_results.py: wider moves both ways within 10 sessions of results.
const RESULTS_WITHIN = 10;

function SourceTag({ type, label }) {
  const t = TAG[type];
  if (!t) return null;
  return (
    <Tooltip title={t.tip} placement="top" arrow>
      <Box
        component="span"
        sx={{
          px: 0.7,
          py: 0.12,
          borderRadius: 1,
          bgcolor: `${t.color}14`,
          border: `1px solid ${t.color}33`,
          color: t.color,
          fontFamily: MONO,
          fontSize: 9.5,
          fontWeight: 600,
          cursor: "help",
          whiteSpace: "nowrap",
        }}
      >
        {label || t.label}
      </Box>
    </Tooltip>
  );
}

function EarningsCell({ trend }) {
  const t = trend || "?";
  const s = TREND_STYLE[t] || TREND_STYLE["?"];
  return (
    <Tooltip title={s.label} placement="top" arrow>
      <Box
        component="span"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          minWidth: 26,
          px: 0.65,
          py: 0.15,
          borderRadius: 1,
          bgcolor: `${s.color}14`,
          border: `1px solid ${s.color}33`,
          fontFamily: MONO,
          fontSize: 12,
          color: s.color,
          fontWeight: 600,
          cursor: "help",
        }}
      >
        {t}
      </Box>
    </Tooltip>
  );
}

function DividerRow({ label, count, color }) {
  return (
    <TableRow>
      <TableCell
        colSpan={COL_SPAN}
        sx={{
          py: 0.75,
          px: 2,
          bgcolor: "#0c0d10",
          borderBottom: `1px solid ${C.line}`,
          borderTop: `1px solid ${C.line}`,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
          <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: color }} />
          <Typography
            sx={{
              fontFamily: MONO,
              fontSize: 10,
              letterSpacing: "0.12em",
              fontWeight: 700,
              color,
              textTransform: "uppercase",
            }}
          >
            {label}
          </Typography>
          <Box
            component="span"
            sx={{
              px: 0.6,
              py: 0.1,
              borderRadius: 0.75,
              bgcolor: `${color}14`,
              border: `1px solid ${color}30`,
              fontFamily: MONO,
              fontSize: 9.5,
              fontWeight: 600,
              color,
            }}
          >
            {count}
          </Box>
        </Box>
      </TableCell>
    </TableRow>
  );
}

// NSE cash session, Mon–Fri 09:15–15:30 IST.
function marketOpenNow() {
  const ist = new Date(Date.now() + (5.5 * 60 + new Date().getTimezoneOffset()) * 60000);
  const day = ist.getDay();
  const mins = ist.getHours() * 60 + ist.getMinutes();
  return day >= 1 && day <= 5 && mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
}

const SCAN_POLL_MS = 5 * 60 * 1000;
const GAP_POLL_MS = 30 * 1000;

// 08:59–09:35 IST on weekdays: pre-open through the end of the gap window.
function gapWindowNow() {
  const ist = new Date(Date.now() + (5.5 * 60 + new Date().getTimezoneOffset()) * 60000);
  const day = ist.getDay();
  const mins = ist.getHours() * 60 + ist.getMinutes();
  return day >= 1 && day <= 5 && mins >= 8 * 60 + 59 && mins <= 9 * 60 + 35;
}

const TOP_TABS = [
  { id: "coils", label: "Coils" },
  { id: "gap_fade", label: "Gap-Ups in Downtrends", live: true },
  { id: "market_movers", label: "Market Movers", live: true },
];

export default function SetupsView({
  buys,
  rest,
  status,
  onOpenSector,
  onOpenStock,
}) {
  const { isPremium } = useAuth();
  const [topTab, setTopTab] = useState(() => (gapWindowNow() ? "gap_fade" : "coils"));
  const [gapData, setGapData] = useState(null);
  const [gapErr, setGapErr] = useState(null);

  const loadGap = useCallback(async () => {
    try {
      setGapData(await getGapFade());
      setGapErr(null);
    } catch (e) {
      setGapErr(e?.message || "Could not load pre-open data");
    }
  }, []);

  useEffect(() => {
    loadGap();
    const id = setInterval(() => {
      if (gapWindowNow()) loadGap();
    }, GAP_POLL_MS);
    return () => clearInterval(id);
  }, [loadGap]);
  const [q, setQ] = useState("");
  const [sectorPick, setSectorPick] = useState([]);

  // Lazy-load market scanner data
  const [scanData, setScanData] = useState(null);
  const [intradayData, setIntradayData] = useState(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanLoaded, setScanLoaded] = useState(false);

  const loadScanners = useCallback(async () => {
    if (scanBusy) return;
    setScanBusy(true);
    try {
      const [scanners, intraday] = await Promise.all([
        getScanners(),
        getCarryIntraday(),
      ]);
      setScanData(scanners);
      setIntradayData(intraday);
      setScanLoaded(true);
    } catch {
      // silent — scanner data is supplementary
    } finally {
      setScanBusy(false);
    }
  }, [scanBusy]);

  // Load scanner data on first non-coils tab click, then poll while market is open
  useEffect(() => {
    if (topTab === "coils") return;
    if (!scanLoaded) loadScanners();
  }, [topTab, scanLoaded]);

  useEffect(() => {
    if (topTab === "coils" || !scanLoaded) return;
    const id = setInterval(loadScanners, SCAN_POLL_MS);
    return () => clearInterval(id);
  }, [topTab, scanLoaded]);

  const isMarketTab = topTab !== "coils";

  const sort = useTableSort({
    key: null,
    dir: "asc",
    dirFor: (k) =>
      k === "symbol" || k === "sector" ? "asc" : "desc",
  });

  // Sector agrees on top; every other coil underneath.
  const { merged, nAgree, nOther } = useMemo(() => {
    const bySymbol = new Map();
    for (const r of buys) {
      bySymbol.set(r.symbol, { ...r, _agree: true, _section: "agree" });
    }
    for (const r of rest) {
      if (bySymbol.has(r.symbol)) {
        const existing = bySymbol.get(r.symbol);
        if (r.mom12_1 != null) existing.mom12_1 = r.mom12_1;
        if (r.episode_days != null) existing.episode_days = r.episode_days;
        if (r.episode_new != null) existing.episode_new = r.episode_new;
      } else {
        bySymbol.set(r.symbol, { ...r, _agree: false, _section: "other" });
      }
    }
    const all = Array.from(bySymbol.values());
    // Cluster counts use today's coils only; Sector-agrees rows can be from an earlier session.
    const setupsCurrent = !(status?.stale || []).includes("setups");
    const today = all.filter((r) => r._section === "other" || setupsCurrent);
    const perSector = new Map();
    for (const r of today) perSector.set(r.sector, (perSector.get(r.sector) || 0) + 1);
    for (const r of all) {
      r._momentum = r.mom12_1 != null && r.mom12_1 >= MOMENTUM_MIN;
      r._cluster = today.includes(r) && (perSector.get(r.sector) || 0) - 1 >= CLUSTER_MIN;
      r._tight = r.range20 != null && r.range20 <= TIGHT_MAX;
      r._nearHigh = r.pos_hi != null && r.pos_hi >= NEAR_HIGH_MIN;
    }
    return {
      merged: all,
      nAgree: all.filter((r) => r._agree).length,
      nOther: all.filter((r) => !r._agree).length,
    };
  }, [buys, rest, status]);

  // Filter
  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = merged.filter((r) => {
      if (sectorPick.length && !sectorPick.includes(r.sector)) return false;
      if (!query) return true;
      return (
        (r.symbol || "").toLowerCase().includes(query) ||
        (r.sector || "").toLowerCase().includes(query)
      );
    });

    // When sorting is active, sort flat; otherwise keep section grouping
    if (sort.key) return sort.apply(filtered);

    // Default: Sector agrees first, then 12-1 momentum, strongest first.
    const order = { agree: 0, other: 1 };
    return filtered.sort(
      (a, b) =>
        (order[a._section] ?? 9) - (order[b._section] ?? 9) ||
        (b.mom12_1 ?? -99) - (a.mom12_1 ?? -99),
    );
  }, [merged, q, sectorPick, sort.key, sort.dir]);

  const sectorOptions = useMemo(
    () => [...new Set(merged.map((r) => r.sector).filter(Boolean))].sort(),
    [merged],
  );

  const previewRows = isPremium ? shown : shown.slice(0, FREE_PREVIEW);
  const filtering = q.trim() || sectorPick.length;

  const setupsStale = (status?.stale || []).includes("setups");
  const session = status?.as_of || status?.session || "Latest EOD";

  const baseStrip = STAT_STRIPS.setups;

  // Split shown rows into sections for divider rows (only when not custom-sorted)
  const agreeRows = previewRows.filter((r) => r._section === "agree");
  const otherRows = previewRows.filter((r) => r._section === "other");
  const useSections = !sort.key;

  const circuitRows = intradayData?.latest || [];
  const scanCounts = useMemo(() => {
    if (!scanData) return {};
    const movers = new Set(
      ["big_movers", "unusual_volume", "breakouts_52w", "momentum_streaks"]
        .flatMap((k) => (scanData[k] || []).map((r) => r.symbol)),
    );
    for (const r of circuitRows) if (r.symbol) movers.add(r.symbol);
    return { market_movers: movers.size };
  }, [scanData, circuitRows]);
  const tabCounts = { ...scanCounts, gap_fade: gapData ? (gapData.rows || []).length : undefined };

  const live = marketOpenNow();

  return (
    <Box sx={{ pb: 6 }}>
      <UpdateBanner asOf={status?.as_of} />

      {/* ─── Top-level tab bar ─── */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          gap: 0.75,
          mb: 2.5,
        }}
      >
        {TOP_TABS.map((t) => {
          const active = topTab === t.id;
          const count = t.id === "coils"
            ? merged.length
            : tabCounts[t.id];
          const showDot = t.live && live;
          return (
            <Box
              key={t.id}
              role="button"
              tabIndex={0}
              onClick={() => setTopTab(t.id)}
              onKeyDown={(e) => e.key === "Enter" && setTopTab(t.id)}
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.85,
                px: 1.5,
                py: 0.75,
                borderRadius: 1.5,
                cursor: "pointer",
                bgcolor: active ? "rgba(238,234,227,0.1)" : "#15161b",
                border: `1px solid ${active ? "rgba(238,234,227,0.22)" : C.line}`,
                color: active ? C.text : C.muted,
                transition: "all 0.15s ease",
                "&:hover": { color: C.text, borderColor: "rgba(238,234,227,0.2)" },
              }}
            >
              {showDot && (
                <Box
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    bgcolor: C.good,
                    flexShrink: 0,
                    boxShadow: "0 0 4px rgba(125,186,150,0.5)",
                  }}
                />
              )}
              <Typography sx={{ fontSize: 12.75, fontWeight: active ? 600 : 500 }}>
                {t.label}
              </Typography>
              {count != null && (
                <Box
                  component="span"
                  sx={{
                    px: 0.65,
                    py: "1px",
                    borderRadius: 0.75,
                    bgcolor: active ? "rgba(142,180,196,0.18)" : "rgba(255,255,255,0.04)",
                    fontFamily: MONO,
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: active ? C.accent : C.muted,
                  }}
                >
                  {count}
                </Box>
              )}
            </Box>
          );
        })}
      </Box>

      {topTab === "gap_fade" && (
        <GapFadeView data={gapData} error={gapErr} onOpenStock={onOpenStock} />
      )}

      {/* ─── Market scanner tabs ─── */}
      {isMarketTab && topTab !== "gap_fade" && (
        scanBusy && !scanLoaded ? (
          <Box
            sx={{
              p: 6,
              borderRadius: 3,
              bgcolor: "#15161b",
              border: `1px solid ${C.line}`,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 1.5,
            }}
          >
            <CircularProgress size={24} sx={{ color: C.accent }} />
            <Typography sx={{ fontFamily: MONO, fontSize: 12.5, color: C.muted }}>
              Loading market scanners…
            </Typography>
          </Box>
        ) : topTab === "market_movers" ? (
          <MarketMovers
            data={scanData}
            circuitRows={circuitRows}
            onOpenStock={onOpenStock}
          />
        ) : null
      )}

      {/* ─── Coils tab content ─── */}
      {topTab === "coils" && <>

      {/* ─── Page header ─── */}
      <Box
        sx={{
          bgcolor: "#15161b",
          border: `1px solid ${C.line}`,
          borderRadius: 2.5,
          p: { xs: 2, sm: 2.5 },
          mb: 2,
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", lg: "row" },
            alignItems: { xs: "flex-start", lg: "center" },
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.4 }}>
              <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: C.good }} />
              <Typography
                sx={{
                  fontFamily: MONO,
                  fontSize: 10,
                  letterSpacing: "0.16em",
                  color: C.accent,
                  textTransform: "uppercase",
                }}
              >
                POST-MARKET COIL SHORTLIST · {session} (20:30 IST)
              </Typography>
            </Box>
            <Typography
              variant="h1"
              sx={{
                fontSize: { xs: 20, sm: 23 },
                fontWeight: 600,
                letterSpacing: "-0.025em",
                color: C.text,
                lineHeight: 1.2,
              }}
            >
              Coil Watchlist
            </Typography>
            <Typography sx={{ fontSize: 13, color: C.muted, mt: 0.35, maxWidth: 680 }}>
              Stocks passing all seven coil filters. Sector-agrees names sit in
              a verified sector surge or pullback — the strongest group in the
              3-year test. Other coils are the same filters without that sector
              confirmation.
            </Typography>
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, flexShrink: 0 }}>
            {previewRows.length > 0 && (
              <TvCopyButton symbols={previewRows.map((r) => r.symbol)} />
            )}
          </Box>
        </Box>

        {/* Telemetry bar */}
        <Box
          sx={{
            mt: 1.75,
            pt: 1.5,
            borderTop: `1px solid ${C.line}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 2,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: { xs: 1.5, sm: 3 } }}>
            <TelemetryItem
              label="Sector agrees"
              value={nAgree}
              color={nAgree > 0 ? C.good : C.muted}
            />
            <TelemetryItem
              label="Other coils"
              value={nOther}
              color={C.muted}
            />
            <TelemetryItem
              label="Coil pool"
              value={status?.n_coil ?? merged.length}
              color={C.text}
            />
          </Box>

          {baseStrip && (
            <Tooltip title={baseStrip.tip} placement="top" arrow enterDelay={200}>
              <Box
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 1.5,
                  px: 1.25,
                  py: 0.35,
                  borderRadius: 1.25,
                  bgcolor: "#0e0f12",
                  border: `1px solid ${C.line}`,
                  cursor: "help",
                }}
              >
                {baseStrip.stats.map((s) => (
                  <Box key={s.label} sx={{ display: "flex", alignItems: "baseline", gap: 0.5 }}>
                    <Typography sx={{ fontFamily: MONO, fontSize: 12, fontWeight: 600, color: C.good }}>
                      {s.value}
                    </Typography>
                    <Typography sx={{ fontSize: 11, color: C.muted }}>{s.label}</Typography>
                  </Box>
                ))}
                <Typography sx={{ fontFamily: MONO, fontSize: 10, color: C.muted, opacity: 0.75 }}>
                  · {baseStrip.window || EVIDENCE_WINDOW}
                </Typography>
              </Box>
            </Tooltip>
          )}
        </Box>
      </Box>

      {/* Stale banner */}
      {setupsStale && status?.dates?.setups && (
        <Box
          sx={{
            mb: 1.5,
            px: 2,
            py: 0.85,
            borderRadius: 1.5,
            border: "1px solid rgba(196,164,106,0.22)",
            bgcolor: "rgba(196,164,106,0.05)",
          }}
        >
          <Typography sx={{ fontSize: 12, color: C.muted }}>
            {buys.length > 0 ? (
              <>
                No sector agreed in the latest session — sector-agrees rows are from{" "}
                <Box component="span" sx={{ fontFamily: MONO, color: C.text }}>
                  {status.dates.setups}
                </Box>
                . Other coils are current.
              </>
            ) : (
              <>
                No coil has Sector agrees support since{" "}
                <Box component="span" sx={{ fontFamily: MONO, color: C.text }}>
                  {new Date(`${status.dates.setups}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </Box>
                .
              </>
            )}
          </Typography>
        </Box>
      )}

      {/* ─── Filter bar ─── */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 1.5,
          mb: 1.5,
        }}
      >
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
          <MultiSelect
            label="Sector"
            options={sectorOptions}
            selected={sectorPick}
            onChange={setSectorPick}
            width={260}
          />
          <TextField
            size="small"
            placeholder="Symbol or sector…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            sx={{
              width: { xs: "100%", sm: 200 },
              "& .MuiOutlinedInput-root": {
                bgcolor: "#0e0f12",
                borderRadius: 1.5,
              },
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" sx={{ color: C.muted }} />
                </InputAdornment>
              ),
            }}
          />
          {filtering && (
            <>
              <Typography sx={{ fontFamily: MONO, fontSize: 12, color: C.muted }}>
                {shown.length} of {merged.length}
              </Typography>
              <Button
                size="small"
                onClick={() => { setQ(""); setSectorPick([]); }}
                sx={{ textTransform: "none", color: C.accent, fontWeight: 500, fontSize: 12 }}
              >
                Clear
              </Button>
            </>
          )}
        </Box>
      </Box>

      {/* ─── Unified table ─── */}
      <PremiumOverlay
        previewCount={FREE_PREVIEW}
        totalCount={merged.length}
        feature="Full coil watchlist"
      >
        {merged.length === 0 ? (
          <Box
            sx={{
              p: 4,
              borderRadius: 2.5,
              bgcolor: "#15161b",
              border: `1px solid ${C.line}`,
              textAlign: "center",
            }}
          >
            <Typography sx={{ fontSize: 13.75, color: C.muted, lineHeight: 1.6, maxWidth: 560, mx: "auto" }}>
              No stocks are coiling today — the seven filters found nothing
              that is near its highs, on dry volume, in a tight range, with
              money quietly coming in.
            </Typography>
          </Box>
        ) : (
          <Box
            sx={{
              bgcolor: "#15161b",
              border: `1px solid ${C.line}`,
              borderRadius: 2.5,
              overflow: "hidden",
            }}
          >
            <TableContainer sx={{ overflowX: "auto" }}>
              <Table stickyHeader sx={{ minWidth: 1020, ...TABLE_SX }}>
                <TableHead>
                  <TableRow>
                    <HeadCell label="" sx={{ width: 34, p: 0 }} />
                    <HeadCell label="Symbol" sort={sort} sortKey="symbol" />
                    <HeadCell label="Source" help="Which list this stock qualifies for" />
                    <HeadCell
                      label="Coiled"
                      help="Sessions since this base first cleared all seven filters. Gaps of up to three sessions do not restart the count, so a base that wobbles for a day keeps its real age. 'New' means it genuinely started today."
                      align="right"
                      sort={sort}
                      sortKey="episode_days"
                    />
                    <HeadCell label="Sector" sort={sort} sortKey="sector" />
                    <HeadCell
                      label="Earnings"
                      help="Trajectory of year-on-year profit growth across recent quarters."
                      align="center"
                      sort={sort}
                      sortKey="earnings_trend"
                    />
                    <HeadCell k="adj" align="right" sort={sort} />
                    <HeadCell
                      label="Tightness"
                      help="0–100 description of how tight the base is (volume, range, money flow, delivery, age). It did not predict which coils beat the market."
                      sx={{ minWidth: 120 }}
                      sort={sort}
                      sortKey="coil"
                    />
                    <HeadCell k="pos_hi" align="right" sort={sort} />
                    <HeadCell k="to_trigger" align="right" sort={sort} />
                    <HeadCell k="rsi" align="right" sort={sort} />
                    <HeadCell k="vol_ratio" align="right" sort={sort} />
                    <HeadCell k="range20" align="right" sort={sort} />
                    <HeadCell k="cmf" align="right" sort={sort} />
                    <HeadCell
                      label="12m mom"
                      help="Return over twelve months ending one month ago. Shown for context; it is not used to cut or rank this list."
                      align="right"
                      sort={sort}
                      sortKey="mom12_1"
                    />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {useSections ? (
                    <>
                      {agreeRows.length > 0 && (
                        <>
                          <DividerRow
                            label="Sector agrees"
                            count={nAgree}
                            color={C.good}
                          />
                          {agreeRows.map((r) => (
                            <StockRow
                              key={r.symbol}
                              r={r}
                              onOpenSector={onOpenSector}
                              onOpenStock={onOpenStock}
                            />
                          ))}
                        </>
                      )}
                      {otherRows.length > 0 && (
                        <>
                          <DividerRow
                            label="Other coils"
                            count={nOther}
                            color={C.muted}
                          />
                          {otherRows.map((r) => (
                            <StockRow
                              key={r.symbol}
                              r={r}
                              onOpenSector={onOpenSector}
                              onOpenStock={onOpenStock}
                            />
                          ))}
                        </>
                      )}
                    </>
                  ) : (
                    previewRows.map((r) => (
                      <StockRow
                        key={r.symbol}
                        r={r}
                        onOpenSector={onOpenSector}
                        onOpenStock={onOpenStock}
                      />
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        )}
      </PremiumOverlay>

      </>}
    </Box>
  );
}

function TelemetryItem({ label, value, color }) {
  return (
    <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.75 }}>
      <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: C.muted }}>
        {label.toUpperCase()}:
      </Typography>
      <Typography
        sx={{ fontFamily: MONO, fontSize: 13.5, fontWeight: 600, color }}
      >
        {value}
      </Typography>
    </Box>
  );
}

function StockRow({ r, onOpenSector, onOpenStock }) {
  const accentColor = r._agree ? C.good : C.muted;

  return (
    <Fragment>
      <TableRow
        hover
        sx={{
          "& td:first-of-type": { boxShadow: `inset 2px 0 0 ${accentColor}` },
          "&:hover": { bgcolor: "rgba(255,255,255,0.025) !important" },
        }}
      >
        <TableCell sx={{ py: 0, px: 0.5, width: 34 }}>
          <BookmarkButton symbol={r.symbol} />
        </TableCell>
        <TableCell
          onClick={() => onOpenStock?.(r.symbol)}
          sx={{
            fontFamily: MONO,
            fontSize: 13,
            fontWeight: 600,
            color: C.text,
            cursor: onOpenStock ? "pointer" : "default",
            "&:hover": onOpenStock ? { color: C.accent } : {},
          }}
        >
          {r.symbol}
        </TableCell>
        <TableCell sx={{ py: 0.75 }}>
          <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
            {r._agree && <SourceTag type="agree" />}
            {r._momentum && <SourceTag type="momentum" />}
            {r._cluster && <SourceTag type="cluster" />}
            {r._tight && <SourceTag type="tight" />}
            {r._nearHigh && <SourceTag type="nearHigh" />}
            {r.results_in != null && r.results_in <= RESULTS_WITHIN && (
              <SourceTag
                type="results"
                label={r.results_in === 0 ? "Results today" : `Results in ${r.results_in}d`}
              />
            )}
            {r.shape_confirmed && (
              <Tooltip
                title="Every shape check passed on this sector: the crossing came from quiet and the red days traded lighter."
                placement="top"
                arrow
              >
                <Box
                  component="span"
                  sx={{
                    px: 0.6,
                    py: 0.1,
                    borderRadius: 1,
                    bgcolor: "rgba(125,186,150,0.14)",
                    border: "1px solid rgba(125,186,150,0.32)",
                    color: C.good,
                    fontFamily: MONO,
                    fontSize: 9,
                    fontWeight: 600,
                    cursor: "help",
                  }}
                >
                  Shape ✓
                </Box>
              </Tooltip>
            )}
          </Box>
        </TableCell>
        <TableCell align="right" className="num" sx={{ fontFamily: MONO, fontSize: 12.5 }}>
          {r.episode_new ? (
            <Box
              component="span"
              sx={{
                px: 0.75,
                py: 0.15,
                borderRadius: 1,
                bgcolor: "rgba(142,180,196,0.15)",
                border: "1px solid rgba(142,180,196,0.32)",
                fontFamily: MONO,
                fontSize: 10,
                fontWeight: 600,
                color: C.accent,
              }}
            >
              NEW
            </Box>
          ) : r.episode_days != null || r.coil_days != null ? (
            `${r.episode_days ?? r.coil_days}d`
          ) : (
            "—"
          )}
        </TableCell>
        <TableCell
          onClick={() => onOpenSector?.(r.sector)}
          sx={{
            maxWidth: 200,
            fontSize: 12.5,
            color: C.muted,
            cursor: onOpenSector ? "pointer" : "default",
            "&:hover": onOpenSector ? { color: C.accent } : {},
          }}
        >
          {r.sector}
        </TableCell>
        <TableCell align="center">
          <EarningsCell trend={r.earnings_trend} />
        </TableCell>
        <TableCell align="right" className="num" sx={{ fontFamily: MONO, fontSize: 12.5 }}>
          {num(r.adj, 2)}
        </TableCell>
        <TableCell>
          <CoilBar value={r.coil} />
        </TableCell>
        <TableCell align="right" className="num" sx={{ fontFamily: MONO, fontSize: 12.5 }}>
          {pct(r.pos_hi, 1)}
        </TableCell>
        <TableCell
          align="right"
          className="num"
          sx={{
            fontFamily: MONO,
            fontSize: 12.5,
            color: r.to_trigger <= 3 ? C.good : C.text,
            fontWeight: r.to_trigger <= 3 ? 600 : 400,
          }}
        >
          {pct(r.to_trigger, 1)}
        </TableCell>
        <TableCell align="right" className="num" sx={{ fontFamily: MONO, fontSize: 12.5 }}>
          {num(r.rsi, 1)}
        </TableCell>
        <TableCell align="right" className="num" sx={{ fontFamily: MONO, fontSize: 12.5 }}>
          {num(r.vol_ratio)}
        </TableCell>
        <TableCell align="right" className="num" sx={{ fontFamily: MONO, fontSize: 12.5 }}>
          {pct(r.range20, 1)}
        </TableCell>
        <TableCell
          align="right"
          className="num"
          sx={{
            fontFamily: MONO,
            fontSize: 12.5,
            color: r.cmf > 0 ? C.good : r.cmf < 0 ? C.bad : C.muted,
          }}
        >
          {num(r.cmf)}
        </TableCell>
        <TableCell
          align="right"
          className="num"
          sx={{
            fontFamily: MONO,
            fontSize: 12.5,
            color: r.mom12_1 != null ? C.good : C.muted,
            fontWeight: r.mom12_1 != null ? 600 : 400,
          }}
        >
          {r.mom12_1 != null ? pct(r.mom12_1, 0) : "—"}
        </TableCell>
      </TableRow>
      {r.why && <WhyRow cols={COL_SPAN}>{r.why}</WhyRow>}
    </Fragment>
  );
}
