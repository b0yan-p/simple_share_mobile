import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { App, URLOpenListenerEvent } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { catchError, combineLatest, filter, forkJoin, of, switchMap, takeUntil } from 'rxjs';
import { DeletedAccountCleanup } from './auth/services/deleted-account-cleanup.service';
import { PendingInvitationService } from './auth/services/pending-invitation.service';
import { TokenStorageService } from './auth/services/token-storage.service';
import { AppUpdateComponent } from './core/components/app-update/app-update.component';
import { NetworkService } from './core/services/network.service';
import { ShareOrbIdbService } from './core/services/shareorb-idb.service';
import { ExpenseFacade } from './features/expenses/services/expense-facade.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, AppUpdateComponent],
})
export class AppComponent implements OnInit {
  private readonly networkService = inject(NetworkService);
  private readonly cleanup = inject(DeletedAccountCleanup);
  private readonly idb = inject(ShareOrbIdbService);
  private readonly expenseFacade = inject(ExpenseFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly session = inject(TokenStorageService);
  private readonly invitations = inject(PendingInvitationService);
  private readonly token$ = toObservable(this.session.token);
  private readonly online$ = toObservable(this.networkService.isOnline);

  ngOnInit(): void {
    void this.initStatusBar();
    void this.initDeepLinks();

    forkJoin([this.networkService.initialize(), this.idb.initialize()])
      .pipe(
        switchMap(() => combineLatest([this.online$, this.token$])),
        filter(([online]) => online && this.session.isAuthenticated()),
        switchMap(() => this.idb.initialize()),
        switchMap(() =>
          this.expenseFacade.syncPendingExpenses().pipe(catchError(() => of(void 0))),
        ),
        takeUntil(this.idb.ended),
        takeUntil(this.cleanup.ended),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  /**
   * appUrlOpen handles a link while the app is running. getLaunchUrl handles a
   * cold start if the event fired before the listener was registered.
   */
  private async initDeepLinks(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      return;
    }

    const listener = await App.addListener('appUrlOpen', (event: URLOpenListenerEvent) =>
      this.followDeepLink(event.url),
    );
    if (this.destroyRef.destroyed) {
      await listener.remove();
      return;
    }
    this.destroyRef.onDestroy(() => {
      void listener.remove();
    });

    try {
      if (sessionStorage.getItem('ignore-launch-url-on-reload') === '1') {
        sessionStorage.removeItem('ignore-launch-url-on-reload');
        return;
      }
    } catch {
      // Storage availability must not prevent cold-start links.
    }

    const launch = await App.getLaunchUrl();
    if (launch?.url) this.followDeepLink(launch.url);
  }

  /**
   * Reset links carry credentials in the fragment and open without updating browser history.
   */
  private followDeepLink(url: string): void {
    try {
      const { origin, pathname, search, hash } = new URL(url);
      if (origin !== 'https://shareorb.app') {
        return;
      }

      if (
        !/^\/join\/[A-Za-z0-9_-]{22}$/.test(pathname) &&
        pathname !== '/verify-email' &&
        pathname !== '/reset-password'
      ) {
        return;
      }

      this.invitations.remember(pathname);
      if (pathname === '/reset-password') {
        void this.router.navigateByUrl(`${pathname}${hash}`, { skipLocationChange: true });
        return;
      }

      void this.router.navigateByUrl(`${pathname}${search}`);
    } catch {
      // A malformed URL is nothing the app can act on.
    }
  }

  /**
   * The app UI is always light, so force dark status bar icons/text. Without
   * this, a phone in dark mode uses light (white) icons that are invisible on
   * our light background. Style.Light = dark content for light backgrounds.
   */
  private async initStatusBar(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      return;
    }

    try {
      await StatusBar.setStyle({ style: Style.Light });
    } catch {
      // StatusBar is unavailable on some platforms; safe to ignore.
    }
  }
}
