import "server-only";
import { trip, event } from "../../travel/model";
import { quote, settings } from "./service";

import { partnerContract, fallback } from "./contract";
import { isSameOriginRequest } from "../../lib/request-security";
const counters = new Map<string, number>();
let minute = 0;
function limited(request: Request, analytics: boolean) {
  const current = Math.floor(Date.now() / 60000);
  if (current !== minute) {
    minute = current;
    counters.clear();
  }
  const ip =
    process.env.VERCEL === "1"
      ? request.headers.get("x-vercel-forwarded-for")
      : "local";
  const key = String(analytics) + ip;
  const count = (counters.get(key) ?? 0) + 1;
  if (counters.size >= 10000 || count > (analytics ? 60 : 8)) return true;
  counters.set(key, count);
  return false;
}
function reply(status: number, data: unknown = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
}
export async function POST(request: Request) {
  if (
    !isSameOriginRequest(request) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return reply(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply(415);
  if (
    !request.headers.has("content-length") ||
    Number(request.headers.get("content-length")) > 4096
  )
    return reply(413);
  const analytics = new URL(request.url).searchParams.has("event");
  if (limited(request, analytics)) return reply(429);
  const body = await request.json().catch(() => null);
  if (analytics) {
    const parsed = event.safeParse(body);
    if (!parsed.success) return reply(400);
    if (request.headers.get("dnt") !== "1")
      console.info("travel_funnel", parsed.data);
    return reply(200);
  }
  const input = trip.safeParse(body);
  if (!input.success) return reply(400);
  try {
    const result = await quote(
      input.data,
      settings(process.env),
      partnerContract(),
    );
    const source = event.shape.source.safeParse(
      request.headers.get("x-travel-source"),
    );
    if (source.success && request.headers.get("dnt") !== "1")
      console.info("travel_funnel", {
        action: "quote_success",
        source: source.data,
      });
    return reply(200, result);
  } catch {
    return reply(503, { fallback: fallback(input.data) });
  }
}
