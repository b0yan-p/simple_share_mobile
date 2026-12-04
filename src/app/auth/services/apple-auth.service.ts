import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { from, map, Observable, of, switchMap, throwError } from 'rxjs';
import { AppleLoginInput } from '../models/apple-login-input.model';
import { GoogleAuthService } from './google-auth.service';

export const isNativeIos = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

@Injectable({ providedIn: 'root' })
export class AppleAuthService {
  private readonly socialLogin = inject(GoogleAuthService);

  signIn(nonce: string): Observable<AppleLoginInput> {
    if (!isNativeIos()) return throwError(() => new Error('Apple sign-in requires native iOS'));

    return this.socialLogin.ensureInitialized().pipe(
      switchMap(() =>
        from(
          SocialLogin.login({
            provider: 'apple',
            options: { nonce, scopes: ['email', 'name'] },
          }),
        ),
      ),
      map(({ result }) => {
        if (!result.idToken || !result.authorizationCode)
          throw new Error('Apple returned incomplete sign-in credentials');

        return {
          idToken: result.idToken,
          authorizationCode: result.authorizationCode,
          nonce,
          ...(result.profile.givenName ? { firstName: result.profile.givenName } : {}),
          ...(result.profile.familyName ? { lastName: result.profile.familyName } : {}),
        };
      }),
    );
  }

  signOut(clearCachedUserInfo = false): Observable<void> {
    if (!isNativeIos()) return of(void 0);

    return this.socialLogin.ensureInitialized().pipe(
      switchMap(() => from(SocialLogin.logout({ provider: 'apple', clearCachedUserInfo }))),
      map(() => void 0),
    );
  }
}

export const isAppleSignInCancelled = (err: unknown): boolean =>
  (err as { code?: string } | null)?.code === 'USER_CANCELLED';
