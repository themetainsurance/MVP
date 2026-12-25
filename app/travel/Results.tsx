import { useState } from "react";
import type { Offers, Plan } from "./model";
import styles from "./travel.module.css";

export default function Results({
  data,
  track,
}: {
  data: Offers;
  track: (action: "plan_select" | "purchase_click") => void;
}) {
  const [order, sort] = useState("");
  const [filter, select] = useState("");
  const [selected, compare] = useState<Plan[]>([]);
  const names = new Map(
    data.plans.flatMap((p) =>
      p.coverages.map((c) => [c.benefitCode, c.benefitName] as const),
    ),
  );
  const visible = data.plans.filter(
    (p) =>
      !filter ||
      p.coverages.some((c) => c.benefitCode === filter && c.isCovered),
  );
  if (order)
    visible.sort((a, b) =>
      order === "asc" ? a.premium - b.premium : b.premium - a.premium,
    );
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: data.currency,
    currencyDisplay: "code",
  });
  return (
    <>
      <div className={styles.grid}>
        <label>
          Sort by price
          <select value={order} onChange={(e) => sort(e.target.value)}>
            <option value="">Squaremouth order</option>
            <option value="asc">Lowest first</option>
            <option value="desc">Highest first</option>
          </select>
        </label>
        <label>
          Show plans covering
          <select value={filter} onChange={(e) => select(e.target.value)}>
            <option value="">All benefits</option>
            {Array.from(names, ([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        {visible.length} plans displayed. Select up to three to compare. Final
        prices and terms may change at checkout.
      </p>
      {selected.length > 0 && (
        <div
          tabIndex={0}
          className={styles.scroll}
          role="region"
          aria-label="Selected plan comparison"
        >
          <table>
            <caption>Selected plans</caption>
            <thead>
              <tr>
                <th scope="col">Benefit</th>
                {selected.map((p) => (
                  <th key={p.productCode} scope="col">
                    {p.provider.name} · {p.productName}{" "}
                    <button
                      onClick={() => compare(selected.filter((q) => q !== p))}
                    >
                      Remove
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Premium</th>
                {selected.map((p) => (
                  <td key={p.productCode}>{money.format(p.premium)}</td>
                ))}
              </tr>
              {Array.from(names, ([code, name]) => (
                <tr key={code}>
                  <th scope="row">{name}</th>
                  {selected.map((p) => {
                    const c = p.coverages.find((c) => c.benefitCode === code);
                    return (
                      <td key={p.productCode}>
                        {c ? c.coverageSummary || c.coverageText : "Not listed"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visible.map((p) => (
        <article key={p.productCode}>
          <div className={styles.row}>
            <div>
              {p.provider.mediumLogoUrl?.startsWith("https://") && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  src={p.provider.mediumLogoUrl}
                />
              )}
              <h3>
                {p.provider.name} · {p.productName}
              </h3>
              {p.provider.averageOverallRating !== null && (
                <p>
                  Provider rating {p.provider.averageOverallRating}
                  {p.provider.reviewsCount !== null &&
                    " (" + p.provider.reviewsCount + " reviews)"}
                </p>
              )}
            </div>
            <strong>{money.format(p.premium)}</strong>
          </div>
          {p.provisoText && <p>{p.provisoText}</p>}
          <details>
            <summary>Coverage and limits</summary>
            <dl>
              {p.coverages.map((c) => (
                <div key={c.benefitCode}>
                  <dt>
                    {c.benefitName} · {c.coverageText}
                  </dt>
                  <dd>{c.coverageLongText}</dd>
                </div>
              ))}
            </dl>
          </details>
          <div className={styles.row}>
            <label>
              <input
                type="checkbox"
                checked={selected.includes(p)}
                disabled={!selected.includes(p) && selected.length >= 3}
                onChange={(e) => {
                  if (e.target.checked) {
                    track("plan_select");
                    compare([...selected, p]);
                  } else compare(selected.filter((q) => q !== p));
                }}
              />{" "}
              Compare
            </label>
            <a href={p.certificateUrl} target="_blank" rel="noreferrer">
              Policy document
            </a>
            <a
              className={styles.buy}
              href={p.purchaseUrl}
              rel="noreferrer sponsored"
              onClick={(e) => {
                if (Date.now() >= data.expires) {
                  e.preventDefault();
                  document.dispatchEvent(new Event("visibilitychange"));
                  return;
                }
                track("purchase_click");
              }}
            >
              Continue to Squaremouth
            </a>
          </div>
        </article>
      ))}
    </>
  );
}
