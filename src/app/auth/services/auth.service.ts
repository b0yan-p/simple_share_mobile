import { PushService } from 'src/app/core/services/push.service';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { PendingInvitationService } from './pending-invitation.service';

import { AlertController, NavController } from '@ionic/angular/standalone';
import { catchError, first, firstValueFrom, from, Observable, of, switchMap } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ShareOrbIdbService } from '../../core/services/shareorb-idb.service';
import { ConfirmEmailInput } from '../models/confirm-email-input.model';
import { ConfirmEmailResult } from '../models/confirm-email-result.model';
import { AppleLoginInput } from '../models/apple-login-input.model';
import { GoogleLoginInput } from '../models/google-login-input.model';
import { LoginInput } from '../models/login-input.model';
import { LoginUser } from '../models/login-user.model';
import { RegisterInput } from '../models/register-input.model';
import { RegisterResult } from '../models/register-result.model';
import { GoogleAuthService } from './google-auth.service';
import { AppleAuthService } from './apple-auth.service';
import { authCompleteAnimation } from './auth-complete.animation';
import { TokenStorageService } from './token-storage.service';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  readonly push = inject(PushService);
  private database = inject(ShareOrbIdbService);
  private alerts = inject(AlertController);
  private ending = false;
  private http = inject(HttpClient);
  private tokenStorage = inject(TokenStorageService);
  private googleAuth = inject(GoogleAuthService);
  private appleAuth = inject(AppleAuthService);
  private navController = inject(NavController);
  private readonly invitations = inject(PendingInvitationService);

  private registerAPI = `${environment.baseAPIUrl}/auth/register`;
  private confirmEmailAPI = `${environment.baseAPIUrl}/auth/confirm-email`;
  private resendVerificationAPI = `${environment.baseAPIUrl}/auth/resend-verification`;
  private loginAPI = `${environment.baseAPIUrl}/auth/login`;
  private googleLoginAPI = `${environment.baseAPIUrl}/auth/google`;
  private appleLoginAPI = `${environment.baseAPIUrl}/auth/apple`;

  /**
   * Registering does not sign the user in: the API creates the account
   * unconfirmed, mails a link and answers without a token, so there is nothing
   * to store. Sending the same address again while it is still unconfirmed
   * resends the link and leaves the password and profile alone.
   */
  public register(input: RegisterInput): Observable<RegisterResult> {
    return this.http.post<RegisterResult>(this.registerAPI, input).pipe(first());
  }

  /**
   * Asks for the confirmation link again. Answers the same way whether or not
   * the address is one that needs confirming, so nothing here can be used to
   * find out who is registered.
   */
  public resendVerification(email: string): Observable<unknown> {
    return this.http.post(this.resendVerificationAPI, { email }).pipe(first());
  }

  /**
   * Spends the token from the emailed link. The verification page sends this
   * POST automatically when opened with a complete link.
   */
  public confirmEmail(input: ConfirmEmailInput): Observable<ConfirmEmailResult> {
    return this.http.post<ConfirmEmailResult>(this.confirmEmailAPI, input).pipe(first());
  }

  public forgotPassword(email: string): Observable<void> {
    return this.http.post<void>(`${environment.baseAPIUrl}/auth/forgot-password`, { email });
  }

  public resetPassword(input: {
    userId: string;
    token: string;
    newPassword: string;
  }): Observable<void> {
    return this.http.post<void>(`${environment.baseAPIUrl}/auth/forgot-password`, input);
  }

  public changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Observable<void> {
    return this.http.post<void>(`${environment.baseAPIUrl}/auth/change-password`, input);
  }

  public login(input: LoginInput): Observable<boolean> {
    return this.http.post<LoginUser>(this.loginAPI, input).pipe(
      first(),
      switchMap((res) => this.tokenStorage.setUser(res)),
      switchMap((res) => this.tokenStorage.setAccessToken(res.token)),
      switchMap(() => this.database.initialize()),
      switchMap(() => of(true)),
    );
  }

  /**
   * One endpoint covers both cases: the backend logs the user in or registers
   * them and returns the same LoginUser either way, so nothing here branches.
   */
  public googleLogin(): Observable<boolean> {
    return this.googleAuth.signIn().pipe(
      switchMap((idToken) =>
        this.http.post<LoginUser>(this.googleLoginAPI, { idToken } as GoogleLoginInput),
      ),
      first(),
      switchMap((res) => this.tokenStorage.setUser(res)),
      switchMap((res) => this.tokenStorage.setAccessToken(res.token)),
      switchMap(() => this.database.initialize()),
      switchMap(() => of(true)),
      catchError((err) => {
        console.error(err);
        throw err;
      }),
    );
  }

  public appleLogin(): Observable<boolean> {
    return this.http.post<{ nonce: string }>(`${this.appleLoginAPI}/nonce`, {}).pipe(
      first(),
      switchMap(({ nonce }) => this.appleAuth.signIn(nonce)),
      switchMap((input: AppleLoginInput) =>
        this.http.post<LoginUser>(this.appleLoginAPI, input),
      ),
      first(),
      switchMap((res) => this.tokenStorage.setUser(res)),
      switchMap((res) => this.tokenStorage.setAccessToken(res.token)),
      switchMap(() => this.database.initialize()),
      switchMap(() => of(true)),
    );
  }

  public async logout(expired = false): Promise<void> {
    if (this.ending) return;
    this.ending = true;
    try {
      if (!expired) {
        await firstValueFrom(this.database.initialize());
        const pending = await this.database.db.getAll('pending_expenses');
        if (pending.length) {
          const alert = await this.alerts.create({
            header: 'Unsynced expenses',
            message: `${pending.length} expenses will stay on this device and sync when you sign in to this account again.`,
            buttons: [
              { text: 'Cancel', role: 'cancel' },
              { text: 'Logout', role: 'confirm' },
            ],
          });
          await alert.present();
          if ((await alert.onDidDismiss()).role !== 'confirm') return;
        }
      }
      await this.push.logout();
      if (!(await firstValueFrom(this.clearSession())))
        throw new Error('Session cleanup failed');
      if (!expired) this.invitations.clear();
      try {
        sessionStorage.setItem('ignore-launch-url-on-reload', '1');
      } catch {
        // Storage availability must not prevent sign out.
      }
      await this.navController.navigateRoot('/welcome', {
        replaceUrl: true,
        animated: true,
        animation: authCompleteAnimation,
      });
      window.location.replace(new URL('welcome', document.baseURI).href);
    } catch {
      const alert = await this.alerts.create({
        header: 'Could not sign out',
        message: 'Your pending expenses remain saved. Please try again.',
        buttons: ['OK'],
      });
      await alert.present();
    } finally {
      this.ending = false;
    }
  }

  public clearSession(): Observable<boolean> {
    // Started first so it overlaps the local clear, but deliberately not waited
    // on: Play Services spends ~3s clearing the restore credential, while
    // dropping the local session - the part the user actually experiences as
    // logging out - takes single digit milliseconds. Errors are swallowed for
    // the same reason, a failing Google sign out must never strand the user in
    // the app. Worst case, the app dies inside that window and the next sign in
    // skips account selection.
    this.googleAuth
      .signOut()
      .pipe(
        first(),
        catchError(() => of(void 0)),
      )
      .subscribe();

    this.appleAuth
      .signOut()
      .pipe(
        first(),
        catchError(() => of(void 0)),
      )
      .subscribe();

    return from(this.database.lockAndClearCache()).pipe(
      catchError(() => of(void 0)),
      switchMap(() => this.tokenStorage.clearAll()),
      first(),
    );
  }
}
