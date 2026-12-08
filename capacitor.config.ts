import type { CapacitorConfig } from "@capacitor/cli";
import { KeyboardResize } from "@capacitor/keyboard";

// Web, iOS and Android unified Capacitor configuration for the Vite SPA.
// The WebView loads the published site; CAPACITOR_SERVER_URL overrides it for
// local development or preview tunnels without editing this file.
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
    backgroundColor: "#f4f7fb",
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1200,
      backgroundColor: "#0B1F3A",
      showSpinner: false,
      androidScaleType: "CENTER_CROP",
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      overlaysWebView: true,
      style: "LIGHT",
      backgroundColor: "#f4f7fb",
    },
    Keyboard: {
      resize: KeyboardResize.Body,
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
    LocalNotifications: {
      smallIcon: "ic_launcher_foreground",
      iconColor: "#0B1F3A",
    },
  },
};

export default config;
