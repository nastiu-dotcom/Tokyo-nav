// 🗾 Route: import, validation, kids' copy without prices, and the ¥/₪/$ maths.
// Uses made-up sample data (the real route lives only in the family's database).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, useFakeAuth } from "./helpers.js";
import { legPrice, priceTriple, routeCounts } from "../js/timeline.js";

useFakeAuth();
const { default: api, cleanRoute } = await import("../api/timeline.js");
const admin = await cookieFor("nastia");
const kid = await cookieFor("eden");

function call(method, { body, cookie = admin } = {}) {
  return new Promise((resolve) => {
    const res = { headers: {} };
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => resolve({ status: res.statusCode, body: b });
    api({ method, url: "/api/timeline", query: {}, body, headers: { cookie } }, res);
  });
}

const sample = {
  title: "Sample route", who: "Family of three",
  rates: { jpyPerUsd: 150, ilsPerUsd: 3.5 },
  legs: [
    { id: "b", from: "2030-05-03", to: "2030-05-06", kind: "stay", status: "booked", place: "Town B", options: [{ name: "Inn B", price: { usd: 300 } }] },
    { id: "a", from: "2030-05-01", to: "2030-05-03", kind: "stay", status: "open", place: "Town A", note: "Two options",
      options: [{ name: "Hotel A1", price: { jpy: 30000, ils: 700, usd: 200 } }, { name: "Hotel A2", recommended: true, price: { jpy: 45000 } }],
      ideas: ["Visit the castle"], he: { place: "עיר א", ideas: ["לבקר בטירה"] } },
    { id: "c", from: "2030-05-06", kind: "move", status: "waiting", place: "B → C", price: { jpy: 9000, ils: 210, usd: 60 }, todo: "Confirm by email" },
    { id: "d", from: "2030-05-07", to: "2030-05-09", kind: "city", status: "none", place: "City D", link: "tokyo-plan" },
  ],
};

