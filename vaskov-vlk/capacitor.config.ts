import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'sk.vasek.vlk',
  appName: 'Vaškov vlk',
  webDir: 'dist',
  bundledWebRuntime: false,
  backgroundColor: '#08161b',
  android: {
    // Predvolené pre Samsung Galaxy A54: stredná kvalita + adaptácia.
    // WebView používa hardvérovú akceleráciu systému.
  },
  server: {
    androidScheme: 'https'
  }
};

export default config;
