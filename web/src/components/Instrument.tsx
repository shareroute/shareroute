import type { Row } from "@/lib/types";
import { BUFFER } from "@/lib/history";
import { dayLabel, pct, usd } from "@/lib/format";

const W = 880, H = 380, X0 = 62, X1 = 640, NOW_X = 676, TOP = 28, BOT = 44;

/** The frozen price is the 0% line. The bid is a level under it. Each past silence is a capsule
 *  from its lowest to its highest DEX print; the part that crossed the bid is lit. */
export function Instrument({ row, discount, ageH }: { row: Row; discount: number; ageH: number }) {
  const hist = [...row.history].sort((a, b) => a.close.localeCompare(b.close));
  const vals = [0, -discount - BUFFER * 100, row.discountPct ?? 0, ...hist.flatMap((s) => [s.dex_low_pct, s.dex_high_pct, s.reopen_move_pct])];
  const lo = Math.floor(Math.min(...vals) - 0.4), hi = Math.ceil(Math.max(...vals) + 0.4);
  const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (H - TOP - BOT);
  const step = hi - lo > 12 ? 4 : hi - lo > 6 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
  const colW = hist.length ? (X1 - X0) / hist.length : 0;
  const bidY = y(-discount), fillY = y(-discount - BUFFER * 100);
  const bidPrice = row.frozen * (1 - discount / 100);
  const hit = hist.filter((s) => s.dex_low_pct <= -discount - BUFFER * 100).length;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${row.symbol}: frozen price ${usd(row.frozen)}, bid ${discount}% under at ${usd(bidPrice)}. The weekend DEX low crossed the bid in ${hit} of ${hist.length} past silences.`}>
      <rect x={X0} y={bidY} width={W - 172 - X0} height={H - BOT - bidY} fill="rgba(240,176,74,0.07)" />
      {ticks.map((t) => (
        <g key={t}>
          <line x1={X0} x2={W - 172} y1={y(t)} y2={y(t)} stroke="#1a1f2b" />
          <text x={X0 - 10} y={y(t) + 4} textAnchor="end" fill="#626a7d" fontSize="15" fontFamily="var(--mono)">{t === 0 ? "0" : pct(t, 0)}</text>
        </g>
      ))}
      {hist.map((s, i) => {
        const cx = X0 + colW * (i + 0.5);
        const filled = s.dex_low_pct <= -discount - BUFFER * 100;
        return (
          <g key={s.close}>
            <title>{`${dayLabel(s.close)}: DEX low ${pct(s.dex_low_pct)}, high ${pct(s.dex_high_pct)}, feed reopened ${pct(s.reopen_move_pct)}, ${s.hours.toFixed(0)}h silence`}</title>
            <rect x={cx - 4} y={y(s.dex_high_pct)} width={8} height={Math.max(6, y(s.dex_low_pct) - y(s.dex_high_pct))} rx={4} fill="none" stroke={s.weekend ? "#6f7d96" : "#3b4357"} strokeWidth="1.4" />
            {filled && <rect x={cx - 4} y={bidY} width={8} height={y(s.dex_low_pct) - bidY} rx={4} fill="#f0b04a" />}
            <path d={`M${cx - 7} ${y(s.reopen_move_pct)} l7 -6 l7 6 l-7 6 z`} fill="#ebe7dc" />
            <text x={cx} y={H - 14} textAnchor="middle" fill="#626a7d" fontSize="13" fontFamily="var(--mono)">{i > 0 && dayLabel(hist[i - 1].close).slice(0, 3) === dayLabel(s.close).slice(0, 3) ? dayLabel(s.close).slice(4) : dayLabel(s.close)}</text>
          </g>
        );
      })}
      {!hist.length && (
        <text x={(X0 + X1) / 2} y={(y(0) + bidY) / 2 + 40} textAnchor="middle" fill="#98a0b2" fontSize="18">
          No measured weekend history for {row.symbol} yet. The bid level still applies.
        </text>
      )}
      {/* frozen price line */}
      <line x1={X0} x2={W - 172} y1={y(0)} y2={y(0)} stroke="#a9c6ea" strokeWidth="2" />
      <text x={W - 160} y={y(0) - 12} fill="#a9c6ea" fontSize="14" fontFamily="var(--mono)" letterSpacing="0.04em">FROZEN {ageH.toFixed(1)}H</text>
      <text x={W - 160} y={y(0) + 24} fill="#ebe7dc" fontSize="28" fontFamily="var(--serif)">{usd(row.frozen)}</text>
      {/* bid line */}
      <line x1={X0} x2={W - 172} y1={bidY} y2={bidY} stroke="#f0b04a" strokeWidth="2" strokeDasharray="7 5" />
      <text x={W - 160} y={bidY - 12} fill="#f0b04a" fontSize="14" fontFamily="var(--mono)" letterSpacing="0.04em">YOUR BID {pct(-discount, 1)}</text>
      <text x={W - 160} y={bidY + 24} fill="#ebe7dc" fontSize="28" fontFamily="var(--serif)">{usd(bidPrice)}</text>
      <line x1={X0} x2={W - 172} y1={fillY} y2={fillY} stroke="#f0b04a" strokeOpacity="0.25" strokeDasharray="2 4" />
      {/* live pool */}
      {row.pool && row.discountPct !== null && (
        <g>
          <line x1={X1 + 10} x2={NOW_X} y1={y(row.discountPct)} y2={y(row.discountPct)} stroke="#626a7d" strokeDasharray="2 3" />
          <circle cx={NOW_X} cy={y(row.discountPct)} r="6" fill="#090b10" stroke={row.discountPct <= -discount ? "#f0b04a" : "#ebe7dc"} strokeWidth="2.5" />
          <text x={NOW_X} y={y(row.discountPct) + (bidY - y(row.discountPct) > 40 ? 26 : -14)} textAnchor="middle" fill="#ebe7dc" fontSize="14" fontFamily="var(--mono)">now {pct(row.discountPct)}</text>
        </g>
      )}
    </svg>
  );
}
