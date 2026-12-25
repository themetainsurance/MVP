import { FlatCompat } from "@eslint/eslintrc";
const config = new FlatCompat().extends(
  "next/core-web-vitals",
  "next/typescript",
);
export default config;
// Existing pages use ordinary anchors for full page navigation.
config.push({ rules: { "@next/next/no-html-link-for-pages": "warn" } });
