import test from "node:test";
import assert from "node:assert/strict";
import { isBlocked } from "../src/lib/geo.ts";

const h = (o) => new Headers(o);
const says = (country, ok = true) => async () => ({ ok, json: async () => ({ country }) });
const down = async () => { throw new Error("offline"); };

test("edge geo header decides without a lookup", async () => {
  assert.equal(await isBlocked(h({ "x-vercel-ip-country": "US" }), down), true);
  assert.equal(await isBlocked(h({ "x-vercel-ip-country": "PR" }), down), true);
  assert.equal(await isBlocked(h({ "x-vercel-ip-country": "IN" }), down), false);
  assert.equal(await isBlocked(h({ "cf-ipcountry": "US" }), down), true);
});

test("without an edge header the public IP is looked up", async () => {
  const ip = { "x-forwarded-for": "203.0.113.9, 10.0.0.1" };
  assert.equal(await isBlocked(h(ip), says("US")), true);
  assert.equal(await isBlocked(h(ip), says("DE")), false);
});

test("a public address with no answer stays out", async () => {
  const ip = { "x-forwarded-for": "203.0.113.9" };
  assert.equal(await isBlocked(h(ip), down), true);
  assert.equal(await isBlocked(h(ip), says(undefined, false)), true);
});

test("a local run is served", async () => {
  assert.equal(await isBlocked(h({}), down), false);
  assert.equal(await isBlocked(h({ "x-forwarded-for": "::1" }), down), false);
});
