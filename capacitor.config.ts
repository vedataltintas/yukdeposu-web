import type { CapacitorConfig } from "@capacitor/cli";

// iOS (and Android) shell for the Vite SPA in this repo.
// The WebView loads the published site. CAPACITOR_SERVER_URL overrides the
// address for a preview or local tunnel without editing this file.
const remoteUrl = process.env.CAPACITOR_SERVER_URL || "https://yukdeposu.com";

const config: CapacitorConfig = {
  appId: "com.ulax.app",
  appName: "ulax",
  webDir: "dist",
  server: remoteUrl
    ? {
        url: remoteUrl,
        cleartext: remoteUrl.startsWith("http://"),
        androidScheme: "https",
        iosScheme: "https",
      }
    : {
        androidScheme: "https",
        iosScheme: "https",
      },
  ios: {
    // Safe-area padding is applied in CSS so the notch is not inset twice.
    contentInset: "never",
    backgroundColor: "#f4f7fb",
    scrollEnabled: true,
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1200,
      backgroundColor: "#0B1F3A",
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: true,
      style: "LIGHT",
      backgroundColor: "#f4f7fb",
    },
    Keyboard: {
      resize: "body",
      resizeOnFullScreen: true,
    },
  },
};

export default config;
