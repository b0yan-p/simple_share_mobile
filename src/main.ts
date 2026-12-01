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
import { GlobalErrorHandler } from './app/core/services/global-error-handler';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { AuthBootstrapService } from './app/auth/services/auth-bootstrap.service';
import { authInterceptor } from './app/core/interceptors/auth-interceptor.interceptor';
import { firstValueFrom } from 'rxjs';
import { DeletedAccountCleanup } from './app/auth/services/deleted-account-cleanup.service';
import { SimpleShareIdbService } from './app/core/services/simpleshare-idb.service';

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
      const boot = inject(AuthBootstrapService);
      const cleanup = inject(DeletedAccountCleanup);
      const idb = inject(SimpleShareIdbService);
      return (async () => {
        if (cleanup.pending) {
          await cleanup.recover();
          // Navigation starts a new bootstrap on welcome.
          return new Promise<void>(() => {});
        }
        await Promise.all([firstValueFrom(idb.initialize()), firstValueFrom(boot.init())]);
      })();
    }),
  ],
});
