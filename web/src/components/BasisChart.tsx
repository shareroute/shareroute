// Each past off-hours stretch of the Chainlink feed: how far the pool traded from the held NAV, and where the feed reopened.
import { dayLabel, pct, usd } from "@/lib/format";
import type { Row } from "@/lib/types";

const H = 260;

export function BasisChart({ row, limit }: { row: Row; limit?: number }) {
  const history = [...row.history].sort((a, b) => a.close.localeCompare(b.close));
  if (!history.length) {
    return (
      <div className="empty">
        <strong>No off-hours history for {row.symbol} yet</strong>
        <p>The live basis above and the depth ladder read this market from Base right now.</p>
      </div>
    );
  }
  const values = [0, row.discountPct ?? 0, limit ?? 0, ...history.flatMap((s) => [s.dex_low_pct, s.dex_high_pct, s.reopen_move_pct])];
  const lo = Math.floor(Math.min(...values) - 0.5);
  const hi = Math.ceil(Math.max(...values) + 0.5);
  const y = (v: number) => ((hi - v) / (hi - lo)) * H;
  const step = hi - lo > 12 ? 4 : hi - lo > 6 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);

  // Right-hand price labels sit in fixed slots, highest value on top; a leader line ties each to its height.
  const labels = [
    { key: "nav", v: 0, name: "NAV", price: row.frozen },
    ...(row.pool && row.discountPct !== null ? [{ key: "pool", v: row.discountPct, name: "Pool", price: row.pool.price }] : []),
    ...(limit !== undefined ? [{ key: "limit", v: limit, name: "Limit", price: row.frozen * (1 + limit / 100) }] : []),
  ]
    .sort((a, b) => b.v - a.v)
    .map((l, i, all) => ({ ...l, slot: ((i + 0.5) / all.length) * H }));

  return (
    <figure className="chart" aria-label={`${row.symbol} pool range against held NAV over ${history.length} off-hours stretches`}>
      <div className="chart-body" style={{ height: H }}>
        <span className="chart-ylabel">Pool vs NAV</span>
        <div className="chart-axis num">
          {ticks.map((t) => <span key={t} style={{ top: y(t) }}>{t === 0 ? "0%" : pct(t, 0)}</span>)}
        </div>
        <div className="chart-plot">
          {ticks.map((t) => <i key={t} className="grid-line" style={{ top: y(t) }} />)}
          <i className="line-nav" style={{ top: y(0) }} />
          {limit !== undefined && <i className="line-limit" style={{ top: y(limit) }} />}
          {row.discountPct !== null && <i className="line-pool" style={{ top: y(row.discountPct) }} />}
          <div className="chart-cols">
            {history.map((s) => (
              <div className="chart-col" key={s.close} tabIndex={0}>
                <i className="range" style={{ top: y(s.dex_high_pct), height: Math.max(4, y(s.dex_low_pct) - y(s.dex_high_pct)) }} />
                {limit !== undefined && s.dex_low_pct < limit && (
                  <i className="range under" style={{ top: y(Math.min(limit, s.dex_high_pct)), height: y(s.dex_low_pct) - y(Math.min(limit, s.dex_high_pct)) }} />
                )}
                <i className="reopen" style={{ top: y(s.reopen_move_pct) }} />
                <span className="tip num">
                  <b>{dayLabel(s.close)}, {s.hours.toFixed(0)}h held</b>
                  Pool low {pct(s.dex_low_pct)} · high {pct(s.dex_high_pct)}<br />Feed reopened {pct(s.reopen_move_pct)}
                </span>
              </div>
            ))}
          </div>
        </div>
        <svg className="chart-leaders" viewBox={`0 0 20 ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {labels.map((l) => <polyline key={l.key} className={l.key} points={`0,${y(l.v)} 6,${y(l.v)} 14,${l.slot} 20,${l.slot}`} />)}
        </svg>
        <div className="chart-labels num">
          {labels.map((l) => (
            <span key={l.key} className={l.key} style={{ top: l.slot }}>
              <small>{l.name} {l.v !== 0 && pct(l.v, 1)}</small>
              {usd(l.price)}
            </span>
          ))}
        </div>
      </div>
      <div className="chart-x num">
        {history.map((s, i) => <span key={s.close} className={i % 2 ? "alt" : ""}>{dayLabel(s.close)}</span>)}
      </div>
      <figcaption className="legend">
        <span><i className="k-range" />Pool low to high</span>
        <span><i className="k-reopen" />Feed reopen</span>
        <span><i className="k-nav" />Held NAV</span>
        {limit !== undefined && <span><i className="k-limit" />Your limit</span>}
      </figcaption>
    </figure>
  );
}
