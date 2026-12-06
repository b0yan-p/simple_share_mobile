import { inject, Injectable } from '@angular/core';
import { NavController } from '@ionic/angular/standalone';
import { authCompleteAnimation } from './auth-complete.animation';

const STORAGE_KEY = 'pending-group-invitation';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const INVITE_PATH = /^\/join\/([A-Za-z0-9_-]{22})$/;

interface PendingInvitation {
  token: string;
  openedAt: number;
}

/** Synchronous storage makes the invitation available before the first route guard. */
@Injectable({ providedIn: 'root' })
export class PendingInvitationService {
  private readonly navController = inject(NavController);
  private pending: PendingInvitation | null = this.restore();

  remember(url: string): void {
    const match = INVITE_PATH.exec(url);
    if (!match) return;

    this.pending = { token: match[1], openedAt: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.pending));
  }

  get url(): string | null {
    if (this.pending && !this.valid(this.pending)) this.clear();
    return this.pending ? `/join/${this.pending.token}` : null;
  }

  /** A response for an older invitation must not clear a newly opened one. */
  clear(token?: string): void {
    if (token && this.pending?.token !== token) return;

    this.pending = null;
    localStorage.removeItem(STORAGE_KEY);
  }

  destination(returnUrl: string | null = null): string {
    return this.url ?? this.safeReturnUrl(returnUrl) ?? '/home';
  }

  continueAfterAuth(returnUrl: string | null = null): Promise<boolean> {
    return this.navController.navigateRoot(this.destination(returnUrl), {
      replaceUrl: true,
      animated: true,
      animation: authCompleteAnimation,
    });
  }

  private safeReturnUrl(url: string | null): string | null {
    if (!url || /[\\\s%]/.test(url) || url.includes('..')) return null;
    if (INVITE_PATH.test(url)) return url;
    // Only app routes can be auth destinations, never another auth page.
    return /^\/(home|groups|activities|connections|settings)(?:[/?#]|$)/.test(url) ? url : null;
  }

  private valid(value: PendingInvitation): boolean {
    return (
      typeof value.token === 'string' &&
      INVITE_PATH.test(`/join/${value.token}`) &&
      Number.isFinite(value.openedAt) &&
      value.openedAt <= Date.now() &&
      Date.now() - value.openedAt < MAX_AGE
    );
  }

  private restore(): PendingInvitation | null {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (value && this.valid(value)) return value;
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Missing, corrupt or unavailable storage must not block authentication.
    }
    return null;
  }
}
