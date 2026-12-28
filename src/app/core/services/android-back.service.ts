import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { NavController, Platform } from '@ionic/angular/standalone';
import { filter } from 'rxjs';
import { androidRootBackAction, EXIT_WINDOW_MS, isExitConfirmed } from './android-back-policy';
const exitSnackbar = registerPlugin<{
  show(options: { duration: number }): Promise<void>;
  dismiss(): Promise<void>;
}>('ExitSnackbar');

// After the Home-origin group page (1), before Ionic's navigation handler (0).
const ROOT_BACK_PRIORITY = 0.5;
const OVERLAYS =
  'ion-alert,ion-action-sheet,ion-loading,ion-modal,ion-picker-legacy,ion-popover';
const OVERLAY_OPEN_EVENTS = [
  'ionAlertWillPresent',
  'ionActionSheetWillPresent',
  'ionLoadingWillPresent',
  'ionModalWillPresent',
  'ionPickerWillPresent',
  'ionPopoverWillPresent',
  'ionToastWillPresent',
  'ionWillOpen',
];

@Injectable({ providedIn: 'root' })
export class AndroidBackService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly nav = inject(NavController);
  private readonly platform = inject(Platform);
  private readonly router = inject(Router);
  private started = false;
  private active = true;
  private exitDeadline?: number;
  private snackbarWork = Promise.resolve();

  start(): void {
    if (
      this.started ||
      !Capacitor.isNativePlatform() ||
      Capacitor.getPlatform() !== 'android'
    ) {
      return;
    }
    this.started = true;

    const back = this.platform.backButton.subscribeWithPriority(ROOT_BACK_PRIORITY, (next) =>
      this.handleBack(next),
    );
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.setExitPrompt());

    const resetOnOverlay = () => this.setExitPrompt();
    for (const event of OVERLAY_OPEN_EVENTS) {
      this.document.addEventListener(event, resetOnOverlay);
    }

    this.destroyRef.onDestroy(() => {
      back.unsubscribe();
      for (const event of OVERLAY_OPEN_EVENTS) {
        this.document.removeEventListener(event, resetOnOverlay);
      }
      this.setExitPrompt();
    });
    void this.watchAppState();
  }

  private async watchAppState(): Promise<void> {
    try {
      const listener = await App.addListener('appStateChange', ({ isActive }) => {
        this.active = isActive;
        if (!isActive) this.setExitPrompt();
      });
      if (this.destroyRef.destroyed) await listener.remove();
      else this.destroyRef.onDestroy(() => void listener.remove());
    } catch (error) {
      console.error('Could not observe Android app state', error);
    }
  }

  private async handleBack(next: () => void): Promise<void> {
    const url = this.router.url;
    const action = androidRootBackAction(url);
    if (!action) {
      next();
      return;
    }

    const overlay = this.presentedOverlay();
    if (overlay) {
      this.setExitPrompt();
      // A non-dismissible overlay such as the permission prompt keeps its existing behavior.
      if (!overlay.backdropDismiss) {
        next();
      } else {
        // Ionic can skip its overlay handler when a toast is above the dialog.
        void overlay.dismiss(undefined, 'backdrop');
      }
      return;
    }

    if (!this.active || this.router.currentNavigation()) return;

    // At these roots, ask Ionic to pop once, including any parent outlet.
    // Its registered Back callback starts an async pop without awaiting it.
    if (await this.nav.pop()) return;
    if (
      !this.active ||
      this.router.url !== url ||
      this.router.currentNavigation() ||
      this.presentedOverlay()
    ) {
      return;
    }

    if (action === 'home') {
      this.setExitPrompt();
      await this.nav.navigateBack('/home');
      return;
    }

    const now = performance.now();
    if (isExitConfirmed(this.exitDeadline, now)) {
      this.setExitPrompt();
      await App.exitApp();
    } else {
      this.setExitPrompt(now + EXIT_WINDOW_MS);
    }
  }

  private presentedOverlay(): HTMLIonModalElement | undefined {
    const overlays = this.document.querySelectorAll<HTMLIonModalElement>(OVERLAYS);
    return Array.from(overlays)
      .reverse()
      .find((overlay) => overlay.overlayIndex && !overlay.classList.contains('overlay-hidden'));
  }

  private setExitPrompt(deadline?: number): void {
    if (deadline === undefined && this.exitDeadline === undefined) return;
    this.exitDeadline = deadline;
    // Serialize native updates without holding Ionic's Back event open.
    this.snackbarWork = this.snackbarWork
      .then(async () => {
        if (deadline !== this.exitDeadline) return;
        const remaining = deadline === undefined ? 0 : Math.ceil(deadline - performance.now());
        if (remaining > 0) await exitSnackbar.show({ duration: remaining });
        else await exitSnackbar.dismiss();
      })
      .catch((error: unknown) => {
        console.error('Could not update Android exit Snackbar', error);
      });
  }
}
