export const environment = {
  production: true,
  appVersion: '1.0.0',

  // #region Firebase remote configuration
  // If we have optional update and user says "Later", we will not show the update prompt again for this many hours.
  optionalUpdateCooldownHours: 48,

  // Time (in seconds) of cache expiration for the Remote Config values. If the cache is expired, we will fetch new values from the server.
  remoteConfigCacheExpiration: 7200,
  //#endregion

  baseAPIUrl: 'https://api.shareorb.app/api',
  clientUrl: 'https://api.shareorb.app',

  // Web OAuth client id - the audience the backend accepts. Not a secret: an
  // idToken is worthless until the backend validates it.
  googleClientId: '414539377468-0h230vr1k6ul4no49jjlelevs0enkvh4.apps.googleusercontent.com',
};
