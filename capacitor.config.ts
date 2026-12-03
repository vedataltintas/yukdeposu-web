import type { CapacitorConfig } from "@capacitor/cli";

// Native Android/iOS mobile shell for the ulax app.
// The app is a TanStack Start SSR app; the mobile shell loads the published
// Lovable web app inside a native WebView so SSR keeps working and every
// web "Update" also refreshes the mobile app.
const config: CapacitorConfig = {
  appId: "com.ulax.app",
  appName: "ulax",
  webDir: "dist",
  server: {
    // Published production URL. Update this if you attach a custom domain
    // (e.g. https://ulax.com.tr) or want to point at the preview build.
    url: "https://elogiaicom.lovable.app",
    cleartext: false,
    androidScheme: "https",
  },
  ios: {
    contentInset: "always",
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
