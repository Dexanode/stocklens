import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserProvider, Contract, JsonRpcProvider } from "ethers";
import "@rainbow-me/rainbowkit/styles.css";
import {
  ConnectButton,
  getDefaultConfig,
  RainbowKitProvider,
} from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAccount, WagmiProvider } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import "@fontsource/onest/400.css";
import "@fontsource/onest/500.css";
import "@fontsource/onest/600.css";
import "@fontsource/onest/700.css";
import "@fontsource/geist/400.css";
import "@fontsource/geist/500.css";
import "@fontsource/geist/600.css";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "./index.css";
import "./b20.css";
import "./market-layout.css";
import "./redesign.css";
import { TerminalShell } from "./terminal-shell.jsx";
import { timeX } from "./visual.jsx";
import { resolveShareId } from "./thesis-share.js";
import { guardedWalletProvider, walletIsOnBaseSepolia } from "./wallet-network.js";
import { navFreshness } from "./market-freshness.js";
import { thesisNavOutcome, thesisDrawdownAlert } from "./thesis-nav.js";
import { dataQualityScore, retainLoadedHistory } from "./data-quality.js";
import { legacyProofScore } from "./legacy-proof-score.js";
import { proofChangeBps, displayProofChange } from "./proof-change.js";
import { isDisplayedChange } from "./daily-change.js";
import { addSharedThesis } from "./restore-thesis.js";
import { buildChartSeries } from "./chart-series.js";
import { paperPosition, paperPlanIsValid } from "./paper-validation.js";

const walletConnectProjectId = String(import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || "").trim();
const wagmiConfig = getDefaultConfig({
  appName: "StockLens",
  appDescription: "Onchain research terminal for tokenized stock experiments.",
  appUrl: "https://stocklens-black-six.vercel.app",
  appIcon: "https://stocklens-black-six.vercel.app/favicon.svg?v=animated1",
  projectId: import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || "00000000000000000000000000000001",
  chains: [baseSepolia],
  ssr: false,
});
const queryClient = new QueryClient();

