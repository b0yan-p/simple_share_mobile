import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import {
  AlertController,
  ActionSheetController,
  ModalController,
  NavController,
} from '@ionic/angular/standalone';
import { Subject } from 'rxjs';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { TokenStorageService } from '../../auth/services/token-storage.service';
import { GroupService } from '../../features/groups/services/group.service';
import { GroupFacade } from '../../features/groups/services/group-facade.service';
import { ExpenseService } from '../../features/expenses/services/expense.service';
import { ExpenseDraftStore } from '../../features/expenses/services/expense-draft.store';
import { NetworkService } from './network.service';
import { ShareOrbIdbService } from './shareorb-idb.service';
import { AppUpdateService, AppUpdateStatus } from './app-update.service';
import { PushService } from './push.service';

const bridge = vi.hoisted(() => ({ status: vi.fn(), request: vi.fn(), addListener: vi.fn() }));
vi.mock('@capacitor/core', async (importOriginal) => {
  const real = await importOriginal<typeof import('@capacitor/core')>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, isNativePlatform: () => true },
    registerPlugin: (name: string) => (name === 'OrbPush' ? bridge : real.registerPlugin(name)),
  };
});
vi.mock('@capacitor/app', () => ({ App: bridge }));

const user = signal<{ id: string } | null>(null);
const events = new Subject<NavigationEnd>();
const router = { events, url: '/home', navigated: true, currentNavigation: () => null };
const present = vi.fn();
const top = vi.fn();
const update = signal(AppUpdateStatus.None);
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  });
  user.set({ id: 'one' });
  router.url = '/home';
  top.mockResolvedValue(undefined);
  update.set(AppUpdateStatus.None);
  bridge.status.mockResolvedValue({ state: 'Not enabled' });
  TestBed.configureTestingModule({
    providers: [
      ...[
        HttpClient,
        NavController,
        GroupService,
        GroupFacade,
        ExpenseService,
        ExpenseDraftStore,
        ShareOrbIdbService,
      ].map((provide) => ({ provide, useValue: {} })),
      { provide: TokenStorageService, useValue: { user, isAuthenticated: () => !!user() } },
      { provide: NetworkService, useValue: { isOnline: () => false } },
      { provide: AppUpdateService, useValue: { status: update } },
      { provide: Router, useValue: router },
      {
        provide: ModalController,
        useValue: { getTop: async () => undefined, create: async () => ({ present }) },
      },
      { provide: AlertController, useValue: { getTop: top } },
      { provide: ActionSheetController, useValue: { getTop: async () => undefined } },
    ],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.querySelector('#closed-alert')?.remove();
});
async function tick(ms = 400) {
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(ms);
}
it('prompts after login on Home despite a mounted closed delete alert', async () => {
  user.set(null);
  router.url = '/login';
  const alert = document.createElement('ion-alert');
  alert.id = 'closed-alert';
  document.body.append(alert);
  TestBed.inject(PushService).start();
  await tick();
  user.set({ id: 'one' });
  await tick();
  expect(present).not.toHaveBeenCalled();
  router.url = '/home';
  events.next(new NavigationEnd(1, '/login', '/home'));
  await tick();
  expect(present).toHaveBeenCalledTimes(1);
  expect(bridge.request).not.toHaveBeenCalled();
});
it('defers upgraded sessions until the update and presented overlay clear', async () => {
  update.set(AppUpdateStatus.Required);
  TestBed.inject(PushService).start();
  await tick();
  update.set(AppUpdateStatus.None);
  top.mockResolvedValue({});
  await tick(1500);
  expect(localStorage.getItem('push.shown')).toBeNull();
  top.mockResolvedValue(undefined);
  await tick(1500);
  expect(present).toHaveBeenCalledTimes(1);
});
it('recovers an interrupted prompt only on restored cold start, once', async () => {
  localStorage.setItem('push.shown', '1');
  TestBed.inject(PushService).start();
  await tick();
  expect(localStorage.getItem('push.shown')).toBe('2');
  const resume = bridge.addListener.mock.calls.find((c) => c[0] === 'appStateChange')![1];
  resume({ isActive: true });
  await tick();
  expect(present).toHaveBeenCalledTimes(1);
});
it.each([
  ['1', '1'],
  ['2', ''],
  ['0', '1'],
])('honors installation state %s / %s across accounts', async (shown, decided) => {
  localStorage.setItem('push.shown', shown);
  localStorage.setItem('push.decided', decided);
  TestBed.inject(PushService).start();
  await tick();
  user.set({ id: 'two' });
  await tick();
  expect(present).not.toHaveBeenCalled();
});

vi.mock('@ionic/angular/standalone', () => ({
  AlertController: class {},
  ActionSheetController: class {},
  ModalController: class {},
  NavController: class {},
  IonIcon: class {},
  IonButton: class {},
  ToastController: class {},
  LoadingController: class {},
}));

it('waits for the invitation to finish before prompting on group details', async () => {
  router.url = '/join/token';
  TestBed.inject(PushService).start();
  await tick();
  expect(present).not.toHaveBeenCalled();
  router.url = '/groups/abc/details';
  events.next(new NavigationEnd(2, router.url, router.url));
  await tick();
  expect(present).toHaveBeenCalledTimes(1);
});

it.each(['Disabled', 'Enabled'])('skips native status %s', async (state) => {
  bridge.status.mockResolvedValue({ state });
  TestBed.inject(PushService).start();
  await tick();
  expect(present).not.toHaveBeenCalled();
  expect(localStorage.getItem('push.shown')).toBeNull();
});

it('does not retry an interrupted prompt after signing in without a restored session', async () => {
  localStorage.setItem('push.shown', '1');
  user.set(null);
  TestBed.inject(PushService).start();
  await tick();
  user.set({ id: 'one' });
  await tick();
  expect(present).not.toHaveBeenCalled();
});
