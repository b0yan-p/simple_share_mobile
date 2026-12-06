import { bootstrapApplication } from '@angular/platform-browser';
import {
  PreloadAllModules,
  RouteReuseStrategy,
  provideRouter,
  withPreloading,
} from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular/standalone';

import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SplashScreen } from '@capacitor/splash-screen';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { AuthBootstrapService } from './app/auth/services/auth-bootstrap.service';
import { DeletedAccountCleanup } from './app/auth/services/deleted-account-cleanup.service';
import { authInterceptor } from './app/core/interceptors/auth-interceptor.interceptor';
import { GlobalErrorHandler } from './app/core/services/global-error-handler';
import { ShareOrbIdbService } from './app/core/services/shareorb-idb.service';

import { AppUpdateService } from './app/core/services/app-update.service';

bootstrapApplication(AppComponent, {
  providers: [
    provideZoneChangeDetection(),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideBrowserGlobalErrorListeners(),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // Only the chevron in headers: on iOS Ionic defaults the back button label
    // to "Back", which does not belong in this design.
    provideIonicAngular({ backButtonText: '' }),
    provideRouter(routes, withPreloading(PreloadAllModules)),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAppInitializer(() => {
      const updates = inject(AppUpdateService);
      console.log('[AppUpdate] Initializer started');
      // Evaluate the persisted policy before rendering; remote work is background only.
      return updates.initialize().then(() => {
        console.log('[AppUpdate] Initializer in than');
        void updates.checkForUpdate();
      });
    }),
    provideAppInitializer(() => {
      const boot = inject(AuthBootstrapService);
      const cleanup = inject(DeletedAccountCleanup);
      const idb = inject(ShareOrbIdbService);
      return (async () => {
        await firstValueFrom(boot.init());
        if (cleanup.pending) {
          await cleanup.recover();
          // Navigation starts a new bootstrap on welcome.
          return new Promise<void>(() => {});
        }
        await firstValueFrom(idb.initialize());
      })();
    }),
  ],
}).catch((error: unknown) => {
  console.error('Application startup failed', error);
  // A failed initializer cannot leave the native launch screen over an empty WebView.
  document.body.innerHTML = `<main style="min-height:100vh;display:grid;place-content:center;gap:1rem;text-align:center;background:#f7f6fb;color:#1a1640;font-family:system-ui,sans-serif"><p>ShareOrb could not start.</p><button type="button" style="font:inherit;padding:.75rem 1rem" onclick="location.reload()">Try again</button></main>`;
  void SplashScreen.hide().catch((hideError: unknown) =>
    console.error('Could not hide the native splash screen', hideError),
  );
});
