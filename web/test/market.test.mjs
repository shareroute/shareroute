import test from "node:test";
import assert from "node:assert/strict";
import { marketState } from "../src/lib/market.ts";

const utc = (s) => Date.parse(s);

test("Saturday is shut and reopens at the Sunday 20:00 ET feed resume", () => {
  const m = marketState(utc("2026-11-28T08:00:00Z"));
  assert.equal(m.open, false);
  assert.equal(m.reason, "weekend");
  assert.equal(new Date(m.reopenAt).toISOString(), "2026-11-30T01:00:00.000Z");
});

test("Tuesday 10:00 ET is open", () => {
  const m = marketState(utc("2026-11-24T15:00:00Z"));
  assert.equal(m.open, true);
  assert.equal(new Date(m.closesAt).toISOString(), "2026-11-24T21:00:00.000Z");
});

test("Thanksgiving is a holiday, reopen is that evening's feed resume", () => {
  const m = marketState(utc("2026-11-26T15:00:00Z"));
  assert.equal(m.open, false);
  assert.equal(m.reason, "market holiday");
  assert.equal(new Date(m.reopenAt).toISOString(), "2026-11-27T01:00:00.000Z");
});

test("Tuesday after the close reopens at Wednesday 09:30 ET", () => {
  const m = marketState(utc("2026-11-24T22:00:00Z"));
  assert.equal(m.open, false);
  assert.equal(new Date(m.reopenAt).toISOString(), "2026-11-25T14:30:00.000Z");
});

test("summer DST: Monday 09:29 ET is shut, 09:30 ET is open", () => {
  assert.equal(marketState(utc("2027-06-14T13:29:00Z")).open, false);
  assert.equal(marketState(utc("2027-06-14T13:30:00Z")).open, true);
});
