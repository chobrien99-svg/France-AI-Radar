import type { NextConfig } from "next";
import { embedFrameAncestors } from "./lib/embed/hosts";

const nextConfig: NextConfig = {
  // Profile drafting sends the Claude startup template as its instructions.
  outputFileTracingIncludes: {
    "/api/admin/startups/draft": ["./docs/claude-project/France_AI_Radar_Startup_Template.md"],
  },
  async redirects() {
    // The product page moved from /how-it-works (anchors such as #readiness are kept by the browser).
    return [{ source: "/how-it-works", destination: "/product", permanent: true }];
  },
  async headers() {
    return [
      {
        // Embeds may only be shown inside our own sites (see lib/embed/hosts.ts).
        source: "/embed/:path*",
        headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${embedFrameAncestors()}` }],
      },
      {
        // The public sample briefing is never indexed (the page also sets robots noindex).
        source: "/sample-brief",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default nextConfig;
