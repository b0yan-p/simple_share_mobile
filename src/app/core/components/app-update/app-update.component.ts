import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { IonButton, IonModal } from '@ionic/angular/standalone';
import { environment } from '../../../../environments/environment';
import { AppUpdateService, AppUpdateStatus } from '../../services/app-update.service';

const dismissalKey = 'shareorb.update-dismissal.v1';
const cooldown = environment.firebase.optionalUpdateCooldownHours * 60 * 60 * 1000;
interface Dismissal {
  latestBuild: number;
  timestamp: number;
}

@Component({
  selector: 'app-update',
  imports: [IonButton, IonModal],
  templateUrl: './app-update.component.html',
  styleUrl: './app-update.component.scss',
})
export class AppUpdateComponent {
  private readonly updates = inject(AppUpdateService);
  private readonly dismissal = signal(this.readDismissal());
  private lastOpenAttempt = -Infinity;
  readonly required = computed(() => this.updates.status() === AppUpdateStatus.Required);
  readonly opening = signal(false);
  readonly error = signal('');

  @HostListener('document:ionBackButton', ['$event'])
  protectRequiredUpdate(event: Event): void {
    if (this.required() && event instanceof CustomEvent) {
      // Ionic skips the modal back handler when backdropDismiss is false.
      // Consume Back before overlays (100) and navigation (0) can handle it.
      event.detail.register(101, () => {});
    }
  }

  readonly isOpen = computed(() => {
    const state = this.updates.state();
    if (state.status === AppUpdateStatus.Required) return true;
    if (state.status !== AppUpdateStatus.Optional || state.latestBuild === null) return false;
    const dismissal = this.dismissal();
    return (
      !dismissal ||
      state.latestBuild > dismissal.latestBuild ||
      Date.now() - dismissal.timestamp >= cooldown
    );
  });

  // Ionic uses the backdrop role for backdrop taps, Escape and hardware back.
  readonly canDismiss = async (_data?: unknown, role?: string): Promise<boolean> => {
    if (this.required()) return false;

    const state = this.updates.state();

    if (
      state.status === AppUpdateStatus.Optional &&
      state.latestBuild !== null &&
      (role === 'later' || role === 'backdrop')
    ) {
      const dismissal = { latestBuild: state.latestBuild, timestamp: Date.now() };

      this.dismissal.set(dismissal);

      try {
        localStorage.setItem(dismissalKey, JSON.stringify(dismissal));
      } catch {
        // Keep the cooldown in memory when device storage is unavailable.
      }
    }
    return true;
  };

  async openStore(): Promise<void> {
    if (this.opening() || Date.now() - this.lastOpenAttempt < 1000) return;

    this.lastOpenAttempt = Date.now();
    this.opening.set(true);
    this.error.set('');

    try {
      const url = this.updates.state().updateUrl;
      console.log('Opening update URL:', url);

      if (!url || !(await AppLauncher.openUrl({ url })).completed)
        throw new Error('Unavailable');
    } catch {
      this.error.set('Unable to open the update page. Please try again.');
    } finally {
      this.opening.set(false);
    }
  }

  private readDismissal(): Dismissal | null {
    try {
      const value = JSON.parse(localStorage.getItem(dismissalKey) || 'null');
      if (
        Number.isSafeInteger(value?.latestBuild) &&
        value.latestBuild > 0 &&
        Number.isFinite(value?.timestamp) &&
        value.timestamp > 0
      )
        return value;
    } catch {
      // Invalid or unavailable storage does not prevent updating.
    }
    return null;
  }
}
