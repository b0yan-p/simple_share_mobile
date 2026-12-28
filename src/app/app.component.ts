import { PushService } from 'src/app/core/services/push.service';
import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { App, URLOpenListenerEvent } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { catchError, combineLatest, filter, forkJoin, of, switchMap, takeUntil } from 'rxjs';
import { DeletedAccountCleanup } from './auth/services/deleted-account-cleanup.service';
import { invitationReturnUrl } from './auth/services/invitation-navigation';
import { PendingInvitationService } from './auth/services/pending-invitation.service';
import { TokenStorageService } from './auth/services/token-storage.service';
import { AppUpdateComponent } from './core/components/app-update/app-update.component';
import { AndroidBackService } from './core/services/android-back.service';
import { NetworkService } from './core/services/network.service';
import { ShareOrbIdbService } from './core/services/shareorb-idb.service';
import { ExpenseFacade } from './features/expenses/services/expense-facade.service';
import { ToastHostComponent } from './shared/components/stacked-toast/stacked-toast.component';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, ToastHostComponent, AppUpdateComponent],
})
export class AppComponent implements OnInit {
  readonly push = inject(PushService);
  private readonly androidBack = inject(AndroidBackService);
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
  private routeActivated = false;
  private launchLinkSettled = !Capacitor.isNativePlatform();
  private splashDismissed = false;

  ngOnInit(): void {
    this.androidBack.start();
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

  onRouteActivated(): void {
    this.routeActivated = true;
    this.dismissSplashWhenReady();
  }

  private dismissSplashWhenReady(): void {
    if (!this.routeActivated || !this.launchLinkSettled || this.splashDismissed) return;
    this.splashDismissed = true;
    this.push.start();
    // Let Ionic attach and paint the activated view before removing the native cover.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        void SplashScreen.hide().catch((error: unknown) =>
          console.error('Could not hide the native splash screen', error),
        );
      });
    });
  }

  /**
   * appUrlOpen handles a link while the app is running. getLaunchUrl handles a
   * cold start if the event fired before the listener was registered.
   */
  private async initDeepLinks(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    try {
      const listener = await App.addListener(
        'appUrlOpen',
        (event: URLOpenListenerEvent) => void this.followDeepLink(event.url),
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
      if (launch?.url) await this.followDeepLink(launch.url, true);
    } catch (error) {
      console.error('Could not initialize deep links', error);
    } finally {
      this.launchLinkSettled = true;
      this.dismissSplashWhenReady();
    }
  }

  /**
   * Reset links carry credentials in the fragment and open without updating browser history.
   */
  private async followDeepLink(url: string, cold = false): Promise<void> {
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

      if (pathname.startsWith('/join/')) {
        const current = this.router.parseUrl(this.router.url);
        if (
          this.router.url.split(/[?#]/, 1)[0] === pathname ||
          (this.router.url.startsWith('/welcome?') &&
            current.queryParams['returnUrl'] === pathname)
        ) {
          return;
        }
        const openingInvite = this.router.currentNavigation()?.initialUrl.toString();
        if (openingInvite?.split(/[?#]/, 1)[0] === pathname) return;
        const invitationReturnTo =
          !cold &&
          this.launchLinkSettled &&
          this.routeActivated &&
          this.session.isAuthenticated()
            ? invitationReturnUrl(this.router.url)
            : undefined;
        this.invitations.remember(pathname);
        await this.router.navigateByUrl(pathname + search, {
          info: { invitationReturnTo },
          // The warm invitation is transient. Keep the existing browser entry.
          skipLocationChange: !!invitationReturnTo || this.router.url.startsWith('/join/'),
          replaceUrl: cold,
        });
        return;
      }
      if (pathname === '/reset-password') {
        await this.router.navigateByUrl(`${pathname}${hash}`, { skipLocationChange: true });
        return;
      }

      await this.router.navigateByUrl(`${pathname}${search}`);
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
