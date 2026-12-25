import { test } from "node:test";
import assert from "node:assert/strict";
import { trip, event, annual, day } from "../app/travel/model";
import { settings, attributed, quote } from "../app/api/travel/service";
import { fallback } from "../app/api/travel/contract";
import { POST } from "../app/api/travel/route";
const qa = "https://qa.squaremouth.com/graphql";
const input = trip.parse({
  residentCountryCode: "US",
  residentRegionCode: "FL",
  citizenCountryCode: "US",
  destinationCountryCode: "IT",
  depositDate: day(),
  departureDate: day(Date.now() + 86400000 * 45),
  returnDate: day(Date.now() + 86400000 * 52),
  travelers: [{ age: 42 }, { age: 8 }],
  tripCost: 2700,
  hasPaymentsLeft: true,
});
const config = { endpoint: qa, aid: "24314", token: "__test_secret__" };
test("rejects additional personal fields, invalid dates and caller attribution", () => {
  for (const patch of [
    { email: "a" },
    { travelers: [{ age: -1 }] },
    { travelers: [] },
    { residentRegionCode: undefined },
    { residentCountryCode: "ZZ" },
    { affiliateReferralCode: "other" },
    { tripCost: 2.1 },
    { returnDate: day() },
    { departureDate: "2030-02-30" },
    { hasPaymentsLeft: "true" },
  ])
    assert.equal(trip.safeParse({ ...input, ...patch }).success, false);
});
test("isolates preview credentials from production", () => {
  const env = {
    NODE_ENV: "test" as const,
    SQUAREMOUTH_API_URL: qa,
    SQUAREMOUTH_API_TOKEN: config.token,
  };
  assert.deepEqual(settings(env), config);
  assert.throws(() => settings({ ...env, VERCEL_ENV: "production" }));
  assert.throws(() =>
    settings({
      ...env,
      SQUAREMOUTH_API_URL: "https://www.squaremouth.com/graphql",
    }),
  );
  assert.throws(() =>
    settings({ ...env, SQUAREMOUTH_AFFILIATE_ID: "invalid" }),
  );
});
test("strict purchase attribution", () => {
  for (const href of [
    "https://qa.squaremouth.com",
    "https://qa.squaremouth.com/?aid=2",
    "https://qa.squaremouth.com/?aid=24314&aid=2",
    "https://www.squaremouth.com/?aid=24314",
    "https://qa.squaremouth.com.evil.example/?aid=24314",
    "javascript:alert(1)",
  ])
    assert.equal(attributed(href, qa, "24314"), false);
  assert.ok(
    attributed("https://qa.squaremouth.com/?a=1&aid=24314", qa, "24314"),
  );
});
test("only allowlisted funnel fields, no sales", () => {
  assert.ok(
    event.safeParse({ action: "purchase_click", source: "direct" }).success,
  );
  for (const action of ["sale", "purchase", "quote_success"])
    assert.ok(!event.safeParse({ action, source: "direct" }).success);
  assert.ok(
    !event.safeParse({ action: "purchase_click", source: "direct", age: 32 })
      .success,
  );
});
test("server-only header, no redirects, total cost, minimal output, midnight expiry", async () => {
  const contract = { authorization: (t: string) => t, currency: "USD" };
  const res = await quote(input, config, contract, async (url, init) => {
    assert.equal(url, qa);
    assert.equal(new Headers(init?.headers).get("authorization"), config.token);
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.variables.quote, {
      ...input,
      tripCostType: "TOTAL_TRIP_COST",
      affiliateReferralCode: "24314",
    });
    return Response.json({
      data: {
        createSingleTripQuote: { productQuotes: [], tripDetails: input },
      },
    });
  });
  assert.deepEqual(res.plans, []);
  assert.ok(res.expires <= Date.parse(day()) + 86400000);
  assert.ok(!("tripDetails" in res));
  for (const value of [
    { errors: [{ message: config.token }] },
    { errors: [{}], data: { createSingleTripQuote: { productQuotes: [] } } },
    {},
  ])
    await assert.rejects(
      quote(input, config, contract, async () => Response.json(value)),
    );
});
test("annual and configurable fallback share no traveller information", () => {
  assert.equal(annual, "https://www.squaremouth.com/plans/annual?aid=24314");
  delete process.env.SQUAREMOUTH_PREFILL;
  delete process.env.VERCEL_ENV;
  assert.equal(
    fallback(input),
    "https://www.squaremouth.com/plans/single-trip?aid=24314",
  );
  process.env.SQUAREMOUTH_PREFILL = JSON.stringify({
    departureDate: "testStart",
    returnDate: "testEnd",
    tripCost: "testCost",
    dateFormat: "YYYY-MM-DD",
  });
  assert.deepEqual(Object.fromEntries(new URL(fallback(input)).searchParams), {
    aid: "24314",
    testStart: input.departureDate,
    testEnd: input.returnDate,
    testCost: "2700",
  });
  delete process.env.SQUAREMOUTH_PREFILL;
});
test("route guards and safe 503, then rate limit", async () => {
  delete process.env.SQUAREMOUTH_API_TOKEN;
  const send = (origin = "https://example.org") =>
    POST(
      new Request("https://example.org/api/travel", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          "content-length": String(JSON.stringify(input).length),
        },
        body: JSON.stringify(input),
      }),
    );
  assert.equal((await send("https://example.net")).status, 403);
  for (let i = 0; i < 8; i++) {
    const response = await send();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { fallback: fallback(input) });
  }
  assert.equal((await send()).status, 429);
});

test("analytics requests use a separate quota after query normalization", async () => {
  for (const query of ["?event", "?event="]) {
    const body = JSON.stringify({ action: "quote_start", source: "direct" });
    const result = await POST(
      new Request("https://example.org/api/travel" + query, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": String(body.length),
          origin: "https://example.org",
          dnt: "1",
        },
        body,
      }),
    );
    assert.equal(result.status, 200);
  }
});
