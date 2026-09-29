import type { NextConfig } from "next";

/**
 * Baseline security headers for every page Next serves. They're safe for this app as it stands:
 *  - nosniff: the browser never guesses a script/stylesheet type from content.
 *  - Referrer-Policy: share and review pages carry their access token in the path (/share/<token>, /r/<slug>);
 *    another site only ever sees our origin, never the token. (Browsers default to this; saying so pins it.)
 *  - frame-ancestors 'self' + X-Frame-Options: nothing embeds the app from another origin, so no one can frame a
 *    signed-in page to clickjack an Approve, Send or Delete.
 *  - Permissions-Policy: the app uses no camera, microphone or location.
 * A full Content-Security-Policy and HSTS belong on the TLS proxy in front (Caddy), which sees every response —
 * see the frontend security report.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  // Don't advertise the framework (and so which advisories apply) in an X-Powered-By header.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // The app's pages lived under /dashboard until that prefix was dropped (/dashboard/hq → /hq). Old bookmarks, links
  // in emails and notifications sent before then still arrive: the bare /dashboard (the retired home page) goes to
  // HQ, anything under it to the same path without the prefix, query string kept. Checked in order, so the bare one
  // first — `:path*` also matches nothing, and would send /dashboard to the public landing page.
  async redirects() {
    return [
      { source: "/dashboard", destination: "/hq", permanent: false },
      { source: "/dashboard/:path*", destination: "/:path*", permanent: false },
    ];
  },
};

export default nextConfig;
