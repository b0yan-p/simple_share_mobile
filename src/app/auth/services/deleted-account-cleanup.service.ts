import { inject, Injectable } from '@angular/core';
import { PushService } from '../../core/services/push.service';
import { deleteDB } from 'idb';
import { firstValueFrom, ReplaySubject } from 'rxjs';
import { ShareOrbIdbService } from '../../core/services/shareorb-idb.service';
import { GoogleAuthService } from './google-auth.service';
import { AppleAuthService } from './apple-auth.service';
import { PendingInvitationService } from './pending-invitation.service';
import { TokenStorageService } from './token-storage.service';

const pendingKey = 'account-deletion-cleanup';
const successKey = 'account-deletion-notice';
const appleWarningKey = 'account-deletion-apple-revocation-warning';

@Injectable({ providedIn: 'root' })
export class DeletedAccountCleanup {
  private readonly push = inject(PushService);
  private readonly storage = inject(TokenStorageService);
  private readonly invitations = inject(PendingInvitationService);
  private readonly google = inject(GoogleAuthService);
  private readonly apple = inject(AppleAuthService);
  private readonly idb = inject(ShareOrbIdbService);
  readonly ended = new ReplaySubject<void>(1);
  private finishing?: Promise<void>;
  leaving = false;

  get pending(): boolean {
    return localStorage.getItem(pendingKey) !== null;
  }

  finish(showSuccess: boolean, appleRevocationConfirmed = true): Promise<void> {
    if (this.finishing) return this.finishing;

    const owner = this.storage.user()?.id;
    if (owner) localStorage.setItem(pendingKey + '-owner', owner);
    localStorage.setItem(pendingKey, showSuccess ? 'confirmed' : 'revoked');
    if (!appleRevocationConfirmed) sessionStorage.setItem(appleWarningKey, '1');
    this.ended.next();
    void this.push.logout(true);
    this.google.signOut().subscribe({ error: () => {} });
    this.apple.signOut(true).subscribe({ error: () => {} });
    this.finishing = this.clearAndLeave();

    return this.finishing;
  }

  async recover(): Promise<void> {
    if (this.pending) await this.clearAndLeave();
  }

  consumeSuccess(): boolean {
    const show = sessionStorage.getItem(successKey) !== null;
    sessionStorage.removeItem(successKey);

    return show;
  }

  consumeAppleRevocationWarning(): boolean {
    const show = sessionStorage.getItem(appleWarningKey) !== null;
    sessionStorage.removeItem(appleWarningKey);
    return show;
  }

  private async clearAndLeave(): Promise<void> {
    const owner = localStorage.getItem(pendingKey + '-owner');
    await this.idb.lockAndClearCache();
    if (owner) await deleteDB(`shareorb-user-${encodeURIComponent(owner)}`);

    if (!(await firstValueFrom(this.storage.clearAll())))
      throw new Error('Session cleanup failed');

    if (localStorage.getItem(pendingKey) === 'confirmed')
      sessionStorage.setItem(successKey, '1');

    this.invitations.clear();
    this.leaving = true;

    // A fresh application also discards cached Ionic pages and every in-memory store.
    window.history.replaceState(null, '', new URL('welcome', document.baseURI));
    localStorage.removeItem(pendingKey);
    localStorage.removeItem(pendingKey + '-owner');
    window.location.reload();
  }
}
