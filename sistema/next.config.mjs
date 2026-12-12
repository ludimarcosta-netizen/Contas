/** @type {import("next").NextConfig} */
const config = {
  poweredByHeader: false,
  images: {
    localPatterns: [
      { pathname: "/_next/static/media/**", search: "" },
      { pathname: "/logos/*" },
    ],
  },
  experimental: { serverActions: { bodySizeLimit: "31mb" } },
  async redirects() {
    return [{
      source: "/:path*",
      has: [
        { type: "host", value: "contas.chapadaodoceu.go.gov.br" },
        { type: "header", key: "cf-visitor", value: '.*"scheme"\\s*:\\s*"http".*' },
      ],
      destination: "https://contas.chapadaodoceu.go.gov.br/:path*",
      permanent: true,
    }];
  },
};
export default config;
