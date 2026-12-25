import { quote, settings } from "../app/api/travel/service";
import { partnerContract } from "../app/api/travel/contract";
import { day, trip } from "../app/travel/model";

async function check() {
  const config = settings(process.env);
  if (config.endpoint !== "https://qa.squaremouth.com/graphql") throw Error();
  const input = trip.parse({
    residentCountryCode: "US",
    residentRegionCode: "FL",
    citizenCountryCode: "US",
    destinationCountryCode: "IT",
    departureDate: day(Date.now() + 45 * 86400000),
    returnDate: day(Date.now() + 54 * 86400000),
    depositDate: day(),
    hasPaymentsLeft: true,
    tripCost: 2700,
    travelers: [{ age: 42 }, { age: 8 }],
  });
  const response = await quote(input, config, partnerContract());
  if (!response.plans.length || !response.plans.some((p) => p.coverages.length))
    throw Error();
  console.info(
    "QA returned validated plans, premiums, policy links, coverage and attributed purchase links. No checkout opened.",
  );
}
check().catch(() => {
  console.error(
    "QA verification incomplete. Check QA configuration, partner contract, eligibility and attribution.",
  );
  process.exitCode = 1;
});
