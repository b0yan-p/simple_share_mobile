import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, IonContent, IonIcon } from '@ionic/angular/standalone';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { GoogleSignInButtonComponent } from 'src/app/shared/components/google-sign-in-button/google-sign-in-button.component';
import { AppleSignInButtonComponent } from 'src/app/shared/components/apple-sign-in-button/apple-sign-in-button.component';
import { PendingInvitationService } from '../../services/pending-invitation.service';

import { addIcons } from 'ionicons';
import { mailOutline, personAddOutline } from 'ionicons/icons';
import { first } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { DeletedAccountCleanup } from '../../services/deleted-account-cleanup.service';
import { isGoogleSignInCancelled } from '../../services/google-auth.service';
import { isAppleSignInCancelled, isNativeIos } from '../../services/apple-auth.service';

@Component({
  selector: 'app-welcome',
  templateUrl: './welcome.component.html',
  styleUrls: ['./welcome.component.scss'],
  imports: [GoogleSignInButtonComponent, AppleSignInButtonComponent, IonContent, IonIcon],
})
export class WelcomeComponent {
  auth = inject(AuthService);
  router = inject(Router);
  private toastService = inject(ToastService);
  private alerts = inject(AlertController);
  private route = inject(ActivatedRoute);

  googleLoading = false;
  appleLoading = false;
  readonly showAppleSignIn = isNativeIos();

  /** Set by authGuard when a protected URL (e.g. an invite link) was blocked. */
  private readonly invitations = inject(PendingInvitationService);
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  get returnUrl(): string | null {
    return this.queryParams().get('returnUrl');
  }

  constructor() {
    const cleanup = inject(DeletedAccountCleanup);
    const revocationWarning = cleanup.consumeAppleRevocationWarning();
    const deleted = cleanup.consumeSuccess();
    if (revocationWarning) {
      void this.showAppleRevocationWarning();
    } else if (deleted) {
      this.toastService.show('success', 'Your account has been deleted successfully.');
    }
    addIcons({ mailOutline, personAddOutline });
  }

  private async showAppleRevocationWarning(): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Account deleted',
      message:
        'Apple sign-in access could not be revoked automatically. Open Apple Account settings and stop using Apple ID with ShareOrb.',
      buttons: ['OK'],
    });
    await alert.present();
  }

  loginWithGoogle() {
    if (this.googleLoading || this.appleLoading) return;

    this.googleLoading = true;
    this.auth
      .googleLogin()
      .pipe(first())
      .subscribe({
        next: (res) => {
          if (!res) return;

          this.googleLoading = false;
          void this.invitations.continueAfterAuth(this.returnUrl);
        },
        error: (err) => {
          this.googleLoading = false;

          // Dismissing the Google dialog is a choice, not a failure.
          if (isGoogleSignInCancelled(err)) return;

          console.error('Google sign-in failed', err);
          this.toastService.show('error', this.signInErrorMessage(err));
        },
      });
  }

  loginWithApple() {
    if (this.appleLoading || this.googleLoading) return;

    this.appleLoading = true;
    this.auth
      .appleLogin()
      .pipe(first())
      .subscribe({
        next: (res) => {
          this.appleLoading = false;
          if (res) void this.invitations.continueAfterAuth(this.returnUrl);
        },
        error: (err) => {
          this.appleLoading = false;
          if (isAppleSignInCancelled(err)) return;

          console.error('Apple sign-in failed', err);
          this.toastService.show('error', this.signInErrorMessage(err, 'Apple sign-in failed'));
        },
      });
  }

  /** returnUrl rides along so an invite link survives the email path too. */
  goToLogin() {
    this.router.navigate(['login'], {
      queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : {},
    });
  }

  goToRegister() {
    this.router.navigate(['register'], {
      queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : {},
    });
  }

  /**
   * Two very different failures land here: the native dialog refusing to open
   * (a plain Error carrying the plugin's own message, which names the Google
   * configuration at fault) and the API rejecting the token afterwards.
   */
  private signInErrorMessage(err: unknown, fallback = 'Google sign-in failed'): string {
    if (!(err instanceof HttpErrorResponse)) {
      return (err as Error)?.message || fallback;
    }

    if (err.status === 0) return 'No connection. Check your network and try again.';

    const body = err.error;

    if (typeof body === 'string') return body;
    if (typeof body?.detail === 'string') return body.detail;
    if (typeof body?.title === 'string') return body.title;

    return fallback;
  }
}
