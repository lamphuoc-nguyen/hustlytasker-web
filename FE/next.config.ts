import type { NextConfig } from "next";

/**
 * Baseline security headers for every page Next serves. They're safe for this app as it stands:
 *  - nosniff: the browser never guesses a script/stylesheet type from content.
 *  - Referrer-Policy: share and review pages carry their access token in the path (/share/<token>, /r/<slug>);
 *    another site only ever sees our origin, never the token. (Browsers default to this; saying so pins it.)
 *  - frame-ancestors 'self' + X-Frame-Options: nothing embeds the app from another origin, so no one can frame a
 *    signed-in page to clickjack an Approve, Send or Delete.
 *  - Permissions-Policy: the app uses no camera or location. The microphone is the review composer's voice notes, on this
 *    origin only; `microphone=()` would make the browser refuse them before it even asks the user.
 * A full Content-Security-Policy and HSTS belong on the TLS proxy in front (Caddy), which sees every response —
 * see the frontend security report.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), browsing-topics=()" },
];

/**
 * The API's notification links point at the top-level routes (/hq/..., /projects/..., /discussions — API commit 018fd79),
 * while these pages still live under /dashboard. Both link shapes have to open the page until the routes move up for good
 * (web commit 09771e2, a later release). Temporary (307) so nothing caches the old shape; the query string is kept.
 */
const NOTIFICATION_LINK_REDIRECTS = [
  { source: "/hq/:path*", destination: "/dashboard/hq/:path*", permanent: false },
  { source: "/projects/:path*", destination: "/dashboard/projects/:path*", permanent: false },
  { source: "/discussions", destination: "/dashboard/discussions", permanent: false },
];

/**
 * Paddle's pages moved out of the dashboard so a signed-out customer can reach them. The old checkout path stays valid
 * (PADDLE_CHECKOUT_URL and Paddle's default payment link may still point at it; the `_ptxn` query string is kept), and
 * the /legal/* spellings of the legal pages land on the real ones.
 */
const PUBLIC_PAGE_REDIRECTS = [
  { source: "/dashboard/settings/billing/checkout", destination: "/checkout", permanent: false },
  { source: "/legal/terms", destination: "/terms", permanent: false },
  { source: "/legal/refund", destination: "/refund", permanent: false },
  { source: "/privacy", destination: "/legal/privacy", permanent: false },
];

const nextConfig: NextConfig = {
  // Self-contained server (.next/standalone) for the Docker image: `node server.js`, no node_modules install at runtime.
  output: "standalone",
  // Don't advertise the framework (and so which advisories apply) in an X-Powered-By header.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  async redirects() {
    return [...NOTIFICATION_LINK_REDIRECTS, ...PUBLIC_PAGE_REDIRECTS];
  },
};

export default nextConfig;
