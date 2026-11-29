// US equity session clock. Regular session 09:30 to 16:00 America/New_York on trading days.
// Chainlink feeds freeze from Friday 20:00 ET to Sunday 20:00 ET and across holidays, so the
// bid expires at the feed resume when the gap before the next session is a weekend or holiday.
// NYSE holidays 2026-2027 (full closures).
const HOLIDAYS = new Set([
  "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
  "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
]);

const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short",
});

type Et = { y: number; mo: number; d: number; h: number; mi: number; wd: number };

function et(ms: number): Et {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, wd };
}

/** UTC ms for a wall-clock time in New York. Two passes settle the DST offset. */
function etWall(y: number, mo: number, d: number, h: number, mi: number): number {
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  let guess = naive;
  for (let i = 0; i < 2; i++) {
    const e = et(guess);
    guess += naive - Date.UTC(e.y, e.mo - 1, e.d, e.h, e.mi);
  }
  return guess;
}

const key = (y: number, mo: number, d: number) =>
  `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function trades(y: number, mo: number, d: number): boolean {
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return wd !== 0 && wd !== 6 && !HOLIDAYS.has(key(y, mo, d));
}

/** Calendar day arithmetic on a y/m/d triple. */
function addDays(y: number, mo: number, d: number, n: number) {
  const t = new Date(Date.UTC(y, mo - 1, d + n));
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

export type Market = { open: boolean; closesAt: number | null; reopenAt: number | null; reason: string };

export function marketState(nowMs: number): Market {
  const e = et(nowMs);
  const minutes = e.h * 60 + e.mi;
  if (trades(e.y, e.mo, e.d) && minutes >= 570 && minutes < 960) {
    return { open: true, closesAt: etWall(e.y, e.mo, e.d, 16, 0), reopenAt: null, reason: "regular session" };
  }
  // next session open
  let day = { y: e.y, mo: e.mo, d: e.d };
  if (!(trades(day.y, day.mo, day.d) && minutes < 570)) {
    do day = addDays(day.y, day.mo, day.d, 1); while (!trades(day.y, day.mo, day.d));
  }
  const open = etWall(day.y, day.mo, day.d, 9, 30);
  const prev = addDays(day.y, day.mo, day.d, -1);
  const resume = etWall(prev.y, prev.mo, prev.d, 20, 0);
  const closedPrev = !trades(prev.y, prev.mo, prev.d);
  const weekend = [0, 6].includes(new Date(Date.UTC(e.y, e.mo - 1, e.d)).getUTCDay());
  const holiday = HOLIDAYS.has(key(e.y, e.mo, e.d));
  const reason = holiday ? "market holiday" : weekend ? "weekend" : minutes >= 960 ? "after hours" : "before the open";
  return { open: false, closesAt: null, reopenAt: closedPrev && resume > nowMs ? resume : open, reason };
}
