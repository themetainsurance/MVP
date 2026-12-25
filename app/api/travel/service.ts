import "server-only";
import { z } from "zod";
import { plan, day, type Trip } from "../../travel/model";

const qa = "https://qa.squaremouth.com/graphql";
const production = "https://www.squaremouth.com/graphql";
export function settings(env: NodeJS.ProcessEnv) {
  const live = env.VERCEL_ENV === "production";
  const endpoint = live ? production : qa;
  const aid = env.SQUAREMOUTH_AFFILIATE_ID || "24314";
  if (
    !/^24314(-[A-Za-z0-9]{4})?$/.test(aid) ||
    env.SQUAREMOUTH_API_URL !== endpoint ||
    !env.SQUAREMOUTH_API_TOKEN
  )
    throw Error("Configuration unavailable");
  return { endpoint, aid, token: env.SQUAREMOUTH_API_TOKEN };
}
export function attributed(link: string, endpoint: string, aid: string) {
  try {
    const url = new URL(link);
    const ids = url.searchParams.getAll("aid");
    return (
      link === link.trim() &&
      !url.username &&
      !url.password &&
      url.origin === new URL(endpoint).origin &&
      ids.length === 1 &&
      ids[0] === aid
    );
  } catch {
    return false;
  }
}
export const mutation = `mutation SingleTrip($quote: CreateSingleTripQuoteInput!) {
 createSingleTripQuote(quote: $quote) {
 productQuotes {
 productCode productName premium purchaseUrl certificateUrl provisoText
 provider { name mediumLogoUrl averageOverallRating reviewsCount }
 coverages { benefitCode benefitName coverageText coverageLongText coverageSummary coverageLevel isCovered }
 }
 }
}`;
const response = z.object({
  errors: z.array(z.unknown()).max(0).optional(),
  data: z.object({
    createSingleTripQuote: z.object({ productQuotes: z.array(plan) }),
  }),
});
export type Contract = {
  authorization: (token: string) => string;
  currency: string;
};
export async function quote(
  input: Trip,
  config: ReturnType<typeof settings>,
  contract: Contract,
  send = fetch,
) {
  const { endpoint, aid, token } = config;
  const now = Date.now();
  const result = await send(endpoint, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/json",
      Authorization: contract.authorization(token),
    },
    body: JSON.stringify({
      query: mutation,
      variables: {
        quote: {
          ...input,
          tripCostType: "TOTAL_TRIP_COST",
          affiliateReferralCode: aid,
        },
      },
    }),
  });
  if (!result.ok) throw Error("Unavailable");
  const raw = await result.text();
  if (raw.includes(token)) throw Error("Unsafe response");
  const plans = response.parse(JSON.parse(raw)).data.createSingleTripQuote
    .productQuotes;
  if (plans.some((p) => !attributed(p.purchaseUrl, endpoint, aid)))
    throw Error("Invalid attribution");
  return {
    plans,
    currency: contract.currency,
    expires: Math.min(now + 15 * 60000, Date.parse(day(now)) + 86400000),
  };
}