test("route files are checked and sorted by date", () => {
  const r = cleanRoute(sample);
  assert.deepEqual(r.legs.map((l) => l.id), ["a", "b", "c", "d"]);
  assert.equal(r.legs[0].he.place, "עיר א");
  assert.deepEqual(r.legs[0].he.ideas, ["לבקר בטירה"]);
  assert.throws(() => cleanRoute({ legs: [{ from: "soon" }] }), /must be a date/);
  assert.throws(() => cleanRoute({ nope: true }), /isn't a route file/);
  const odd = cleanRoute({ legs: [{ from: "2030-01-01", status: "maybe", kind: "boat", price: { jpy: -5, usd: "x" } }] });
  assert.equal(odd.legs[0].status, "open");
  assert.equal(odd.legs[0].kind, "stay");
  assert.deepEqual(odd.legs[0].price, {}, "bad prices are dropped");
});

test("¥ / ₪ / $: given amounts are kept, missing ones worked out and marked", () => {
  const rates = { jpyPerUsd: 150, ilsPerUsd: 3.5 };
  const given = priceTriple({ jpy: 30000, ils: 700, usd: 200 }, rates);
  assert.deepEqual([given.jpy, given.ils, given.usd, given.derived.size], [30000, 700, 200, 0]);
  const fromUsd = priceTriple({ usd: 100 }, rates);
  assert.deepEqual([fromUsd.jpy, fromUsd.ils], [15000, 350]);
  assert.deepEqual([...fromUsd.derived].sort(), ["ils", "jpy"]);
  const fromJpy = priceTriple({ jpy: 45000 }, rates);
  assert.deepEqual([fromJpy.usd, fromJpy.ils], [300, 1050]);
  assert.equal(priceTriple({}, rates), null);
  const r = cleanRoute(sample);
  assert.deepEqual(legPrice(r.legs[0]), { jpy: 45000 }, "the recommended option");
  assert.deepEqual(legPrice(r.legs[2]), { jpy: 9000, ils: 210, usd: 60 }, "the leg's own price");
  assert.deepEqual(routeCounts(r), { booked: 1, waiting: 1, open: 1, none: 1 });
});

test("grown-ups import the route; kids see it without prices; it can be removed", async () => {
  const imp = await call("POST", { body: { action: "route", route: sample } });
  assert.equal(imp.status, 200, JSON.stringify(imp.body));
  assert.equal(imp.body.timeline.route.legs.length, 4);
  assert.equal((await call("POST", { cookie: kid, body: { action: "route", route: sample } })).status, 403);

  const k = (await call("GET", { cookie: kid })).body.timeline.route;
  assert.equal(k.legs.length, 4);
  assert.equal(k.legs[0].place, "Town A");
  assert.ok(!JSON.stringify(k).includes('"price"'), "no prices for kids");
  assert.equal(k.legs[0].options[1].name, "Hotel A2");

  const adultView = (await call("GET")).body.timeline.route;
  assert.equal(adultView.legs[0].options[1].price.jpy, 45000);

  assert.equal((await call("POST", { body: { action: "route", route: { legs: "x" } } })).status, 400);
  const removed = await call("POST", { body: { action: "route", route: null } });
  assert.equal(removed.body.timeline.route, null);
});

test("route budget: target, booked, provisional, estimates, unknown; dates; ¥-based rates", async () => {
  const { routeBudget, routeDates } = await import("../js/timeline.js");
  const r = cleanRoute({
    rates: { ilsPerJpy: 0.02, usdPerJpy: 0.0065 }, budget: { target: { ils: 10000 } },
    tasks: [{ text: "Pay the inn", due: "2030-01-20", urgent: true }, { text: "Insurance" }, { text: "" }],
    legs: [
      { id: "f", from: "2030-04-01", kind: "flight", status: "booked", place: "Flight", priceUnknown: true },
      { id: "a", from: "2030-04-01", to: "2030-04-03", status: "booked", place: "Inn A", price: { jpy: 50000 }, freeCancelUntil: "2030-03-25", payHow: "At check-in" },
      { id: "b", from: "2030-04-03", to: "2030-04-05", status: "waiting", place: "Inn B", price: { jpy: 30000 }, payBy: "2030-01-20" },
      { id: "c", from: "2030-04-05", to: "2030-04-07", status: "open", place: "Town C", options: [{ name: "C1", price: { jpy: 40000 } }] },
      { id: "d", from: "2030-04-07", status: "open", place: "Town D" },
    ],
  });
  assert.equal(r.tasks.length, 2, "empty tasks dropped");
  assert.ok(Math.abs(r.rates.jpyPerUsd - 153.846) < 0.01);
  const b = routeBudget(r);
  assert.equal(Math.round(b.booked.jpy), 50000);
  assert.equal(Math.round(b.booked.ils), 1000, "¥50,000 × 0.02");
  assert.equal(Math.round(b.provisional.jpy), 30000);
  assert.equal(Math.round(b.known.ils), 1600);
  assert.equal(Math.round(b.estimates.jpy), 40000);
  assert.equal(b.noQuote, 1);
  assert.deepEqual(b.unknown.map((l) => l.id), ["f"]);
  assert.equal(b.target.ils, 10000);
  const dates = routeDates(r, "2030-01-01").map((d) => d.date);
  assert.deepEqual(dates, ["2030-01-20", "2030-01-20", "2030-03-25"]);
  assert.deepEqual(routeDates(r, "2030-02-01").map((d) => d.date), ["2030-03-25"], "past dates drop off");
});

test("kids don't get the budget, tasks or payment details; the Wallet counts booked route costs", async () => {
  const { bookedFromTimeline } = await import("../api/wallet.js");
  const route = cleanRoute({
    rates: { ilsPerJpy: 0.02, usdPerJpy: 0.0065 }, budget: { target: { ils: 10000 } }, tasks: [{ text: "Pay the inn" }],
    legs: [
      { id: "a", from: "2030-04-01", status: "booked", kind: "flight", place: "Flight A", price: { jpy: 40000 } },
      { id: "b", from: "2030-04-02", status: "waiting", place: "Inn B", price: { jpy: 30000 }, payBy: "2030-01-20", extra: "maybe +¥2,000" },
      { id: "c", from: "2030-04-03", status: "open", place: "Inn C", price: { jpy: 99000 } },
    ],
  });
  await call("POST", { body: { action: "route", route } });
  const k = (await call("GET", { cookie: kid })).body.timeline.route;
  assert.equal(k.budget, null);
  assert.deepEqual(k.tasks, []);
  assert.equal(k.legs[1].payBy, undefined);
  assert.equal(k.legs[1].extra, undefined);

  const booked = bookedFromTimeline({ items: [], route }, { ilsPer: { ILS: 1, JPY: 0.025 } });
  assert.deepEqual(booked.map((x) => [x.id, x.category, x.ils, !!x.provisional]), [["route-a", "flights", 1000, false], ["route-b", "stay", 750, true]], "live rate wins; open legs don't count");
  const noLive = bookedFromTimeline({ items: [], route }, { ilsPer: { ILS: 1 } });
  assert.equal(noLive[0].ils, 800, "falls back to the route's own rate");
});
