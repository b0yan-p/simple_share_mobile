// This file can be replaced during build by using the `fileReplacements` array.
// `ng build` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

export const environment = {
  production: false,
  appVersion: '1.0.0',

  // baseAPIUrl: 'http://localhost:5169/api',
  baseAPIUrl: 'https://0lwxdf12-5169.eun1.devtunnels.ms/api',
  // clientUrl: 'http://localhost:4200',

  // baseAPIUrl: 'https://api.shareorb.app/api',
  clientUrl: 'https://shareorb.app',

  firebase: {
    // If we have optional update and user says "Later", we will not show the update prompt again for this many hours.
    optionalUpdateCooldownHours: 0.2,
    // Time (in seconds) of cache expiration for the Remote Config values. If the cache is expired, we will fetch new values from the server.
    remoteConfigCacheExpiration: 0,
  },

  // Web OAuth client id - the audience the backend accepts. Not a secret: an
  google: {
    // idToken is worthless until the backend validates it.
    webClientId: '414539377468-0h230vr1k6ul4no49jjlelevs0enkvh4.apps.googleusercontent.com',
    iosClientId: '414539377468-15j32b080kptledniajtlilrat2s3c78.apps.googleusercontent.com',
  },
};

/*
 * For easier debugging in development mode, you can import the following file
 * to ignore zone related error stack frames such as `zone.run`, `zoneDelegate.invokeTask`.
 *
 * This import should be commented out in production mode because it will have a negative impact
 * on performance if an error is thrown.
 */
// import 'zone.js/plugins/zone-error';  // Included with Angular CLI.
