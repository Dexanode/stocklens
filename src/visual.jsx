import { useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

const easeInOut = [0.65, 0, 0.35, 1];

export function LensMark({ size = 28, thinking = false }) {
  return (
    <svg className={`mark${thinking ? " thinking" : ""}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="10" fill="#171717" />
      <circle cx="16" cy="16" r="9.2" fill="none" stroke="#e0d7fb" strokeWidth="2.4" />
      <g className="iris">
        <circle cx="16" cy="16" r="4.6" fill="#6652b3" />
      </g>
      <path d="M9.6 19.2 13 16.4l2.6 1.8 5.4-5.2" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <g className="glint">
        <circle cx="16" cy="6.8" r="1.7" fill="#ffe500" />
      </g>
    </svg>
  );
}

export function PaperGrain() {
  return <div className="grain" aria-hidden="true" />;
}

export function AmbientBackground() {
  return (
    <div className="ambient-background" aria-hidden="true">
      <div className="ambient-glow" />
      <div className="ambient-dots" />
    </div>
  );
}

export function Spark({ history, change }) {
  const rows = (Array.isArray(history) ? history : []).filter((row) => Number(row?.price) > 0);
  if (rows.length < 3) {
    return (
      <svg className="spark" viewBox="0 0 62 24" aria-hidden="true">
        <path d="M2 12h58" stroke="currentColor" strokeDasharray="2 3" strokeWidth="1.4" />
      </svg>
    );
  }
  const values = rows.map((row) => Number(row.price));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = Math.max(1, Math.floor(values.length / 16));
  const sampled = values.filter((_, index) => index % step === 0);
  if (sampled.at(-1) !== values.at(-1)) sampled.push(values.at(-1));
  const points = sampled.map((value, index) => {
    const x = (2 + index * (58 / Math.max(sampled.length - 1, 1))).toFixed(1);
    const y = (21 - ((value - low) / (high - low || 1)) * 18).toFixed(1);
    return `${x},${y}`;
  }).join(" ");
  const tone = String(change || "").trim().startsWith("+") ? "up" : String(change || "").trim().startsWith("-") ? "down" : "flat";
  return (
    <svg className={`spark ${tone}`} viewBox="0 0 62 24" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// Map a timestamp onto the chart's x-axis (viewBox units 4..724) using the
// DATA extent (first..last observation) as the domain — not the full nominal
// range window. NAV history only covers the days since collection started, so
// mapping onto the whole 1Y/3M window squished every point into a narrow
// strip at the right edge. When all points share one timestamp, centre them.
export function timeX(timestamp, start, end) {
  const span = Number(end) - Number(start);
  const ratio = span > 0 ? (Number(timestamp) - Number(start)) / span : 0.5;
  return 4 + 720 * Math.max(0, Math.min(1, ratio));
}

function lineGeometry(points, segments) {
  const parse = value => String(value || "").trim().split(/\s+/).map(pair => pair.split(",").map(Number)).filter(pair => pair.length >= 2 && pair.every(Number.isFinite));
  const pairs = parse(points);
  if (pairs.length < 2) return null;
  const groups = (segments?.length ? segments : [points]).map(parse).filter(group => group.length);
  const path = group => group.map((pair, index) => `${index ? "L" : "M"}${pair[0]},${pair[1]}`).join(" ");
  const d = groups.map(path).join(" ");
  return {
    d,
    gaps: groups.slice(1).map((group, index) => [groups[index].at(-1), group[0]]),
    area: groups.filter(group => group.length > 1).map(group => `${path(group)} L${group.at(-1)[0]},90 L${group[0][0]},90 Z`).join(" "),
    singletons: groups.filter(group => group.length === 1).map(group => group[0]),
    end: pairs.at(-1),
  };
}

const candleDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const candlePrice = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function DailyCandles({ candles, empty, usingRounds }) {
  const [selected, setSelected] = useState(null);
  const id = useId();
  if (candles.length < 2) return <div className="chart-block"><div className="chart-stage">{empty}</div></div>;
  const low = Math.min(...candles.map(bar => bar.low));
  const high = Math.max(...candles.map(bar => bar.high));
  const pad = Math.max((high - low) * 0.1, high * 0.001, 0.01);
  const top = high + pad;
  const span = high - low + 2 * pad;
  const y = price => 100 * (top - price) / span;
  const slot = 728 / candles.length;
  const x = index => slot * (index + 0.5);
  const width = Math.min(36, slot * 0.66);
  const index = Math.min(selected ?? candles.length - 1, candles.length - 1);
  const bar = candles[index];
  const unit = usingRounds ? "update" : "snapshot";
  const countLabel = Number.isInteger(bar.snapshotCount)
    ? `${bar.snapshotCount} ${unit}${bar.snapshotCount === 1 ? "" : "s"}`
    : "Snapshot count unavailable";
  function inspectAt(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const hit = Math.floor((event.clientX - rect.left) / rect.width * candles.length);
    setSelected(Math.max(0, Math.min(candles.length - 1, hit)));
  }
  const ticks = [...new Set([0, Math.floor((candles.length - 1) / 2), candles.length - 1])];
  return <div className="chart-block daily-candles">
    <div className="chart-y">{[0, 1, 2, 3].map(i => <span key={i}>{candlePrice.format(top - span * i / 3)}</span>)}</div>
    <div className="chart-stage" onPointerMove={event => {
      if (event.pointerType !== "touch") inspectAt(event);
    }} onPointerUp={event => inspectAt(event)} onPointerLeave={event => {
      if (event.pointerType === "mouse") setSelected(null);
    }}>
      <svg viewBox="0 0 728 100" preserveAspectRatio="none" role="img" aria-label="Daily NAV candles, equally spaced by recorded day">
        {[0, 1, 2, 3].map(i => <line key={i} x1="0" x2="728" y1={100*i/3} y2={100*i/3} stroke="currentColor" opacity=".15" vectorEffect="non-scaling-stroke" />)}
        {candles.map((item, i) => {
          if (item.snapshotCount === 1) {
            return <line key={item.timestamp} x1={x(i)} x2={x(i)} y1={y(item.close)} y2={y(item.close)}
              stroke="var(--muted)" strokeLinecap="round" strokeWidth="7" vectorEffect="non-scaling-stroke" />;
          }
          const flat = item.open === item.close;
          const color = flat ? "var(--muted)" : item.close > item.open ? "var(--up)" : "var(--down)";
          return <g key={item.timestamp} stroke={color}>
            <line x1={x(i)} x2={x(i)} y1={y(item.high)} y2={y(item.low)} vectorEffect="non-scaling-stroke" />
            {flat ? <line x1={x(i)-width/2} x2={x(i)+width/2} y1={y(item.close)} y2={y(item.close)} strokeWidth="2" vectorEffect="non-scaling-stroke" /> :
              <rect x={x(i)-width/2} y={Math.min(y(item.open),y(item.close))} width={width} height={Math.abs(y(item.open)-y(item.close))} fill={color} vectorEffect="non-scaling-stroke" />}
          </g>;
        })}
        {selected !== null && <line x1={x(index)} x2={x(index)} y1="0" y2="100" stroke="currentColor" opacity=".45" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
      </svg>
      {selected !== null && <aside aria-hidden="true" className="candle-tooltip" style={{
        left: `clamp(0px, calc(${100*x(index)/728}% - 68px), 100% - 136px)`,
        ...(y(bar.close) > 50 ? { bottom: `${100-y(bar.close)}%` } : { top: `${y(bar.close)}%` })
      }}>
        <strong>{candleDate.format(bar.timestamp)} UTC</strong>
        <span>{countLabel}</span>
        {["open", "high", "low", "close"].map(field => <div key={field}><span>{field}</span><b>{candlePrice.format(bar[field])}</b></div>)}
      </aside>}
    </div>
    <div className="chart-x candle-dates">{ticks.map(i => <span key={i} style={{left: `${100*x(i)/728}%`}}>{candleDate.format(candles[i].timestamp)}</span>)}</div>
    <div className="chart-inspector">
      <label htmlFor={id}>Inspect day</label>
      <input id={id} type="range" min="0" max={candles.length-1} value={index} onChange={event => setSelected(Number(event.target.value))} aria-valuetext={candleDate.format(bar.timestamp)} />
      <output>{candleDate.format(bar.timestamp)} UTC · {countLabel} · Open {candlePrice.format(bar.open)} · High {candlePrice.format(bar.high)} · Low {candlePrice.format(bar.low)} · Close {candlePrice.format(bar.close)}</output>
    </div>
  </div>;
}

export function NavChart({ usingRounds, points, segments = [], snapshots = [], candles = [], mode = "area", tone = "flat", range = "1M", intro = false, yLabels = [], xLabels = [], priceLabel = "", empty = null }) {
  const reduce = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(null);
  const geo = lineGeometry(points, segments);
  const reactId = useId().replace(/:/g, "");
  const color = tone === "down" ? "var(--down)" : tone === "up" ? "var(--up)" : "var(--lav)";
  const showLine = mode !== "candles" && geo;
  if (mode === "candles") return <DailyCandles usingRounds={usingRounds} candles={candles} empty={empty} />;
  const badgePoint = showLine ? geo.end : null;
  const badgeLeft = badgePoint ? Math.min(Math.max((badgePoint[0] / 728) * 100, 16), 84) : 84;
  const badgeTop = badgePoint ? Math.min(Math.max((badgePoint[1] / 90) * 100, 9), 91) : 50;
  return (
    <div className="chart-block">
      <div className="chart-y">
        {yLabels.map((label) => <span key={label}>{label}</span>)}
      </div>
      <div className="chart-stage" style={{ "--stroke": color }} onPointerMove={event => {
        if (!snapshots.length) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = Math.max(0, Math.min(728, ((event.clientX - rect.left) / rect.width) * 728));
        let nearest = 0;
        snapshots.forEach((row, index) => { if (Math.abs(row.x - x) < Math.abs(snapshots[nearest].x - x)) nearest = index; });
        setActiveIndex(nearest);
      }}>
        <svg viewBox="0 0 728 90" preserveAspectRatio="none" role="img" aria-label={`NAV snapshot ${mode} chart; dashed lines mark gaps over 24 hours with no recorded data`}>
          {showLine && (
            <>
              <defs>
                <linearGradient id={`nav-fade-${reactId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={color} stopOpacity="0.18" />
                  <stop offset="1" stopColor={color} stopOpacity="0" />
                </linearGradient>
              </defs>
              {mode === "area" && (
                <path
                  d={geo.area}
                  fill={`url(#nav-fade-${reactId})`}
                />
              )}
              {geo.gaps.map(([[x1, y1], [x2, y2]], index) => <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeOpacity="0.5" strokeWidth="1.5" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />)}
              <path
                d={geo.d}
                fill="none"
                stroke={color}
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {geo.singletons.map(([x, y], index) => <circle key={index} cx={x} cy={y} r="2" fill={color} vectorEffect="non-scaling-stroke" />)}
              <line x1="0" x2={geo.end[0]} y1={geo.end[1]} y2={geo.end[1]} stroke={color} strokeOpacity="0.35" strokeDasharray="3 3" />
            </>
          )}
          {showLine && activeIndex !== null && snapshots[activeIndex] && <>
            <line x1={snapshots[activeIndex].x} x2={snapshots[activeIndex].x} y1="0" y2="90" stroke={color} strokeOpacity="0.45" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
            <circle cx={snapshots[activeIndex].x} cy={snapshots[activeIndex].y} r="2.5" fill={color} vectorEffect="non-scaling-stroke" />
          </>}
        </svg>
        {showLine && (
          <span
            className="end-dot"
            style={{ left: `${(geo.end[0] / 728) * 100}%`, top: `${(geo.end[1] / 90) * 100}%` }}
          />
        )}
        {showLine && priceLabel && (
          <span className="value-badge num" style={{ left: `${badgeLeft}%`, top: `${badgeTop}%`, transform: "translate(-100%, -50%)" }}>{priceLabel}</span>
        )}
        {!showLine && empty}
      </div>
      <div className="chart-x">
        {xLabels.map((label, index) => <span key={index}>{label}</span>)}
      </div>
      {snapshots.length >= 3 && <div className="chart-inspector">
        <label htmlFor={`snapshot-${reactId}`}>Inspect {usingRounds ? "update" : "snapshot"}</label>
        <input id={`snapshot-${reactId}`} type="range" min="0" max={snapshots.length - 1} value={Math.min(activeIndex ?? snapshots.length - 1, snapshots.length - 1)} onChange={event => setActiveIndex(Number(event.target.value))} aria-valuetext={`${new Date(snapshots[Math.min(activeIndex ?? snapshots.length - 1, snapshots.length - 1)].timestamp).toLocaleString()} · $${snapshots[Math.min(activeIndex ?? snapshots.length - 1, snapshots.length - 1)].price.toFixed(2)}`} />
        <output>{new Date(snapshots[Math.min(activeIndex ?? snapshots.length - 1, snapshots.length - 1)].timestamp).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · ${snapshots[Math.min(activeIndex ?? snapshots.length - 1, snapshots.length - 1)].price.toFixed(2)}</output>
      </div>}
    </div>
  );
}
