"use client";
import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  annual,
  countries,
  day,
  regions,
  offers,
  trip,
  type Offers,
  type events,
} from "./model";
import Results from "./Results";
import styles from "./travel.module.css";

function channel() {
  const host = document.referrer ? new URL(document.referrer).hostname : "";
  const tag = new URLSearchParams(location.search)
    .get("utm_source")
    ?.toLowerCase();
  if (tag === "google" || /(^|\.)google\.com$/.test(host)) return "google";
  if (tag === "bing" || /(^|\.)bing\.com$/.test(host)) return "bing";
  if (
    ["meta", "facebook", "instagram"].includes(tag || "") ||
    /(^|\.)(facebook|instagram)\.com$/.test(host)
  )
    return "meta";
  return host === location.hostname
    ? "internal"
    : host || tag
      ? "referral"
      : "direct";
}
function track(action: (typeof events)[number]) {
  if (navigator.doNotTrack === "1") return;
  void fetch("/api/travel?event", {
    method: "POST",
    referrerPolicy: "origin",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({ action, source: channel() }),
  }).catch(() => {});
}
function Disclosure() {
  return (
    <p className={styles.note}>
      We may earn a commission if you purchase through our Squaremouth links.
      Squaremouth and its licensed partners handle payment, advice, underwriting
      and policy issuance.{" "}
      <a href="/affiliate-disclosure">Affiliate disclosure</a>
    </p>
  );
}
const options = countries.map(([code, name]) => (
  <option key={code} value={code}>
    {name}
  </option>
));
type Initial = {
  destination: string;
  departureDate: string;
  returnDate: string;
};
export default function Comparison({ initial }: { initial: Initial }) {
  const [residence, setResidence] = useState("");
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<Offers>();
  const [message, setMessage] = useState("");
  const [fallback, setFallback] = useState("");
  const [today, setToday] = useState(day);
  const started = useRef(false);
  const request = useRef<AbortController | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const destination = countries.find(([code, name]) =>
    [code, name].some(
      (v) => v.toLowerCase() === initial.destination.toLowerCase(),
    ),
  )?.[0];
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (data || message) result.current?.focus();
  }, [data, message]);
  useEffect(() => {
    const expire = () => {
      setToday(day());
      if (data && Date.now() >= data.expires) {
        setData(undefined);
        setMessage("Prices have expired. Request fresh quotes to continue.");
      }
    };
    const timer = setTimeout(
      expire,
      Math.max(0, (data?.expires ?? Date.parse(today) + 86400000) - Date.now()),
    );
    window.addEventListener("pageshow", expire);
    document.addEventListener("visibilitychange", expire);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", expire);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [data, today]);
  function clear() {
    setData(undefined);
    setMessage("");
    setFallback("");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    clear();
    const form = new FormData(e.currentTarget);
    const { age, tripCost, hasPaymentsLeft, ...fields } =
      Object.fromEntries(form);
    const input = trip.safeParse({
      ...fields,
      tripCost: Number(tripCost),
      hasPaymentsLeft: hasPaymentsLeft === "yes",
      travelers: (age !== undefined ? form.getAll("age") : []).map((v) => ({
        age: Number(v),
      })),
    });
    if (!input.success) {
      setMessage(input.error.issues[0].message);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const response = await fetch("/api/travel", {
        method: "POST",
        referrerPolicy: "origin",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Travel-Source": navigator.doNotTrack === "1" ? "" : channel(),
        },
        body: JSON.stringify(input.data),
      });
      if (response.status === 400) {
        setMessage("Check your dates, cost and ages and try again.");
        return;
      }
      if (response.status === 429) {
        setMessage(
          "Too many requests. Please wait one minute before retrying.",
        );
        setFallback("https://www.squaremouth.com/plans/single-trip?aid=24314");
        return;
      }
      if (!response.ok) {
        const body = await response.json();
        if (
          typeof body.fallback === "string" &&
          body.fallback.startsWith(
            "https://www.squaremouth.com/plans/single-trip?aid=",
          )
        )
          setFallback(body.fallback);
        else throw Error();
        setMessage(
          "Live prices are unavailable. Retry or compare on Squaremouth.",
        );
        return;
      }
      const next = offers.parse(await response.json());
      if (next.expires <= Date.now()) throw Error();
      if (!next.plans.length)
        setMessage(
          "Squaremouth returned no plans for this trip. Check your details.",
        );
      else setData(next);
    } catch {
      setFallback("https://www.squaremouth.com/plans/single-trip?aid=24314");
      setMessage("Unable to load prices. Retry or compare on Squaremouth.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <h2>Compare single-trip plans</h2>
        <a
          href={annual}
          rel="sponsored noreferrer"
          onClick={() => track("annual_click")}
        >
          Annual multi-trip on Squaremouth
        </a>
      </div>
      <Disclosure />
      <form
        method="post"
        action="/api/travel"
        onSubmit={submit}
        onChange={() => {
          clear();
          if (!started.current) {
            started.current = true;
            track("quote_start");
          }
        }}
      >
        <fieldset disabled={busy}>
          <legend>Where are you travelling?</legend>
          <div className={styles.grid}>
            <label>
              Country of residence
              <select
                required
                name="residentCountryCode"
                value={residence}
                onChange={(e) => setResidence(e.target.value)}
              >
                <option value="">Choose country</option>
                {options}
              </select>
            </label>
            {regions[residence] && (
              <label key={residence}>
                {residence === "US"
                  ? "US state or territory"
                  : "Canadian province or territory"}
                <select required name="residentRegionCode">
                  <option value="">Choose region</option>
                  {regions[residence].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Citizenship
              <select required name="citizenCountryCode">
                <option value="">Choose country</option>
                {options}
              </select>
            </label>
            <label>
              Main destination
              <select
                required
                name="destinationCountryCode"
                key={destination}
                defaultValue={destination || ""}
              >
                <option value="">Choose country</option>
                {options}
              </select>
            </label>
            <label>
              Departure date
              <input
                type="date"
                name="departureDate"
                min={today}
                required
                defaultValue={initial.departureDate}
              />
            </label>
            <label>
              Return date
              <input
                type="date"
                name="returnDate"
                min={today}
                required
                defaultValue={initial.returnDate}
              />
            </label>
          </div>
          <h3>Trip payments</h3>
          <div className={styles.grid}>
            <label>
              Total trip cost (whole US dollars)
              <input
                name="tripCost"
                type="number"
                inputMode="numeric"
                min="0"
                max="2147483647"
                required
              />
            </label>
            <label>
              Initial deposit date
              <input type="date" name="depositDate" required max={today} />
            </label>
            <label>
              Payments remaining?
              <select name="hasPaymentsLeft" required>
                <option value="">Choose an answer</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
          </div>
          <h3>Travellers</h3>
          <div className={styles.grid}>
            <label>
              Number of travellers
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
              >
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i}>{i + 1}</option>
                ))}
              </select>
            </label>
            {Array.from({ length: count }, (_, i) => (
              <label key={i}>
                Traveller {i + 1} age today
                <input
                  required
                  type="number"
                  name="age"
                  min="0"
                  max="120"
                  inputMode="numeric"
                />
              </label>
            ))}
          </div>
          <p>
            By requesting quotes, you agree to share these details with
            Squaremouth. <a href="/privacy">Privacy</a> ·{" "}
            <a href="/terms">Terms</a>
          </p>
          <button type="submit">
            {busy ? "Checking prices…" : "Get fresh quotes"}
          </button>
        </fieldset>
      </form>
      <div ref={result} tabIndex={-1} aria-live="polite" aria-busy={busy}>
        {message && <p>{message}</p>}
        {fallback && (
          <a
            href={fallback}
            rel="sponsored noreferrer"
            onClick={() => track("fallback_click")}
          >
            Continue on Squaremouth
          </a>
        )}
        {data && (
          <>
            <h2>Single-trip results</h2>
            <Disclosure />
            <Results data={data} track={track} />
          </>
        )}
      </div>
    </div>
  );
}