// Explicit mapping avoids presenting an unrelated company's logo for new B20 symbols.
const logoTickers = new Set(["AAPL", "AMZN", "GOOGL", "INTC", "META", "MSFT", "MSTR", "NVDA", "TSLA", "COIN", "HOOD"]);
const companyDomains = { ANTc: "anthropic.com", CRCLc: "circle.com", SNDKc: "sandisk.com", SPCXc: "spacex.com" };
function AssetIcon({ symbol }) {
  const [failed, setFailed] = useState(false);
  const ticker = symbol.endsWith("c") ? symbol.slice(0, -1) : "";
  useEffect(() => setFailed(false), [symbol]);
  const logoUrl = companyDomains[symbol]
    ? `https://www.google.com/s2/favicons?domain=${companyDomains[symbol]}&sz=128`
    : logoTickers.has(ticker) ? `https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/${ticker}.png` : null;
  const showLogo = logoUrl && !failed;
  return <span className="asset-icon" data-symbol={symbol} aria-hidden="true">
    {showLogo ? <img src={logoUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : symbol.slice(0, 1)}
  </span>;
}

const assets = {
  AAPLc: {
    name: "Apple",
    sector: "Tokenized equity / B20",
    price: "$184.20",
    change: "+2.84%",
    tone: "blue",
    risk: "Moderate",
    score: 74,
    volume: "$18.4M",
    time: "2 min ago",
    bull: "Clean momentum with strong liquidity.",
    bear: "Signal is concentrated in one trend.",
    color: "#2457ff",
    points:
      "4,55 52,42 100,49 148,28 196,39 244,25 292,34 340,18 388,30 436,22 484,35 532,13 580,22 628,8 676,17 724,4",
  },
  METAc: {
    name: "Meta",
    sector: "Tokenized equity / B20",
    price: "$212.64",
    change: "+5.12%",
    tone: "cyan",
    risk: "Elevated",
    score: 62,
    volume: "$12.8M",
    time: "4 min ago",
    bull: "Upside expands with crypto volume.",
    bear: "Highly sensitive to market beta.",
    color: "#00b8c8",
    points:
      "4,64 52,51 100,56 148,38 196,49 244,28 292,39 340,22 388,42 436,29 484,33 532,18 580,26 628,12 676,27 724,8",
  },
  TSLAc: {
    name: "Tesla",
    sector: "Tokenized equity / B20",
    price: "$248.71",
    change: "-1.08%",
    tone: "coral",
    risk: "High",
    score: 48,
    volume: "$9.7M",
    time: "7 min ago",
    bull: "A smaller position keeps the thesis measurable.",
    bear: "Choppy trend with elevated volatility.",
    color: "#ff6b52",
    points:
      "4,22 52,30 100,18 148,43 196,28 244,52 292,40 340,62 388,48 436,54 484,44 532,68 580,56 628,72 676,62 724,78",
  },
  NVDAc: {
    name: "NVIDIA",
    sector: "Tokenized equity / B20",
    price: "$138.91",
    change: "+3.41%",
    tone: "violet",
    risk: "Moderate",
    score: 81,
    volume: "$22.1M",
    time: "1 min ago",
    bull: "Momentum and score are aligned.",
    bear: "A strong score is not a return guarantee.",
    color: "#7959f5",
    points:
      "4,50 52,44 100,54 148,36 196,42 244,28 292,39 340,22 388,30 436,16 484,25 532,12 580,20 628,6 676,15 724,4",
  },
};

const safeDemoAssets = Object.fromEntries(Object.entries(assets).map(([symbol, item]) => [symbol, {
  ...item,
  price: "—",
  change: "—",
  risk: "Unknown",
  score: null,
  volume: "NAV unavailable",
  time: "Waiting for API",
  points: "",
  candles: [],
  navHistory: [],
  dataQuality: { nav: false, history: false, change: false },
}]));

const briefs = {
  AAPLc:
    "Momentum is positive, but the signal is concentrated in one clean trend. Watch liquidity before treating the move as conviction.",
  METAc:
    "B20 token identity is verified on Base mainnet. Treat the reference value as a market signal, not a guaranteed fill price.",
  TSLAc:
    "The trend is choppy and the risk lens is elevated. A smaller position keeps the experiment measurable while the thesis develops.",
  NVDAc:
    "The strongest demo signal in this watchlist: momentum and score are aligned. Still, a strong score is not a guarantee of future returns.",
};

const BASE_SEPOLIA = "0x14a34";
const BASE_SEPOLIA_PARAMS = {
  chainId: BASE_SEPOLIA,
  chainName: "Base Sepolia",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://sepolia.base.org"],
  blockExplorerUrls: ["https://sepolia.basescan.org"],
};
const REGISTRY_ADDRESS = "0xA54A6c46Fc5c5D0f0Fca952f3445c35ad8e6dD1C";
const USDC_ADDRESS = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const USDC_ABI = ["function balanceOf(address owner) view returns (uint256)", "function decimals() view returns (uint8)"];
const REGISTRY_ABI = [
  "function recordThesis(string symbol,uint256 priceCents,int256 changeBps,uint8 riskScore) returns (uint256)",
  "function thesisCount() view returns (uint256)",
  "function getThesis(uint256 thesisId) view returns (tuple(address researcher,string symbol,uint256 priceCents,int256 changeBps,uint8 riskScore,uint256 timestamp))",
  "event ThesisRecorded(uint256 indexed thesisId,address indexed researcher,string symbol,uint256 priceCents,int256 changeBps,uint8 riskScore)",
];

function chartPointsForRange(points, range) {
  if (!points) return "";
  const presets = {
    "1W": { scale: 0.72, offset: 13 },
    "1M": { scale: 1, offset: 0 },
    "3M": { scale: 0.9, offset: 5 },
    "1Y": { scale: 1.16, offset: -7 },
  };
  const preset = presets[range] || presets["1M"];
  return points
    .split(" ")
    .map((point, index) => {
      const [x, rawY] = point.split(",").map(Number);
      const wave =
        range === "3M"
          ? (index % 3) * 2
          : range === "1Y"
            ? ((index % 4) - 1) * 2
            : 0;
      const y = Math.max(
        5,
        Math.min(84, rawY * preset.scale + preset.offset + wave),
      );
      return `${x},${y.toFixed(1)}`;
    })
    .join(" ");
}

function numericPrice(value) {
  const parsed = Number(String(value ?? "").replace(/[$,]/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function SharedThesisPage({ thesis, marketAssets, marketClock, onExit, onAdd }) {
  const [copyStatus, setCopyStatus] = useState("");
  const { current, change, sourceLabel } = thesisNavOutcome(thesis, marketAssets[thesis.symbol], marketClock);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyStatus("Link copied");
    } catch {
      setCopyStatus("Copy the link from your browser address bar.");
    }
  }
  return (
    <div className="shared-thesis-page sl-app">
      <header className="shared-thesis-topbar"><a className="shared-thesis-brand" href="/">STOCK<span>LENS</span></a><span>SHARED RESEARCH / PAPER ONLY</span></header>
      <main className="shared-thesis-main">
        <div className="kicker"><span>PUBLIC THESIS</span> / {thesis.symbol}</div>
        <div className="shared-thesis-heading"><div><h1>{thesis.title}</h1><p>{thesis.symbol} · {thesis.assetName || "Tokenized equity"} · Base B20</p></div><span className={`workspace-status ${(thesis.status || "OPEN").toLowerCase()}`}>{thesis.status || "OPEN"}</span></div>
        <div className="shared-thesis-grid">
          <section className="shared-thesis-card shared-thesis-note"><span>THESIS</span><p>{thesis.note}</p><div className="shared-thesis-meta"><span>CREATED <b>{new Date(thesis.createdAt).toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" })}</b></span><span>MODEL <b>{thesis.source || "StockLens baseline"}</b></span></div></section>
          <section className="shared-thesis-card"><span>OUTCOME SINCE ENTRY / REFERENCE NAV</span><strong className={change === null ? "" : change >= 0 ? "up" : "down"}>{change === null ? "NAV PENDING" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}</strong><div className="shared-thesis-metrics"><span>ENTRY <b>{thesis.entryPrice || "—"}</b></span><span>LATEST REFERENCE <b>{current ? formatUSD(current) : "—"}</b></span><span>RECORDED SCORE <b>{thesis.score ?? "—"}/100</b></span><span>CONVICTION <b>{thesis.conviction ?? "—"}/5</b></span><span>TARGET <b>{thesis.target === null || thesis.target === undefined ? "—" : `${thesis.target}%`}</b></span><span>REVIEWED <b>{(thesis.lastReviewedAt || thesis.reviewedAt) ? new Date(thesis.lastReviewedAt || thesis.reviewedAt).toLocaleDateString([], { day: "2-digit", month: "short" }) : "Not yet"}</b></span></div><small>{sourceLabel}. Entry NAV source time was not recorded.</small></section>
        </div>
        <div className="shared-thesis-proof"><span>DATA CONTEXT</span><b>B20 NAV / BASE MAINNET 8453</b><b>PAPER REGISTRY / BASE SEPOLIA 84532</b><small>Shared snapshot. Recorded scores may use older methods and are not an asset-risk rating. This page does not execute trades, custody funds, or provide financial advice.</small></div>
        <div className="shared-thesis-actions"><button type="button" onClick={copyLink}>COPY LINK ↗</button><button type="button" onClick={onAdd}>ADD TO ACTIVE RESEARCH</button><button type="button" onClick={onExit}>OPEN STOCKLENS TERMINAL ↗</button><span role="status">{copyStatus}</span></div>
        <p>Adding a shared thesis saves it in this browser. Server editing requires the original edit token.</p>
      </main>
    </div>
  );
}

function candlesForRange(candles = [], range) {
  const days = { "1W": 7, "1M": 30, "3M": 90, "1Y": 365 };
  const cutoff = Date.now() - days[range] * 864e5;
  return candles.filter(candle => candle.timestamp >= cutoff);
}

function candlesFromHistory(history = []) {
  const rows = history.filter((row) => Number.isFinite(Number(row?.price)) && Number.isFinite(Number(row?.timestamp))).sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
  const buckets = new Map();
  for (const row of rows) {
    const price = Number(row.price);
    if (price <= 0) continue;
    const day = Math.floor(row.timestamp / 864e5);
    const candle = buckets.get(day);
    if (candle) {
      candle.snapshotCount += 1;
      candle.high = Math.max(candle.high, price);
      candle.low = Math.min(candle.low, price);
      candle.close = price;
      candle.timestamp = Number(row.timestamp);
    } else {
      buckets.set(day, { timestamp: Number(row.timestamp), open: price, high: price, low: price, close: price, snapshotCount: 1 });
    }
  }
  return [...buckets.values()];
}

function changeTone(value) {
  return String(value || "").trim().startsWith("+") ? "up" : String(value || "").trim().startsWith("-") ? "down" : "neutral-change";
}

function formatUSD(value) {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(number) : "—";
}

function formatUnits(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString("en-US", { maximumFractionDigits: 6 }) : "—";
}

function hasNav(item) {
  const price = Number(String(item?.price || "").replace(/[$,]/g, ""));
  return item?.dataQuality?.nav === true || (Number.isFinite(price) && price > 0);
}

function hasHistory(item) {
  return Array.isArray(item?.navHistory) && item.navHistory.length >= 3;
}

function isTrending(item) {
  const change = Number.parseFloat(String(item?.change || "").replace("%", ""));
  return (Number.isFinite(change) && Math.abs(change) >= 1) || Number(item?.score || 0) >= 75;
}

// Identity of a thesis for duplicate detection. Round 2 keyed this on an
// exact (symbol, title, note, conviction) match, but the two live INTCc
// records slip past it: conviction is in the key yet never rendered in the
// workspace item, and a note can differ in invisible whitespace or
// punctuation while reading identically on screen. So identity is
// symbol + title + a NEAR-identical note, compared after normalizing
// case, whitespace and trailing punctuation — conviction is deliberately
// not part of it. A re-save at a different conviction is the same thesis.
function normThesisText(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").replace(/[.,;:!?]+$/, "").trim();
}
function normThesisTitle(value) {
  return normThesisText(value).replace(/( \(copy\))+$/, "").trim();
}
function thesisNotesNearIdentical(a, b) {
  const x = normThesisText(a), y = normThesisText(b);
  if (x === y) return true;
  const shorter = x.length <= y.length ? x : y;
  const longer = x.length <= y.length ? y : x;
  // One note is the other plus a short tail (truncated re-save, extra clause).
  if (longer.startsWith(shorter) && longer.length - shorter.length <= 40) return true;
  // Same opening, similar length (invisible whitespace/punctuation drift).
  return x.slice(0, 100) === y.slice(0, 100) && Math.abs(x.length - y.length) <= 40;
}
function sameThesis(a, b) {
  return (a?.symbol || "") === (b?.symbol || "")
    && normThesisTitle(a?.title) === normThesisTitle(b?.title)
    && thesisNotesNearIdentical(a?.note, b?.note);
}

function chartRangeLabels(range) {
  return {
    "1W": ["7D AGO", "3D AGO", "NOW"],
    "1M": ["30D AGO", "15D AGO", "NOW"],
    "3M": ["90D AGO", "45D AGO", "NOW"],
    "1Y": ["1Y AGO", "6M AGO", "NOW"],
  }[range] || ["START", "MID", "NOW"];
}

function chartTimeX(timestamp, range) {
  const days = { "1W": 7, "1M": 30, "3M": 90, "1Y": 365 };
  const duration = (days[range] || 30) * 864e5;
  return 4 + 720 * Math.max(0, Math.min(1, (Number(timestamp) - (Date.now() - duration)) / duration));
}

function pointsFromSnapshots(history = [], range) {
  const days = { "1W": 7, "1M": 30, "3M": 90, "1Y": 365 };
  const cutoff = Date.now() - (days[range] || 30) * 864e5;
  const rows = history.filter((row) => Number(row.timestamp) >= cutoff && Number.isFinite(Number(row.price)) && Number(row.price) > 0).sort((a, b) => Number(a.timestamp) - Number(b.timestamp)).slice(-260);
  // Two observations only create a misleading straight-line/V-shape.
  // Wait for a third point before presenting a trend as a chart.
  if (rows.length < 3) return "";
  const values = rows.map((row) => Number(row.price)).filter(Number.isFinite);
  if (values.length < 2) return "";
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = Math.max((high - low) * 0.1, high * 0.001, 0.01);
  const bottom = low - padding;
  const scale = high + padding - bottom;
  // X positions span the observed data (first..last snapshot), not the full
  // nominal range window — NAV history only covers recent days, so the old
  // full-window mapping squished every point into a strip at the right edge.
  const start = Number(rows[0].timestamp);
  const end = Number(rows.at(-1).timestamp);
  return rows.map((row) => `${timeX(row.timestamp, start, end).toFixed(1)},${90 - ((Number(row.price) - bottom) / scale) * 90}`).join(" ");
}

function CandleChart({ candles, color, range }) {
  const low = Math.min(...candles.map((candle) => candle.low));
  const high = Math.max(...candles.map((candle) => candle.high));
  const padding = Math.max((high - low) * 0.1, high * 0.001, 0.01);
  const bottom = low - padding;
  const scale = high + padding - bottom;
  const y = (value) => 90 - ((value - bottom) / scale) * 90;
  return (
    <g>
      {candles.map((candle, index) => {
        const x = Math.max(8, Math.min(720, chartTimeX(candle.timestamp, range)));
        const openY = y(candle.open);
        const closeY = y(candle.close);
        const top = Math.min(openY, closeY);
        const height = Math.max(1.5, Math.abs(openY - closeY));
        const positive = candle.close >= candle.open;
        const candleColor = positive ? color : "#ff6b52";
        return (
          <g key={`${candle.timestamp}-${index}`}>
            <line
              x1={x}
              x2={x}
              y1={y(candle.high)}
              y2={y(candle.low)}
              stroke={candleColor}
              strokeWidth="1.4"
            />
            <rect
              x={x - 3.2}
              y={top}
              width="6.4"
              height={height}
              fill={positive ? candleColor : "transparent"}
              stroke={candleColor}
              strokeWidth="1.2"
            />
          </g>
        );
      })}
    </g>
  );
}

function SnapshotChart({ color }) {
  return (
    <g>
      <line x1="4" x2="724" y1="46" y2="46" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <circle cx="724" cy="46" r="4" fill={color} />
    </g>
  );
}

function StockLensLogo({ compact = false }) {
  return (
    <span
      className={`brand-lockup ${compact ? "compact" : ""}`}
      aria-label="StockLens"
    >
      <img className="brand-logo brand-logo-light" src="/brand-icon-light.svg?v=animated1" alt="" />
      <img className="brand-logo brand-logo-dark" src="/brand-icon-dark.svg?v=animated1" alt="" />
      <span className="brand-wordmark">
        <b>STOCK</b>LENS
      </span>
    </span>
  );
}

function WalletConnectButton({ className = "wallet-button" }) {
  if (!/^[a-z0-9]{32}$/i.test(walletConnectProjectId)) {
    return <button className={className} type="button" disabled title="WalletConnect project ID is not configured">Wallet modal unavailable</button>;
  }
  return (
    <ConnectButton.Custom>
      {({ account, chain, openAccountModal, openChainModal, openConnectModal, mounted }) => {
        const ready = mounted;
        const connected = ready && account && chain;
        if (!ready) return <button className={className} aria-hidden="true" />;
        if (!connected) {
          return (
            <button className={className} onClick={openConnectModal}>
              Connect wallet <b>↗</b>
            </button>
          );
        }
        return (
          <button
            className={className}
            onClick={chain.unsupported ? openChainModal : openAccountModal}
          >
            {chain.unsupported ? "Wrong network" : account.displayName} <b>↗</b>
          </button>
        );
      }}
    </ConnectButton.Custom>
  );
}

function App() {
  const [theme, setTheme] = useState(() => {
    try { return window.localStorage.getItem("stocklens-theme") || "light"; } catch { return "light"; }
  });
  const [complianceAccepted, setComplianceAccepted] = useState(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem("stocklens-compliance-v2") || "null");
      return stored?.accepted === true && stored?.country && stored.country !== "US";
    } catch {
      return false;
    }
  });
  const [complianceCountry, setComplianceCountry] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem("stocklens-compliance-v2") || "null")?.country || ""; } catch { return ""; }
  });
  const [complianceConfirmed, setComplianceConfirmed] = useState(false);
  const [complianceError, setComplianceError] = useState("");
  const [selected, setSelected] = useState("AAPLc");
  const [marketSearch, setMarketSearch] = useState("");
  const [marketFilter, setMarketFilter] = useState("all");
  const [marketSort, setMarketSort] = useState("score");
  const [range, setRange] = useState("1M");
  const [chartType, setChartType] = useState("area");
  const [budget, setBudget] = useState(1000);
  const [budgetMode, setBudgetMode] = useState("manual");
  const [usdcBalance, setUsdcBalance] = useState(null);
  // idle = no wallet yet · loading = reading · ready = balance known ·
  // unavailable = wallet connected but the balance could not be read.
  // The Buy card must never say "connect a wallet" while a wallet is
  // connected — that contradiction came from reading the balance only
  // through window.ethereum, which a WalletConnect session does not have.
  const [usdcBalanceState, setUsdcBalanceState] = useState("idle");
  const [isSimulating, setIsSimulating] = useState(false);
  const [wallet, setWallet] = useState("");
  const [portfolio, setPortfolio] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("stocklens-paper-portfolio-v1") || "[]");
      return Array.isArray(saved) ? saved.filter((item) => item && typeof item.symbol === "string" && Number.isFinite(Number(item.units)) && Number.isFinite(Number(item.notional))) : [];
    } catch { return []; }
  });
  const [notice, setNotice] = useState("");
  const [txHash, setTxHash] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [marketAssets, setMarketAssets] = useState(safeDemoAssets);
  const [riskBriefs, setRiskBriefs] = useState(briefs);
  const [riskInsights, setRiskInsights] = useState({});
  const [dataMode, setDataMode] = useState("DEMO DATA");
  const [marketClock, setMarketClock] = useState(Date.now());
  const [riskLoading, setRiskLoading] = useState(false);
  const [aiDetailsOpen, setAiDetailsOpen] = useState(false);
  const [portfolioPlan, setPortfolioPlan] = useState(null);
  const [portfolioPreview, setPortfolioPreview] = useState(false);
  const [portfolioAgentLoading, setPortfolioAgentLoading] = useState(false);
  const [portfolioAgentError, setPortfolioAgentError] = useState("");
  const [expandedRebalance, setExpandedRebalance] = useState(null);
  const [screen, setScreen] = useState("markets");
  const [agentApplied, setAgentApplied] = useState(false);
  const [agentMorphing, setAgentMorphing] = useState(false);
  const [applyingPlan, setApplyingPlan] = useState(false);
  const [bookFlash, setBookFlash] = useState(false);
  const [portfolioUndo, setPortfolioUndo] = useState(null);
  const [shareLink, setShareLink] = useState(null);
  const [thesisHistory, setThesisHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [judgeStep, setJudgeStep] = useState(0);
  const [judgeRunning, setJudgeRunning] = useState(false);
  const [sharedThesis, setSharedThesis] = useState(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get("thesis");
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [sharedThesisId] = useState(() => new URLSearchParams(window.location.search).get("thesisId"));
  const [sharedThesisLoading, setSharedThesisLoading] = useState(() => Boolean(new URLSearchParams(window.location.search).get("thesisId")));
  const [thesisWorkspace, setThesisWorkspace] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem("stocklens-thesis-workspace-v1") || "[]"); } catch { return []; }
  });
  // Two saved theses are the same thesis when symbol, title and note are
  // near-identical (sameThesis). The workspace itself is never rewritten
  // (the stored records live in the user's browser and in the Blob store,
  // and there is no DELETE endpoint by design); the UI shows each unique
  // thesis once instead. Newest-first list: keep the earliest-created
  // record of each near-identical set, so the scan runs oldest-first.
  const visibleThesisWorkspace = useMemo(() => {
    const kept = [];
    for (let index = thesisWorkspace.length - 1; index >= 0; index -= 1) {
      const item = thesisWorkspace[index];
      if (!kept.some((other) => sameThesis(item, other))) kept.unshift(item);
    }
    return kept;
  }, [thesisWorkspace]);
  // Guards a double-click / double-submit from minting two identical
  // theses before state updates. Self-healing timestamp: a stuck guard
  // can never block saves for more than 10s.
  const thesisSavingRef = useRef(0);
  const [thesisTitle, setThesisTitle] = useState("");
  const [thesisNote, setThesisNote] = useState("");
  const [thesisConviction, setThesisConviction] = useState(3);
  const [followUps, setFollowUps] = useState({});
  const [followUpLoading, setFollowUpLoading] = useState({});
  const [thesisEvents, setThesisEvents] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem("stocklens-thesis-events-v1") || "[]"); } catch { return []; }
  });
  const [dismissedAlerts, setDismissedAlerts] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem("stocklens-thesis-alerts-v1") || "{}"); } catch { return {}; }
  });
  const { address, connector, chainId } = useAccount();
  const asset = marketAssets[selected];
  const assetNavStatus = navFreshness(asset, marketClock);
  const assetHistoryAvailable = Array.isArray(asset.navHistory) && asset.navHistory.filter(row => Number.isFinite(Number(row?.price)) && Number(row.price) > 0).length >= 3;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = theme === "dark" ? "#141413" : "#f7f7f5";
    try { window.localStorage.setItem("stocklens-theme", theme); } catch { /* theme persistence is optional */ }
  }, [theme]);
  const filteredMarketAssets = useMemo(() => {
    const query = marketSearch.trim().toLowerCase();
    return Object.entries(marketAssets).filter(([symbol, item]) => {
      const matchesQuery = !query || `${symbol} ${item.name} ${item.sector}`.toLowerCase().includes(query);
      const change = Number.parseFloat(String(item.change).replace("%", ""));
      const matchesFilter = marketFilter === "all" || (marketFilter === "nav" && hasNav(item)) || (marketFilter === "trending" && isTrending(item));
      return matchesQuery && matchesFilter;
    }).sort(([, left], [, right]) => {
      if (marketSort === "price") return Number(String(right.price).replace(/[$,]/g, "")) - Number(String(left.price).replace(/[$,]/g, ""));
      if (marketSort === "supply") return Number(right.totalSupply || 0) - Number(left.totalSupply || 0);
      if (marketSort === "risk") return ({ High: 4, Elevated: 3, Moderate: 2, Lower: 1 }[right.risk] || 0) - ({ High: 4, Elevated: 3, Moderate: 2, Lower: 1 }[left.risk] || 0);
      if (marketSort === "updated") return String(right.navUpdatedAt || "").localeCompare(String(left.navUpdatedAt || ""));
      return Number(right.score || 0) - Number(left.score || 0);
    });
  }, [marketAssets, marketSearch, marketFilter, marketSort]);
  const [roundFeed, setRoundFeed] = useState(null);
  const [preferRounds, setPreferRounds] = useState(true);
  const canReadRounds = hasNav(asset) && Boolean(asset.navUpdatedAt);
  useEffect(() => {
    if (!canReadRounds || !preferRounds) return;
    const controller = new AbortController();
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(`/api/nav-history?source=chainlink&symbol=${encodeURIComponent(selected)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("NAV feed unavailable");
        const payload = await response.json();
        if (payload.symbol !== selected || !Array.isArray(payload.rows) || payload.rows.length < 3) {
          throw new Error("Missing NAV history");
        }
        if (!controller.signal.aborted) setRoundFeed(payload);
      } catch {
        if (!controller.signal.aborted) setRoundFeed({ symbol: selected, rows: [] });
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 300000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [selected, canReadRounds, preferRounds]);
  const feed = canReadRounds && roundFeed?.symbol === selected ? roundFeed : null;
  const usingRounds = preferRounds && Boolean(feed?.rows.length);
  const chartHistory = usingRounds ? feed.rows : asset.navHistory;
  const chartSeries = useMemo(
    () => buildChartSeries(chartHistory, range, marketClock),
    [chartHistory, range, marketClock],
  );
  const chartPoints = chartSeries.points;
  const chartCandles = useMemo(
    () => !usingRounds && asset.candles.length
      ? candlesForRange(asset.candles, range)
      : candlesFromHistory(chartSeries.rows),
    [asset.candles, usingRounds, chartSeries],
  );
  const chartHistoryMeta = useMemo(() => {
    const snapshots = chartSeries.rows;
    const candleMode = chartType === "candles";
    const timeZone = candleMode ? "UTC" : undefined;
    const latest = snapshots.at(-1);
    const first = snapshots[0];
    const coverageDays = first && latest ? Math.max(0, Math.round((Number(latest.timestamp) - Number(first.timestamp)) / 864e5)) : 0;
    return {
      count: snapshots.length,
      period: [first, latest].filter(Boolean).map(row => new Date(Number(row.timestamp)).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone })).filter((date, index, dates) => dates.indexOf(date) === index).join(" – "),
      coverageDays,
      latest: latest?.timestamp ? new Date(Number(latest.timestamp)).toLocaleString([], { dateStyle: "medium", timeStyle: "short", timeZone }) + (candleMode ? " UTC" : " (local)") : "Awaiting first observation",
    };
  }, [chartSeries, chartType]);
  const chartLabels = chartRangeLabels(range);
  const chartYLabels = useMemo(() => {
    const values = chartSeries.rows.map(row => row.price);
    if (!values.length) return [];
    const source = values;
    const low = Math.min(...source);
    const high = Math.max(...source);
    const padding = Math.max((high - low) * 0.1, high * 0.001, 0.01);
    const top = high + padding;
    const bottom = low - padding;
    return [0, 1, 2, 3].map((index) => formatUSD(top - ((top - bottom) * index) / 3));
  }, [chartSeries]);
  const matchingInsight = riskInsights[selected]?.navStatus === assetNavStatus ? riskInsights[selected] : null;
  const insight = matchingInsight || {
    confidence: 35,
    score: asset.score,
    risk: asset.risk,
    source: "Local baseline",
    fallback: true,
    bull: asset.bull,
    bear: asset.bear,
    catalysts: [
      "Momentum is the primary signal.",
      "Liquidity supports a measured paper position.",
    ],
    risks: [asset.bear, "Model output can lag sudden market changes."],
    portfolioRationale:
      "Keep the position sized to the quality of the signal and review it against the rest of the portfolio.",
  };
  const displayedScore = dataQualityScore(asset, marketClock);
  const displayedRisk = "Not assessed";
  const modelLabel = riskLoading ? "MODEL / THINKING…" : matchingInsight ? (insight.fallback ? "MODEL / RULES-BASED" : `MODEL / ${insight.source || "AI"}`) : "MODEL / BASELINE";
  const scoreBasis = "NAV availability · recent timestamp · history observations · comparison change / 25 points each";
  const allocation = useMemo(() => {
    const price = Number(String(asset.price).replace(/[$,]/g, ""));
    return Number.isFinite(price) && price > 0 ? budget / price : 0;
  }, [asset, budget]);
  const portfolioMetrics = useMemo(() => {
    const rows = portfolio.map((item) => {
      const current = Number(String(marketAssets[item.symbol]?.price || "").replace(/[$,]/g, ""));
      const value = Number.isFinite(current) ? item.units * current : item.notional;
      const pnl = value - Number(item.notional || 0);
      return { ...item, currentValue: value, pnl };
    });
    return { rows, total: rows.reduce((sum, item) => sum + item.currentValue, 0), pnl: rows.reduce((sum, item) => sum + item.pnl, 0) };
  }, [portfolio, marketAssets]);
  const rebalanceRows = useMemo(() => {
    if (!portfolioPlan?.allocations) return [];
    const current = new Map(portfolioMetrics.rows.map((item) => [item.symbol, item.currentValue]));
    return portfolioPlan.allocations.map((target) => {
      const currentPercent = portfolioMetrics.total > 0 ? (Number(current.get(target.symbol) || 0) / portfolioMetrics.total) * 100 : 0;
      const targetValue = Number(budget) * Number(target.targetPercent || 0) / 100;
      const currentValue = Number(current.get(target.symbol) || 0);
      const delta = Number(target.targetPercent || 0) - currentPercent;
      const deltaValue = targetValue - currentValue;
      return { ...target, currentPercent, targetValue, currentValue, delta, deltaValue, action: delta > 0.5 ? "ADD" : delta < -0.5 ? "REDUCE" : "HOLD" };
    });
  }, [portfolioPlan, portfolioMetrics, budget]);
  const targetPortfolio = useMemo(() => {
    if (!portfolioPlan?.allocations?.length) return [];
    return portfolioPlan.allocations.filter((item) => Number(item.targetPercent) > 0).map((item) => {
      const market = marketAssets[item.symbol];
      const price = Number(String(market?.price || "").replace(/[$,]/g, ""));
      const notional = Math.round(Number(budget) * Number(item.targetPercent) / 100 * 100) / 100;
      const validPrice = market?.dataQuality?.nav !== false && Number.isFinite(price) && price > 0;
      return { symbol: item.symbol, units: validPrice ? Number((notional / price).toFixed(8)) : 0, notional, entryPrice: validPrice ? price : null };
    });
  }, [portfolioPlan, marketAssets, budget]);
  const previewRows = useMemo(() => {
    if (!portfolioPlan?.allocations?.length) return [];
    const current = new Map(portfolioMetrics.rows.map((item) => [item.symbol, item.currentValue]));
    const targets = new Map(targetPortfolio.map((item) => [item.symbol, item.notional]));
    return rebalanceRows.map((item) => {
      const currentValue = Number(current.get(item.symbol) || 0);
      const targetValue = Number(targets.get(item.symbol) || 0);
      const deltaValue = targetValue - currentValue;
      return { ...item, currentValue, targetValue, deltaValue, action: deltaValue > 0.5 ? "ADD" : deltaValue < -0.5 ? "REDUCE" : "HOLD" };
    });
  }, [portfolioPlan, portfolioMetrics, rebalanceRows, targetPortfolio]);
  const largestMove = previewRows.reduce((best, row) => !best || Math.abs(row.deltaValue) > Math.abs(best.deltaValue) ? row : best, null);

  useEffect(() => {
    try { window.localStorage.setItem("stocklens-paper-portfolio-v1", JSON.stringify(portfolio)); } catch { setNotice("Paper portfolio could not be saved in this browser."); }
  }, [portfolio]);

  useEffect(() => {
    setAgentApplied(false);
    setAgentMorphing(false);
    setApplyingPlan(false);
  }, [portfolioPlan]);

  useEffect(() => {
    setWallet(address || "");
    if (address) {
      // Wagmi is configured with Base Sepolia only, but say so only when
      // the connected chain actually is Base Sepolia — never claim a
      // network the wallet has not confirmed.
      setNotice(chainId === 84532
        ? "Wallet connected on Base Sepolia. Ready for an onchain proof."
        : "Wallet connected. Switch to Base Sepolia for onchain proofs.");
    }
  }, [address, chainId]);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let lastHistoryRequest = 0;
    function refreshMarket() {
      if (inFlight || document.hidden) return;
      inFlight = true;
      setMarketClock(Date.now());
      fetch("/api/market", { cache: "no-store" })
      .then((result) =>
        result.ok
          ? result.json()
          : Promise.reject(new Error("market_unavailable")),
      )
      .then((payload) => {
        if (!active) return;
        if (Object.keys(payload.data || {}).length) {
          const now = Date.now();
          let stored = {};
          try { stored = JSON.parse(window.localStorage.getItem("stocklens-nav-history-v1") || "{}"); } catch { stored = {}; }
          const nextData = Object.fromEntries(Object.entries(payload.data).map(([symbol, item]) => {
            const price = Number(String(item.price).replace(/[$,]/g, ""));
            const history = Array.isArray(stored[symbol]) ? stored[symbol].filter((row) => now - Number(row.timestamp) <= 366 * 864e5) : [];
            if (Number.isFinite(price) && price > 0 && (history.length === 0 || now - Number(history.at(-1).timestamp) > 15 * 60e3)) history.push({ timestamp: now, price });
            stored[symbol] = history.slice(-260);
            return [symbol, { ...item, navHistory: history }];
          }));
          try { window.localStorage.setItem("stocklens-nav-history-v1", JSON.stringify(stored)); } catch { /* snapshot storage is optional */ }
          setMarketAssets((current) => ({ ...current, ...Object.fromEntries(Object.entries(nextData).map(([symbol, item]) => [symbol, { ...item, navHistory: retainLoadedHistory(current[symbol]?.navHistory, item.navHistory) }])) }));
          if (now - lastHistoryRequest >= 15 * 60e3 && payload.source !== "Base B20 registry fallback") {
            lastHistoryRequest = now;
            fetch("/api/nav-history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ snapshots: Object.fromEntries(Object.entries(nextData).map(([symbol, item]) => [symbol, { price: Number(String(item.price).replace(/[$,]/g, "")) }])) }) })
            .then((result) => result.json())
            .then((historyPayload) => {
              if (!active || !historyPayload.persistent || !historyPayload.history) return;
              setMarketAssets((current) => Object.fromEntries(Object.entries(current).map(([symbol, item]) => [symbol, { ...item, navHistory: historyPayload.history[symbol] || item.navHistory || [] }] )));
            })
            .catch(() => {});
          }
          setDataMode(payload.source === "Base B20 registry fallback" ? "NAV UNAVAILABLE" : "B20 MAINNET");
        }
      })
      .catch(() => { if (active) setDataMode("MARKET UPDATE FAILED"); })
      .finally(() => { inFlight = false; });
    }
    refreshMarket();
    const timer = window.setInterval(refreshMarket, 60e3);
    const onVisibility = () => { if (!document.hidden) refreshMarket(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setRiskLoading(true);
    const aiAsset = {
      symbol: selected,
      name: asset.name,
      sector: asset.sector,
      price: asset.price,
      change: asset.change,
      risk: asset.risk,
      score: asset.score,
      volume: asset.volume,
      navUpdatedAt: asset.navUpdatedAt,
      totalSupply: asset.totalSupply,
      multiplier: asset.multiplier,
      pausedFeatures: asset.pausedFeatures,
      dataQuality: { ...asset.dataQuality, history: assetHistoryAvailable },
    };
    fetch("/api/risk", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-stocklens-country": complianceCountry || "UNKNOWN" },
      body: JSON.stringify({ asset: aiAsset }),
      signal: controller.signal,
    })
      .then((result) =>
        result.ok
          ? result.json()
          : Promise.reject(new Error("risk_unavailable")),
      )
      .then((result) => {
        if (!active) return;
        if (result.summary) {
          setRiskBriefs((current) => ({
            ...current,
            [selected]: result.summary,
          }));
          setRiskInsights((current) => ({ ...current, [selected]: result }));
          setMarketAssets((current) => ({
            ...current,
            [selected]: {
              ...current[selected],
              score: Number.isFinite(Number(result.score)) ? Number(result.score) : current[selected]?.score,
              risk: result.risk || current[selected]?.risk,
            },
          }));
        }
      })
      .catch((error) => {
        if (active && error?.name !== "AbortError") setRiskBriefs((current) => ({ ...current, [selected]: "Risk service unavailable; showing the local baseline until live data returns." }));
      })
      .finally(() => { if (active) setRiskLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [selected, asset.navUpdatedAt, asset.price, assetNavStatus, assetHistoryAvailable]);

  useEffect(() => {
    setAiDetailsOpen(false);
  }, [selected]);

  useEffect(() => {
    try { window.localStorage.setItem("stocklens-thesis-workspace-v1", JSON.stringify(thesisWorkspace)); } catch { /* workspace persistence is optional */ }
  }, [thesisWorkspace]);

  useEffect(() => {
    try { window.localStorage.setItem("stocklens-thesis-events-v1", JSON.stringify(thesisEvents.slice(0, 120))); } catch { /* event persistence is optional */ }
  }, [thesisEvents]);

  useEffect(() => {
    try { window.localStorage.setItem("stocklens-thesis-alerts-v1", JSON.stringify(dismissedAlerts)); } catch { /* alert persistence is optional */ }
  }, [dismissedAlerts]);

  useEffect(() => {
    if (!sharedThesisId) return;
    fetch(`/api/thesis?id=${encodeURIComponent(sharedThesisId)}`)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("shared_thesis_unavailable")))
      .then((payload) => setSharedThesis(payload.thesis || null))
      .catch(() => setSharedThesis(null))
      .finally(() => setSharedThesisLoading(false));
  }, [sharedThesisId]);

  useEffect(() => {
    visibleThesisWorkspace.slice(0, 5).forEach((item) => {
      if (!followUps[item.id] && !followUpLoading[item.id]) runFollowUp(item);
    });
  }, [visibleThesisWorkspace.length, marketAssets]);

  useEffect(() => {
    let active = true;
    async function readUsdcBalance() {
      if (!wallet || wallet === "preview") {
        setUsdcBalance(null);
        setUsdcBalanceState("idle");
        return;
      }
      // Read through the actually-connected wallet's provider first: a
      // WalletConnect session has no window.ethereum, so reading only the
      // injected provider left the balance null while the header (wagmi)
      // correctly showed the wallet as connected — the Paper lab then told
      // a connected user to "connect a wallet". Fall back to the injected
      // provider for wallets that connect that way.
      let walletProvider = null;
      try { walletProvider = connector ? await connector.getProvider() : null; } catch { walletProvider = null; }
      walletProvider = walletProvider || window.ethereum;
      if (!walletProvider) {
        if (active) { setUsdcBalance(null); setUsdcBalanceState("unavailable"); }
        return;
      }
      if (active) setUsdcBalanceState("loading");
      try {
        const provider = new BrowserProvider(walletProvider);
        const token = new Contract(USDC_ADDRESS, USDC_ABI, provider);
        const [raw, decimals] = await Promise.all([
          token.balanceOf(wallet),
          token.decimals(),
        ]);
        if (active) {
          const balance = Number(raw) / 10 ** Number(decimals);
          setUsdcBalance(balance);
          setUsdcBalanceState("ready");
          setBudget((current) => Math.min(Number(current), balance));
        }
      } catch {
        if (active) { setUsdcBalance(null); setUsdcBalanceState("unavailable"); }
      }
    }
    readUsdcBalance();
    return () => {
      active = false;
    };
  }, [wallet, connector, chainId]);

  useEffect(() => {
    let active = true;
    async function loadThesisHistory() {
      setHistoryLoading(true);
      setHistoryError("");
      try {
        const result = await fetch("/api/history");
        const payload = await result.json();
        if (!result.ok) throw new Error(payload.error || "history_unavailable");
        if (active) setThesisHistory(payload.data || []);
      } catch {
        if (active)
          setHistoryError("Unable to load history from Base Sepolia.");
      } finally {
        if (active) setHistoryLoading(false);
      }
    }
    loadThesisHistory();
    return () => {
      active = false;
    };
  }, [txHash]);

  async function connectWallet() {
    try {
      if (window.ethereum) {
        const accounts = await window.ethereum.request({
          method: "eth_requestAccounts",
        });
        if (accounts?.[0]) {
          try {
            await window.ethereum.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: BASE_SEPOLIA }],
            });
          } catch (switchError) {
            if (switchError?.code === 4902)
              await window.ethereum.request({
                method: "wallet_addEthereumChain",
                params: [BASE_SEPOLIA_PARAMS],
              });
            else throw switchError;
          }
          setWallet(accounts[0]);
          setNotice(
            "Wallet connected on Base Sepolia. Ready for an onchain proof.",
          );
        }
      } else {
        setWallet("preview");
        setNotice("Preview wallet enabled. No browser wallet was detected.");
      }
    } catch {
      setNotice("Wallet connection cancelled.");
    }
  }

  async function proveOnchain() {
    if ((!connector && !window.ethereum) || !wallet || wallet === "preview") {
      setNotice("Connect a browser wallet first to write on Base Sepolia.");
      return;
    }
    setIsSending(true);
    setNotice("Checking the connected wallet network…");
    try {
      const walletProvider = connector ? await connector.getProvider() : window.ethereum;
      if (!await walletIsOnBaseSepolia(connector, walletProvider, chainId)) {
        setNotice("Switch your connected wallet to Base Sepolia before recording.");
        return;
      }
      const provider = new BrowserProvider(guardedWalletProvider(connector, walletProvider, chainId, wallet));
      const signer = await provider.getSigner();
      if ((await signer.getAddress()).toLowerCase() !== wallet.toLowerCase()) {
        setNotice("Connected wallet account changed. Reconnect before recording.");
        return;
      }
      if (await provider.getCode(REGISTRY_ADDRESS) === "0x") {
        setNotice("StockLens registry is unavailable on this network.");
        return;
      }
      if (!await walletIsOnBaseSepolia(connector, walletProvider, chainId)) {
        setNotice("Switch your connected wallet to Base Sepolia before recording.");
        return;
      }
      const registry = new Contract(REGISTRY_ADDRESS, REGISTRY_ABI, signer);
      const priceValue = Number(asset.price.replace(/[$,]/g, ""));
      if (!Number.isFinite(priceValue)) {
        setNotice("B20 NAV is unavailable. Wait for a reference price before recording a thesis.");
        return;
      }
      const priceCents = Math.round(priceValue * 100);
      const changeBps = proofChangeBps(asset.change);
      const transaction = await registry.recordThesis(
        selected,
        priceCents,
        changeBps,
        legacyProofScore({ ...asset, dataQuality: { ...asset.dataQuality, history: assetHistoryAvailable } }),
        { chainId: 84532 },
      );
      setTxHash(transaction.hash);
      setNotice(
        "Contract call submitted. Waiting for Base Sepolia confirmation…",
      );
      const receipt = await transaction.wait();
      const recorded = receipt?.logs.some((log) => {
        if (log.address.toLowerCase() !== REGISTRY_ADDRESS.toLowerCase()) return false;
        try { return registry.interface.parseLog(log)?.name === "ThesisRecorded"; } catch { return false; }
      });
      setNotice(recorded ? "Thesis recorded in StockLensRegistry on Base Sepolia." : "Transaction confirmed, but the thesis record could not be verified.");
    } catch (error) {
      setNotice(
        error?.shortMessage || "Contract transaction cancelled or rejected.",
      );
    } finally {
      setIsSending(false);
    }
  }

  function chooseBudget(percent) {
    if (!usdcBalance) return;
    setBudgetMode(`${percent}%`);
    setBudget(Math.round((usdcBalance * percent) * 100 / 100) / 100);
  }

  function runSimulation() {
    const position = paperPosition(selected, asset, budget);
    if (!position) {
      setNotice("Enter a positive paper budget and wait for an available NAV before simulating.");
      return;
    }
    setIsSimulating(true);
    setPortfolio((items) => [
      position,
      ...items.filter((item) => item.symbol !== selected),
    ]);
    setNotice(
      `${selected} paper position added. ${insight.portfolioRationale}`,
    );
    window.setTimeout(() => setIsSimulating(false), 850);
  }

  function applyPortfolioPlan() {
    if (!paperPlanIsValid(targetPortfolio, budget)) {
      setNotice("A positive budget and available NAV for every target are required before applying the plan.");
      return;
    }
    const previous = portfolio;
    const next = targetPortfolio;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setApplyingPlan(true);
    setAgentMorphing(true);
    window.setTimeout(() => {
      setPortfolioUndo(previous);
      setPortfolio(next);
      setAgentApplied(true);
      setBookFlash(true);
      setApplyingPlan(false);
      setPortfolioPreview(false);
      setNotice("Applied to paper book. No orders placed, paper only.");
      window.setTimeout(() => setBookFlash(false), reduceMotion ? 0 : 1600);
    }, reduceMotion ? 0 : 900 + Math.max(rebalanceRows.length, 1) * 40);
  }

  function undoPortfolioApply() {
    if (!portfolioUndo) return;
    setPortfolio(portfolioUndo);
    setPortfolioUndo(null);
    setAgentApplied(false);
    setAgentMorphing(false);
    setBookFlash(false);
    setNotice("Paper book restored to the previous allocation.");
  }

  function removePosition(symbol) {
    setPortfolio((items) => items.filter((item) => item.symbol !== symbol));
  }

  async function runPortfolioAgent() {
    setPortfolioAgentLoading(true);
    setPortfolioAgentError("");
    try {
      const universe = Object.entries(marketAssets).map(([symbol, item]) => ({
        symbol,
        name: item.name,
        risk: "Unknown",
        score: dataQualityScore(item, Date.now()),
        price: item.price,
        change: item.change,
        volume: item.volume,
        contractAddress: item.contractAddress,
        navUpdatedAt: item.navUpdatedAt,
        totalSupply: item.totalSupply,
        multiplier: item.multiplier,
        pausedFeatures: item.pausedFeatures,
        dataQuality: { ...item.dataQuality, history: Array.isArray(item.navHistory) && item.navHistory.length >= 3 },
        navHistory: Array.isArray(item.navHistory) ? item.navHistory.slice(-260) : [],
      }));
      const result = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-stocklens-country": complianceCountry || "UNKNOWN" },
        body: JSON.stringify({ universe, holdings: portfolio }),
      }).then((response) =>
        response.ok ? response.json() : response.json().then((body) => Promise.reject(new Error(body.error || "portfolio_agent_unavailable"))),
      );
      setPortfolioPlan(result);
      setNotice("Portfolio Agent finished. Review the target allocation before paper trading.");
      return true;
    } catch (error) {
      setPortfolioAgentError(error?.message || "Portfolio Agent is unavailable.");
      return false;
    } finally {
      setPortfolioAgentLoading(false);
    }
  }

  function startJudgeDemo() {
    setScreen("markets");
    const firstLive = Object.entries(marketAssets).find(([, item]) => hasNav(item))?.[0] || Object.keys(marketAssets)[0];
    if (firstLive) {
      setSelected(firstLive);
      setJudgeStep(1);
    }
    setJudgeRunning(true);
    setNotice("Judge Mode started: reading B20 NAV and preparing a paper-only thesis.");
    window.setTimeout(() => setJudgeStep(2), 650);
    window.setTimeout(async () => {
      setJudgeStep(3);
      const ready = await runPortfolioAgent();
      setJudgeRunning(false);
      if (!ready) {
        setNotice("Portfolio Agent failed. Run the walkthrough again.");
        return;
      }
      setJudgeStep(4);
      setScreen("agent");
      setNotice("Judge Mode is ready. Review the rebalance, apply it to your paper portfolio, or optionally record a thesis.");
    }, 1350);
  }

  // Edit-token ownership (PR #1 rev 3): the server returns one editToken
  // per thesis, only in the POST response that creates it. It is kept
  // here, in a localStorage map keyed by thesis id — never in the thesis
  // object itself, never in a share link, and never sent to the server
  // except as the x-edit-token header on PUT. A thesis whose token this
  // browser does not hold cannot be edited from here (server: 401, or
  // 410 for legacy theses created before tokens existed).
  const EDIT_TOKENS_KEY = "stocklens-thesis-edit-tokens-v1";
  function loadEditTokens() {
    try { return JSON.parse(window.localStorage.getItem(EDIT_TOKENS_KEY) || "{}") || {}; } catch { return {}; }
  }
  function storeEditToken(id, token) {
    if (!id || !token) return;
    try {
      const tokens = loadEditTokens();
      tokens[id] = token;
      window.localStorage.setItem(EDIT_TOKENS_KEY, JSON.stringify(tokens));
    } catch { /* without the token the thesis becomes read-only on this device */ }
  }
  function editTokenFor(id) {
    return loadEditTokens()[id] || "";
  }

  async function saveThesis() {
    const draftTitle = thesisTitle.trim() || `${selected} / ${asset.name}`;
    const draftNote = thesisNote.trim() || "Review the signal against NAV freshness, momentum, and portfolio context.";
    // Never mint a second record for content that is already saved: a
    // double-click used to create byte-identical theses a minute apart.
    // The server has the same guard (api/thesis.js); this is the UI half.
    // sameThesis (not an exact key): a re-save at a different conviction
    // or with invisible note whitespace is still the same thesis.
    if (thesisWorkspace.some((item) => sameThesis(item, { symbol: selected, title: draftTitle, note: draftNote }))) {
      setNotice("An identical thesis is already saved — no duplicate created.");
      return;
    }
    if (thesisSavingRef.current && Date.now() - thesisSavingRef.current < 10000) return;
    thesisSavingRef.current = Date.now();
    const next = {
      id: `${selected}-${Date.now()}`,
      symbol: selected,
      title: draftTitle,
      note: draftNote,
      conviction: Number(thesisConviction),
      status: "OPEN",
      createdAt: new Date().toISOString(),
      entryPrice: asset.price,
      score: displayedScore,
      risk: displayedRisk,
      change: isDisplayedChange(asset.change) ? asset.change : "—",
      target: portfolioPlan?.allocations?.find((item) => item.symbol === selected)?.targetPercent ?? null,
      source: modelLabel,
      entryPriceValue: numericPrice(asset.price),
      lastReviewedAt: null,
      reviewCount: 0,
    };
    let saved = next;
    let savedPayload = null;
    try {
      const response = await fetch("/api/thesis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      const payload = response.ok ? await response.json() : null;
      savedPayload = payload;
      if (payload?.thesis) {
        saved = payload.thesis;
        if (payload.editToken) storeEditToken(saved.id, payload.editToken);
      }
    } catch { /* local cache remains available when persistence is offline */ }
    setThesisWorkspace((items) => [saved, ...items.filter((item) => item.id !== saved.id)].slice(0, 30));
    recordThesisEvent(saved.id, saved.symbol, "THESIS CREATED", saved.title);
    setThesisTitle("");
    setThesisNote("");
    runFollowUp(saved);
    // Rev 7: a 200 means put() succeeded — the record IS stored — but
    // `pendingPropagation` means a fresh re-read had not seen it yet
    // (Blob reads lag writes ~10–25 s). Say so instead of implying it
    // is already visible server-side.
    const savedNote = `${selected} thesis saved ${saved.id?.startsWith("th_") ? "on the server" : "locally"}. It is paper-only and can be reviewed at any time.`;
    setNotice(savedPayload?.duplicate
      ? "An identical thesis is already saved on the server — no duplicate created."
      : savedPayload?.pendingPropagation ? `${savedNote} The server saved this change, but it may take time to appear on refresh.` : savedNote);
  }

  function updateThesisStatus(id, status) {
    const current = thesisWorkspace.find((item) => item.id === id);
    // Defensive: a status write for the status already held records a
    // timeline event and a server PUT for no change. (The rapid flips in
    // the live timeline were real dropdown changes, not this path — they
    // are faithful history. The duplicate rows that made the timeline look
    // noisy are hidden by the workspace dedupe instead.)
    if (!current || current.status === status) return;
    const next = { ...current, status, updatedAt: new Date().toISOString() };
    setThesisWorkspace((items) => items.map((item) => item.id === id ? next : item));
    persistThesis(next).then((result) => {
      if (result?.status === 410) setNotice(`This ${next.symbol} thesis was created before edit tokens and is read-only on the server. Changes are saved locally. Duplicate it as a new thesis to edit it.`);
      else if (result?.status === 503) setNotice(`Could not save ${next.symbol} status on the server (${result?.code || "store_unavailable"}). Changes are saved locally; try again shortly.`);
      else if (result?.thesis) {
        setThesisWorkspace((items) => items.map((entry) => entry.id === result.thesis.id ? { ...entry, ...result.thesis } : entry));
        if (result?.pendingPropagation) setNotice(`${next.symbol} status was saved on the server but may take time to appear on refresh.`);
      }
    });
    recordThesisEvent(next.id, next.symbol, `STATUS → ${status}`, `Thesis status changed from the workspace.`);
  }

  async function persistThesis(item) {
    if (!item?.id?.startsWith("th_")) return { status: 0 };
    try {
      const response = await fetch("/api/thesis", { method: "PUT", headers: { "Content-Type": "application/json", "x-edit-token": editTokenFor(item.id) }, body: JSON.stringify(item) });
      // Rev 7: return the whole result. On success (200) the body
      // carries the record as written — a successful put() IS the write
      // — plus `verified` / `pendingPropagation`: whether a fresh
      // re-read has already seen it. `pendingPropagation` is a normal
      // outcome under Blob read lag, not a failure; callers adopt the
      // record and say it will confirm on refresh. A 503 now means a
      // real failure (put() threw, or the pre-write read failed).
      const payload = await response.json().catch(() => null);
      return { status: response.status, thesis: payload?.thesis || null, code: payload?.code || null, error: payload?.error || null, verified: payload?.verified ?? null, pendingPropagation: payload?.pendingPropagation || false };
    } catch { /* local state remains available */ return { status: 0 }; }
  }

  async function runFollowUp(item) {
    if (!item?.id) return;
    setFollowUpLoading((current) => ({ ...current, [item.id]: true }));
    try {
      const response = await fetch("/api/follow-up", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ thesis: item, market: marketAssets[item.symbol] || {} }) });
      if (!response.ok) throw new Error("follow_up_unavailable");
      const result = await response.json();
      setFollowUps((current) => ({ ...current, [item.id]: result }));
    } catch { /* follow-up remains unavailable without hiding the thesis */ }
    finally { setFollowUpLoading((current) => ({ ...current, [item.id]: false })); }
  }

  function reviewThesis(id) {
    const item = thesisWorkspace.find((entry) => entry.id === id);
    if (!item) return;
    const currentPrice = numericPrice(marketAssets[item.symbol]?.price);
    const next = {
      ...item,
      lastReviewedAt: new Date().toISOString(),
      lastReviewedPrice: currentPrice,
      reviewCount: Number(item.reviewCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    setThesisWorkspace((items) => items.map((entry) => entry.id === id ? next : entry));
    persistThesis(next).then((result) => {
      if (result?.status === 410) setNotice(`This ${item.symbol} thesis was created before edit tokens and is read-only on the server. Changes are saved locally. Duplicate it as a new thesis to edit it.`);
      else if (result?.status === 503) setNotice(`Could not save the ${item.symbol} review on the server (${result?.code || "store_unavailable"}). Changes are saved locally; try again shortly.`);
      else if (result?.thesis) {
        setThesisWorkspace((items) => items.map((entry) => entry.id === result.thesis.id ? { ...entry, ...result.thesis } : entry));
        if (result?.pendingPropagation) setNotice(`The ${item.symbol} review was saved on the server but may take time to appear on refresh.`);
      }
    });
    runFollowUp(next);
    recordThesisEvent(next.id, next.symbol, "OUTCOME REVIEWED", "NAV snapshot and agent follow-up refreshed.");
    setNotice(`${item.symbol} outcome reviewed using the latest available NAV.`);
  }

  async function duplicateThesis(item) {
    const copy = { ...item };
    delete copy.id;
    delete copy.editable;
    copy.title = `${item.title} (copy)`;
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = new Date().toISOString();
    copy.status = "OPEN";
    try {
      const response = await fetch("/api/thesis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(copy) });
      const payload = response.ok ? await response.json() : null;
      if (payload?.thesis) {
        if (payload.editToken) storeEditToken(payload.thesis.id, payload.editToken);
        setThesisWorkspace((items) => [payload.thesis, ...items].slice(0, 30));
        recordThesisEvent(payload.thesis.id, payload.thesis.symbol, "THESIS DUPLICATED", `Duplicated from legacy thesis ${item.id}.`);
        setNotice(`${item.symbol} thesis duplicated as a new editable thesis.`);
        return;
      }
    } catch { /* fall through to a local-only duplicate below */ }
    const local = { ...copy, id: `${item.symbol}-${Date.now()}` };
    setThesisWorkspace((items) => [local, ...items].slice(0, 30));
    setNotice(`${item.symbol} thesis duplicated locally (the server is unreachable).`);
  }

  function recordThesisEvent(thesisId, symbol, type, detail) {
    setThesisEvents((items) => [{ id: `${thesisId}-${Date.now()}`, thesisId, symbol, type, detail, createdAt: new Date().toISOString() }, ...items].slice(0, 120));
  }

  function dismissAlert(id) {
    setDismissedAlerts((items) => ({ ...items, [id]: new Date().toISOString() }));
  }

  async function shareThesis(item) {
    // Rev 7: never put an unverified id in a share link. resolveShareId
    // (src/thesis-share.js) GET-verifies the id with retries first — a
    // single 404 proves nothing while Blob reads lag writes ~10–25 s —
    // then checks the list for a content match before re-creating, so a
    // stale verify can no longer mint a duplicate. When the server is
    // unreachable it returns "" and we fall back to the ?thesis= JSON
    // link, which always works. saveThesis already adopts the server id
    // from the POST response, so a freshly saved thesis links correctly;
    // this covers the local-only and orphan-id paths.
    const resolved = await resolveShareId(item, fetch);
    const serverId = resolved.serverId;
    if (resolved.thesis) {
      if (resolved.editToken) storeEditToken(resolved.thesis.id, resolved.editToken);
      setThesisWorkspace((items) => items.map((entry) => entry.id === item.id ? resolved.thesis : entry));
    }
    const outcome = thesisOutcome(item);
    const payload = {
      ...item,
      assetName: marketAssets[item.symbol]?.name || item.symbol,
      currentPrice: outcome.current ? `$${outcome.current.toFixed(2)}` : "—",
      changeSinceEntry: outcome.change,
      reviewedAt: item.lastReviewedAt || null,
      sharedAt: new Date().toISOString(),
    };
    const url = serverId
      ? `${window.location.origin}${window.location.pathname}?thesisId=${encodeURIComponent(serverId)}`
      : `${window.location.origin}${window.location.pathname}?thesis=${encodeURIComponent(JSON.stringify(payload))}`;
    setShareLink({ id: serverId || item.id, url });
    const copied = navigator.clipboard?.writeText(url);
    if (copied) copied.then(() => setNotice(`${item.symbol} shareable thesis link copied.`)).catch(() => setNotice("The link is ready, but the browser denied clipboard access."));
    else setNotice("The link is ready, but the browser does not provide clipboard access.");
  }

  function thesisOutcome(item) {
    return thesisNavOutcome(item, marketAssets[item.symbol], marketClock);
  }

  const thesisAlerts = visibleThesisWorkspace.flatMap((item) => {
    const outcome = thesisOutcome(item);
    const followUp = followUps[item.id];
    const alerts = [];
    const drawdown = thesisDrawdownAlert(item, outcome);
    if (drawdown) alerts.push(drawdown);
    if (followUp?.reviewWindow?.toLowerCase().includes("today") || followUp?.reviewWindow?.toLowerCase().includes("24 hours")) alerts.push({ id: `${item.id}-review`, symbol: item.symbol, severity: "REVIEW", title: "Thesis needs review", detail: `${followUp.nextAction} Latest reference: ${outcome.sourceLabel}. Follow-up reflects its last run.` });
    if (item.status === "OPEN" && !item.lastReviewedAt && !followUp) alerts.push({ id: `${item.id}-first-review`, symbol: item.symbol, severity: "NEW", title: "First review pending", detail: "Run the follow-up agent after the first NAV observation." });
    return alerts;
  }).filter((alert) => !dismissedAlerts[alert.id]);
  const timelineItems = [...thesisEvents].sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt))).slice(0, 30);

  if (sharedThesisLoading) {
    return <div className="shared-thesis-loading">READING SERVER-SIDE THESIS…</div>;
  }
  if (sharedThesis) {
    return <SharedThesisPage thesis={sharedThesis} marketAssets={marketAssets} marketClock={marketClock} onAdd={() => { setThesisWorkspace(items => addSharedThesis(items, sharedThesis, sameThesis)); window.history.replaceState({}, "", window.location.pathname); setScreen("theses"); setSharedThesis(null); setNotice("Thesis added to Active research in this browser."); }} onExit={() => { window.history.replaceState({}, "", window.location.pathname); setSelected(sharedThesis.symbol); setSharedThesis(null); window.setTimeout(() => document.getElementById("watchlist")?.scrollIntoView({ behavior: "smooth" }), 0); }} />;
  }

  const pick = (symbol) => {
    setSelected(symbol);
    setNotice(`${symbol} selected. Review the thesis before simulating.`);
  };

  function acceptCompliance(event) {
    event.preventDefault();
    if (!complianceCountry) {
      setComplianceError("Select the country or region where you are located.");
      return;
    }
    if (complianceCountry === "US") {
      setComplianceError("StockLens is not available to US users or US persons.");
      return;
    }
    if (!complianceConfirmed) {
      setComplianceError("Confirm the paper-only statement to enter.");
      return;
    }
    try {
      window.localStorage.setItem("stocklens-compliance-v2", JSON.stringify({ accepted: true, country: complianceCountry, acceptedAt: new Date().toISOString() }));
    } catch {
      // The gate still applies for this session when storage is unavailable.
    }
    setComplianceAccepted(true);
  }

  return (
    <TerminalShell ui={{
      theme, setTheme, screen, setScreen,
      complianceAccepted, acceptCompliance, complianceCountry, setComplianceCountry,
      complianceConfirmed, setComplianceConfirmed, complianceError, setComplianceError,
      selected, pick, asset, marketAssets, filteredMarketAssets,
      marketSearch, setMarketSearch, marketFilter, setMarketFilter, marketSort, setMarketSort,
      dataMode, marketClock, navFreshness, hasNav, hasHistory, changeTone, formatUSD, formatUnits, numericPrice,
      preferRounds, setPreferRounds, usingRounds, feed, canReadRounds,
      chartType, setChartType, range, setRange, chartPoints, chartSeries, chartCandles, chartYLabels, chartHistoryMeta,
      displayedScore, riskBriefs, riskLoading, matchingInsight, insight, modelLabel, scoreBasis,
      aiDetailsOpen, setAiDetailsOpen,
      portfolioMetrics, portfolio, removePosition, portfolioPlan, largestMove, rebalanceRows,
      portfolioAgentLoading, portfolioAgentError, runPortfolioAgent,
      applyPortfolioPlan, undoPortfolioApply, applyingPlan, agentApplied, agentMorphing, bookFlash, portfolioUndo,
      budget, setBudget, budgetMode, setBudgetMode, usdcBalance, usdcBalanceState, chooseBudget, allocation,
      isSimulating, runSimulation, proveOnchain, isSending, txHash, notice, wallet,
      thesisTitle, setThesisTitle, thesisNote, setThesisNote, thesisConviction, setThesisConviction, saveThesis,
      thesisWorkspace: visibleThesisWorkspace, thesisOutcome, followUps, followUpLoading, runFollowUp, reviewThesis, shareThesis,
      duplicateThesis, updateThesisStatus, editTokenFor, shareLink,
      thesisAlerts, dismissAlert, timelineItems, thesisHistory, historyLoading, historyError,
      registry: REGISTRY_ADDRESS, displayProofChange,
      judgeStep, judgeRunning, startJudgeDemo, AssetIcon, WalletButton: WalletConnectButton,
    }} />
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider>
          <App />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
