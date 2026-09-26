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
};

export default nextConfig;
