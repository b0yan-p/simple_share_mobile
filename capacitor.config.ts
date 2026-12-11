import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.shareorb',
  appName: 'ShareOrb',
  webDir: 'www',
  ios: {
    scheme: 'ShareOrb',
  },
  plugins: {
    SocialLogin: {
      providers: {
        facebook: false,
        twitter: false,
      },
    },
    SplashScreen: {
      launchAutoHide: false,
      launchFadeOutDuration: 200,
      backgroundColor: '#f7f6fb',
      showSpinner: false,
    },
  },
};

export default config;
