import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Injectable, Component, inject, signal, computed, effect, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { Capacitor, registerPlugin, Plugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import {
  AlertController,
  ActionSheetController,
  ModalController,
  IonIcon,
  IonButton,
  NavController,
} from '@ionic/angular/standalone';
import { notificationsOutline } from 'ionicons/icons';
import { addIcons } from 'ionicons';
import { firstValueFrom, timeout, Subject } from 'rxjs';
import { environment } from 'src/environments/environment';
import { TokenStorageService } from '../../auth/services/token-storage.service';
import { AppUpdateService, AppUpdateStatus } from './app-update.service';
import { NetworkService } from './network.service';
import { ShareOrbIdbService } from './shareorb-idb.service';
import { GroupService } from '../../features/groups/services/group.service';
import { GroupFacade } from '../../features/groups/services/group-facade.service';
import { ExpenseService } from '../../features/expenses/services/expense.service';
import { ExpenseDraftStore } from '../../features/expenses/services/expense-draft.store';

type State = 'Enabled' | 'Disabled' | 'Not enabled';
interface Native extends Plugin {
  status(): Promise<{ state: State }>;
  request(): Promise<{ state: State }>;
  settings(): Promise<void>;
  token(): Promise<{ token: string }>;
  clear(): Promise<void>;
}
const native = registerPlugin<Native>('OrbPush');
import { Notice, validNotice, permission, installationId } from './push-policy';
export const changes = new Subject<Notice>();

@Injectable({ providedIn: 'root' })
export class PushService {
  readonly supported = Capacitor.isNativePlatform();
  readonly state = signal<State | null>(null);
  private auth = inject(TokenStorageService);
  private network = inject(NetworkService);
  private alerts = inject(AlertController);
  private sheets = inject(ActionSheetController);
  private updates = inject(AppUpdateService);
  private modal = inject(ModalController);
  private http = inject(HttpClient);
  private router = inject(Router);
  private nav = inject(NavController);
  private group = inject(GroupService);
  private groups = inject(GroupFacade);
  private expenses = inject(ExpenseService);
  private drafts = inject(ExpenseDraftStore);
  private idb = inject(ShareOrbIdbService);
  private zone = inject(NgZone);
  private account = computed(() => (this.auth.isAuthenticated() ? this.auth.user()?.id : null));
  private hidden = signal('');
  readonly banner = computed(
    () =>
      this.supported &&
      !!this.state() &&
      this.state() !== 'Enabled' &&
      !!this.account() &&
      this.hidden() !== this.account() &&
      !localStorage.getItem('push.hide.' + this.account()),
  );
  private ready = false;
  private active = true;
  private restoredAccount?: string | null;
  private presentedThisLaunch = false;
  private busy = false;
  private retry?: ReturnType<typeof setTimeout>;
  private queued = false;
  private last = '';
  private ending = false;
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  constructor() {
    if (!this.supported) return;
    addIcons({ notificationsOutline });
    native.addListener('tap', (n) =>
      this.zone.run(() => {
        if (!validNotice(n) || this.seen(n.notificationId)) return;
        localStorage.setItem('push.intent', JSON.stringify(n));
        this.schedule();
      }),
    );
    native.addListener('receive', (n) =>
      this.zone.run(() => {
        if (validNotice(n) && n.account === this.account()) this.refresh(n);
      }),
    );
    native.addListener('rotate', () => this.schedule());
    App.addListener('appStateChange', (e) => {
      this.active = e.isActive;
      if (e.isActive) {
        this.last = '';
        this.schedule(0);
      }
    });
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationEnd) this.schedule();
    });
    effect(() => {
      const user = this.account();
      this.network.isOnline();
      if (!user) this.ending = false;
      this.schedule();
    });
  }
  start() {
    // The bootstrap initializer has restored the session before the splash closes.
    if (this.ready) return;
    this.restoredAccount = this.account();
    this.ready = true;
    this.schedule();
  }
  homeEntered() {
    this.schedule(0);
  }
  hide() {
    localStorage.setItem('push.hide.' + this.account(), '1');
    this.hidden.set(this.account() || '');
  }
  private schedule(delay = 350) {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.sync(), delay);
  }
  private async read() {
    const { state } = await native.status();
    // Older builds marked even a passive status check as a user decision.
    // Recover only when the OS can ask and no prompt or request was recorded.
    if (
      state === 'Not enabled' &&
      !Number(localStorage.getItem('push.shown')) &&
      !localStorage.getItem('push.requested')
    ) {
      localStorage.removeItem('push.decided');
    }
    this.state.set(permission(state, !!localStorage.getItem('push.decided')));
  }
  async action() {
    if (!this.state()) {
      this.schedule();
      return;
    }
    if (this.state() !== 'Not enabled') return native.settings();
    localStorage.setItem('push.requested', '1');
    try {
      const result = await native.request();
      localStorage.setItem('push.decided', '1');
      this.state.set(permission(result.state, true));
    } catch {
      localStorage.removeItem('push.requested');
      this.state.set(null);
    } finally {
      this.schedule(0);
    }
  }
  private put(account: string, token: string | null) {
    let id = localStorage.getItem('push.id');
    if (!id) {
      id = installationId();
      localStorage.setItem('push.id', id);
    }
    return firstValueFrom(
      this.http
        .put(environment.baseAPIUrl + '/push/' + id, { account, token })
        .pipe(timeout(4000)),
    );
  }
  async logout(deleted = false) {
    if (!this.supported) return;
    this.restoredAccount = null;
    this.ending = true;
    const user = this.account();
    this.last = '';
    localStorage.removeItem('push.intent');
    if (!deleted && user && this.network.isOnline())
      await this.put(user, null).catch(() => undefined);
    await Promise.race([
      native.clear().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  }
  private async sync() {
    const user = this.account();
    if (!this.active || !this.ready || !user || this.ending || !this.router.navigated) return;
    if (this.busy) {
      this.queued = true;
      return;
    }
    this.busy = true;
    try {
      try {
        await this.read();
      } catch {
        this.state.set(null);
        this.schedule(15000);
        return;
      }
      if (user !== this.account() || this.ending) return;
      const intent = localStorage.getItem('push.intent');
      if (
        intent &&
        (this.drafts.draft() ||
          (await this.modal.getTop()) ||
          /^\/groups\/[^/]+$/.test(this.router.url))
      )
        this.schedule(1500);
      else if (intent) {
        await firstValueFrom(this.idb.initialize());
        const n = JSON.parse(intent);
        if (validNotice(n) && n.account === user && !this.seen(n.notificationId)) {
          await this.open(n);
          localStorage.setItem(
            'push.seen',
            JSON.stringify([...this.ids(), n.notificationId].slice(-100)),
          );
        }
        if (intent === localStorage.getItem('push.intent'))
          localStorage.removeItem('push.intent');
      }
      // A second impression is reserved for an interrupted cold-start flow.
      const attempts = Number(localStorage.getItem('push.shown'));
      if (intent && !localStorage.getItem('push.intent')) this.schedule();
      if (
        !intent &&
        this.state() === 'Not enabled' &&
        this.active &&
        !localStorage.getItem('push.requested') &&
        !this.presentedThisLaunch &&
        (attempts === 0 || (attempts === 1 && this.restoredAccount === user)) &&
        /^\/(home|groups|settings|activities|connections|groups\/[^/]+\/details|groups\/[^/]+\/expenses\/[^/]+\/details)([?#]|$)/.test(
          this.router.url,
        )
      ) {
        const landingUrl = this.router.url;
        if (
          (await this.modal.getTop()) ||
          (await this.alerts.getTop()) ||
          (await this.sheets.getTop()) ||
          this.updates.status() === AppUpdateStatus.Required
        ) {
          this.schedule(1500);
          return;
        }
        if (user !== this.account() || this.ending || localStorage.getItem('push.decided'))
          return;
        const modal = await this.modal.create({
          component: PushPromptComponent,
          backdropDismiss: false,
          canDismiss: async (_, role) => role === 'continue',
          cssClass: 'push-prompt',
        });
        if (
          user !== this.account() ||
          this.ending ||
          !this.active ||
          landingUrl !== this.router.url ||
          this.router.currentNavigation() ||
          localStorage.getItem('push.intent') ||
          this.updates.status() === AppUpdateStatus.Required
        ) {
          modal.remove();
          this.schedule();
          return;
        }
        await modal.present();
        this.presentedThisLaunch = true;
        localStorage.setItem('push.shown', String(attempts + 1));
        return;
      }
      if (!this.network.isOnline()) {
        this.last = '';
        return;
      }
      const token = this.state() === 'Enabled' ? (await native.token()).token : null;
      if (user !== this.account() || this.ending) return;
      const key = user + ':' + token;
      if (key !== this.last) {
        await this.put(user, token);
        this.last = key;
      }
    } catch {
      this.schedule(15000);
    } finally {
      this.busy = false;
      if (this.queued) {
        this.queued = false;
        this.schedule();
      }
    }
  }
  private ids(): string[] {
    return JSON.parse(localStorage.getItem('push.seen') || '[]');
  }
  private seen(id: string) {
    return this.ids().includes(id);
  }
  private refresh(n: Notice) {
    clearTimeout(this.timers.get(n.groupId));
    this.timers.set(
      n.groupId,
      setTimeout(async () => {
        this.timers.delete(n.groupId);
        if (n.account !== this.account()) return;
        try {
          await firstValueFrom(this.idb.initialize());
        } catch {
          return;
        }
        if (n.account !== this.account()) return;
        changes.next(n);
        if (n.destination === 'groups') await this.purge(n);
        if (
          n.type === 'ExpenseDeleted' ||
          n.type === 'SettlementDeleted' ||
          n.type === 'ExpenseParticipantRemoved'
        )
          void this.idb.db.delete('expenses', n.groupId);
        if (this.network.isOnline()) {
          if (n.account !== this.account()) return;
          this.groups.refreshGroups().subscribe({ error: () => undefined });
          this.groups.refreshRecentGroups().subscribe({ error: () => undefined });
        }
      }, 300),
    );
  }
  private async purge(n: Notice) {
    if (n.account !== this.account()) return;
    const db = this.idb.db;
    await Promise.all([
      db.delete('expenses', n.groupId),
      db.delete('group_members', n.groupId),
      db.delete('group_overview', n.groupId),
      ...['all', 'recent'].map(async (key) => {
        const cached = await db.get('groups', key);
        if (!cached) return;
        const items = cached.items.filter((g: { id: string }) => g.id !== n.groupId);
        if (items.length !== cached.items.length)
          await db.put(
            'groups',
            { ...cached, items, totalCount: Math.max(0, cached.totalCount - 1) },
            key,
          );
      }),
    ]);
  }
  private async open(n: Notice) {
    let dest = n.destination;
    const base = '/groups/' + n.groupId;
    if (dest !== 'groups') {
      try {
        if (this.network.isOnline()) await firstValueFrom(this.group.groupOverview(n.groupId));
        else if (!(await firstValueFrom(this.groups.loadGroupOverview(n.groupId))))
          dest = 'expenses';
      } catch (e) {
        if ([403, 404, 410].includes((e as { status: number }).status)) dest = 'groups';
      }
    }
    if (dest === 'detail') {
      try {
        if (!this.network.isOnline()) throw { status: 0 };
        await firstValueFrom(this.expenses.getExpense(n.groupId, n.expenseId));
      } catch {
        dest = n.type.startsWith('Settlement') ? 'balance' : 'expenses';
      }
    }
    if (n.account !== this.account() || this.ending) return;
    if (dest === 'groups') await this.purge(n);
    if (n.account !== this.account()) return;
    await this.nav.navigateRoot(
      dest === 'groups'
        ? '/groups'
        : dest === 'detail'
          ? base + '/expenses/' + n.expenseId + '/details'
          : base + '/details?push=' + dest + '&event=' + n.notificationId,
      { replaceUrl: true },
    );
    this.refresh({ ...n, destination: dest });
  }
}

@Component({
  imports: [IonIcon, IonButton],
  template: ` <section>
    <ion-icon name="notifications-outline" aria-hidden="true" />
    <h2>Stay in the loop</h2>
    <p>Get notified when your friends add expenses, update your share or record payments.</p>
    <article>
      <small><img src="assets/images/logo.png" alt="" /> Example</small>
      <strong>New expense · Lisbon Trip</strong>Marko added Dinner for €120.00. Your share is
      €30.00.
    </article>
    <ion-button expand="block" (click)="go()">Continue</ion-button>
    <small>You can change your notification preferences in your device settings.</small>
  </section>`,
  styles: [
    `
      section {
        padding: 24px;
        text-align: center;
        overflow: auto;
        color: var(--ion-text-color);
        line-height: 1.4;
      }
      ion-icon {
        padding: 16px;
        background: #534ab71a;
        color: var(--ion-color-primary);
        border-radius: 50%;
        font-size: 32px;
      }
      article {
        background: #534ab710;
        text-align: left;
        padding: 16px;
        border-radius: 14px;
        margin: 20px 0;
      }
      strong,
      small {
        display: block;
        margin: 8px 0;
      }
      img {
        width: 24px;
        vertical-align: middle;
      }
    `,
  ],
})
class PushPromptComponent {
  private modal = inject(ModalController);
  private push = inject(PushService);
  go() {
    void this.modal.dismiss(null, 'continue');
    void this.push.action();
  }
}
