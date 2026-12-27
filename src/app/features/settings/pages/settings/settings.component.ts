import { PushService } from 'src/app/core/services/push.service';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AppLauncher } from '@capacitor/app-launcher';
import { Component, computed, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonTitle,
  IonToolbar,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  chatbubbleOutline,
  chevronForwardOutline,
  documentTextOutline,
  informationCircleOutline,
  keyOutline,
  logOutOutline,
  mailOutline,
  personOutline,
  planetOutline,
  shieldOutline,
  trashOutline,
} from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { AuthService } from 'src/app/auth/services/auth.service';
import { DeletedAccountCleanup } from 'src/app/auth/services/deleted-account-cleanup.service';
import { TokenStorageService } from 'src/app/auth/services/token-storage.service';
import { NetworkService } from 'src/app/core/services/network.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { AvatarComponent } from 'src/app/shared/components/avatar/avatar.component';
import { environment } from 'src/environments/environment';

import { ChangePasswordDialogComponent } from '../../components/change-password-dialog/change-password-dialog.component';
import { EditProfileDialogComponent } from '../../components/edit-profile-dialog/edit-profile-dialog.component';
import { DeleteAccountDialogComponent } from '../../components/delete-account-dialog/delete-account-dialog.component';
import { HelpFeedbackSheetComponent } from '../../components/help-feedback-sheet/help-feedback-sheet.component';
import { ProfileService } from '../../services/profile.service';

type SettingsRow = {
  label: string;
  icon: string;
  danger?: boolean;
  url?: string;
  route?: string;
};

type SettingsSection = {
  title: string;
  rows: SettingsRow[];
};

@Component({
  selector: 'app-settings',
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
  imports: [
    RouterLink,
    AvatarComponent,
    ChangePasswordDialogComponent,
    EditProfileDialogComponent,
    DeleteAccountDialogComponent,
    HelpFeedbackSheetComponent,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonTitle,
    IonToolbar,
  ],
})
export class SettingsComponent {
  readonly push = inject(PushService);
  protected readonly appVersion = environment.appVersion;
  private readonly auth = inject(AuthService);
  protected readonly user = inject(TokenStorageService).user;
  private readonly profiles = inject(ProfileService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cleanup = inject(DeletedAccountCleanup);
  private readonly toast = inject(ToastService);
  private readonly network = inject(NetworkService);

  protected readonly fullName = computed(() =>
    [this.user()?.firstName?.trim(), this.user()?.lastName?.trim()].filter(Boolean).join(' '),
  );
  protected readonly profileName = computed(
    () => this.user()?.displayName?.trim() || this.fullName(),
  );
  protected readonly showFullName = computed(
    () =>
      !!this.fullName() &&
      this.fullName().replace(/\s+/g, ' ').toLocaleLowerCase() !==
        this.profileName().replace(/\s+/g, ' ').toLocaleLowerCase(),
  );
  protected readonly deleting = signal(false);

  protected readonly sections = computed<SettingsSection[]>(() => [
    {
      title: 'Account',
      rows: [
        ...(this.user()?.hasPassword
          ? [{ label: 'Change password', icon: 'key-outline' }]
          : []),
        { label: 'Delete Account', icon: 'trash-outline', danger: true },
      ],
    },
    {
      title: 'Support & Legal',
      rows: [
        { label: 'Help & Feedback', icon: 'chatbubble-outline' },
        {
          label: 'Privacy Policy',
          icon: 'shield-outline',
          url: 'https://shareorb.app/privacy/',
        },
        {
          label: 'Terms of Service',
          icon: 'document-text-outline',
          url: 'https://shareorb.app/terms/',
        },
        {
          label: 'About ShareOrb',
          icon: 'information-circle-outline',
          route: '/settings/about',
        },
      ],
    },
  ]);

  constructor() {
    addIcons({
      chatbubbleOutline,
      chevronForwardOutline,
      documentTextOutline,
      informationCircleOutline,
      keyOutline,
      logOutOutline,
      mailOutline,
      personOutline,
      planetOutline,
      shieldOutline,
      trashOutline,
    });
  }

  ionViewWillEnter(): void {
    if (this.user() && this.user()?.hasPassword === undefined) {
      this.profiles
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          error: (err) =>
            void this.toast.errorToast(
              apiErrorMessage(err, 'Could not load account settings.'),
            ),
        });
    }
  }

  canLeave(): boolean {
    return !this.deleting() || this.cleanup.leaving || !this.user();
  }

  @HostListener('document:ionBackButton', ['$event'])
  protectHardwareBack(event: Event): void {
    if (
      !this.canLeave() &&
      event instanceof CustomEvent &&
      typeof event.detail?.register === 'function'
    ) {
      event.detail.register(101, () => {});
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  protectDeletion(event: BeforeUnloadEvent): void {
    if (!this.canLeave()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  protected async deleteAccount(): Promise<void> {
    if (this.deleting()) return;
    if (!this.network.isOnline()) {
      void this.toast.errorToast('Connect to the internet to delete your account.');
      return;
    }

    this.deleting.set(true);
    let appleRevocationConfirmed = true;
    try {
      const result = await firstValueFrom(this.profiles.deleteAccount());
      appleRevocationConfirmed = result?.appleRevocationConfirmed !== false;
    } catch (error) {
      this.deleting.set(false);
      if (
        !this.cleanup.pending &&
        !(error instanceof HttpErrorResponse && error.status === 401)
      ) {
        void this.toast.errorToast(
          error instanceof HttpErrorResponse && error.status === 0
            ? 'Connection lost. Account deletion could not be confirmed. Please try again.'
            : apiErrorMessage(error, 'Could not delete your account. Please try again.'),
        );
      }
      return;
    }

    try {
      await this.cleanup.finish(true, appleRevocationConfirmed);
    } catch {
      // Bootstrap retries the durable cleanup before restoring a session.
      this.cleanup.leaving = true;
      window.location.reload();
    }
  }

  protected logout(): void {
    this.auth.logout();
  }

  protected async openLegalPage(url: string): Promise<void> {
    try {
      const result = await AppLauncher.openUrl({ url });
      if (!result.completed) throw new Error('Could not open URL');
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }
}
