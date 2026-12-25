import "server-only";
import { z } from "zod";
import type { Trip } from "../../travel/model";
import type { Contract } from "./service";

// Supply the exact partner-approved format. Never infer a Bearer or Basic scheme.
export function partnerContract(): Contract {
  const template = process.env.SQUAREMOUTH_AUTHORIZATION_TEMPLATE;
  const currency = process.env.SQUAREMOUTH_PREMIUM_CURRENCY;
  if (
    !template ||
    !/^[-A-Za-z0-9 ="]*\{token\}"?$/.test(template) ||
    !currency ||
    !/^[A-Z]{3}$/.test(currency)
  )
    throw Error("Partner guide required");
  return {
    authorization: (token) => template.replace("{token}", () => token),
    currency,
  };
}
const key = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_[\]-]*$/);
const prefill = z.strictObject({
  departureDate: key,
  returnDate: key,
  tripCost: key,
  dateFormat: z.enum(["YYYY-MM-DD", "MM/DD/YYYY"]),
});
export function fallback(input: Trip) {
  const url = new URL(
    "https://www.squaremouth.com/plans/single-trip?aid=24314",
  );
  const aid = process.env.SQUAREMOUTH_AFFILIATE_ID;
  if (
    process.env.VERCEL_ENV === "production" &&
    aid &&
    /^24314-[A-Za-z0-9]{4}$/.test(aid)
  )
    url.searchParams.set("aid", aid);
  try {
    const config = prefill.parse(
      JSON.parse(process.env.SQUAREMOUTH_PREFILL || "null"),
    );
    if (
      new Set(
        ["aid", config.departureDate, config.returnDate, config.tripCost].map(
          (k) => k.toLowerCase(),
        ),
      ).size !== 4
    )
      return url.href;
    const format = (date: string) =>
      config.dateFormat === "YYYY-MM-DD"
        ? date
        : date.replace(/^(\d+)-(\d+)-(\d+)$/, "$2/$3/$1");
    url.searchParams.set(config.departureDate, format(input.departureDate));
    url.searchParams.set(config.returnDate, format(input.returnDate));
    url.searchParams.set(config.tripCost, String(input.tripCost));
  } catch {
    /* Omit trip data unless all parameter names and formats are confirmed. */
  }
  return url.href;
}
