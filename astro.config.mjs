import { defineConfig } from "astro/config";

export default defineConfig({
  site: process.env.SITE_URL || "https://engr-guides.vercel.app",
  build: { inlineStylesheets: "always" },
  // Keep scripts in files so the Content Security Policy can stay strict.
  vite: { build: { assetsInlineLimit: 0 } },
  devToolbar: { enabled: false },
});
