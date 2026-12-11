/** @type {import("next").NextConfig} */
const config = { poweredByHeader: false, experimental: { serverActions: { bodySizeLimit: "6mb" } } };
export default config;
