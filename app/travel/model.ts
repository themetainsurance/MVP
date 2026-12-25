import iso from "i18n-iso-countries";
import en from "i18n-iso-countries/langs/en.json";
import { z } from "zod";
iso.registerLocale(en);
export const countries = Object.entries(
  iso.getNames("en", { select: "official" }),
).sort((a, b) => a[1].localeCompare(b[1], "en"));
export const regions: Record<string, string[]> = {
  US: "AK AL AR AS AZ CA CO CT DC DE FL GA GU HI IA ID IL IN KS KY LA MA MD ME MI MN MO MP MS MT NC ND NE NH NJ NM NV NY OH OK OR PA PR RI SC SD TN TX UT VA VI VT WA WI WV WY".split(
    " ",
  ),
  CA: "AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" "),
};
const country = z
  .string()
  .regex(/^[A-Z]{2}$/)
  .refine((c) => countries.some(([code]) => code === c));
export const day = (time = Date.now()) =>
  new Date(time).toISOString().slice(0, 10);
export const trip = z
  .strictObject({
    residentCountryCode: country,
    residentRegionCode: z.string().optional(),
    citizenCountryCode: country,
    destinationCountryCode: country,
    departureDate: z.iso.date(),
    returnDate: z.iso.date(),
    depositDate: z.iso.date(),
    tripCost: z.int().min(0).max(2147483647),
    hasPaymentsLeft: z.boolean(),
    travelers: z
      .array(z.strictObject({ age: z.int().min(0).max(120) }))
      .min(1)
      .max(10),
  })
  .refine(
    (t) =>
      regions[t.residentCountryCode]?.includes(t.residentRegionCode ?? "") ??
      t.residentRegionCode === undefined,
    "Check your state or province.",
  )
  .refine(
    (t) =>
      t.depositDate <= day() &&
      t.departureDate >= day() &&
      t.returnDate >= t.departureDate,
    "Check your deposit and travel dates.",
  );
export type Trip = z.infer<typeof trip>;
export const annual = "https://www.squaremouth.com/plans/annual?aid=24314";
export const events = [
  "quote_start",
  "plan_select",
  "purchase_click",
  "annual_click",
  "fallback_click",
] as const;
export const event = z.strictObject({
  action: z.enum(events),
  source: z.enum(["google", "bing", "meta", "direct", "referral", "internal"]),
});
export const plan = z.object({
  productCode: z.string().min(1),
  productName: z.string().min(1),
  premium: z.number().nonnegative(),
  purchaseUrl: z.string(),
  certificateUrl: z.string().url().startsWith("https://"),
  provisoText: z.string().nullable(),
  provider: z.object({
    name: z.string().min(1),
    mediumLogoUrl: z.string().nullable(),
    averageOverallRating: z.number().nullable(),
    reviewsCount: z.int().nonnegative().nullable(),
  }),
  coverages: z.array(
    z.object({
      benefitCode: z.string(),
      benefitName: z.string(),
      coverageText: z.string(),
      coverageLongText: z.string(),
      coverageSummary: z.string().nullable(),
      coverageLevel: z.int().nullable(),
      isCovered: z.boolean(),
    }),
  ),
});
export type Plan = z.infer<typeof plan>;
export const offers = z.object({
  plans: z.array(plan),
  currency: z.string().regex(/^[A-Z]{3}$/),
  expires: z.number(),
});
export type Offers = z.infer<typeof offers>;
