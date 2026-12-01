import { computed, Injectable, isDevMode, OnDestroy, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { FirebaseRemoteConfig, GetValueSource } from '@capacitor-firebase/remote-config';
import { environment } from '../../../environments/environment';

export enum AppUpdateStatus {
  None = 'None',
  Optional = 'Optional',
  Required = 'Required',
}

interface UpdatePolicy {
  latestBuild: number;
  minimumSupportedBuild: number;
  updateUrl: string;
}

export interface AppUpdateState {
  status: AppUpdateStatus;
  installedVersion: string | null;
  installedBuild: number | null;
  latestBuild: number | null;
  minimumSupportedBuild: number | null;
  updateUrl: string | null;
}

@Injectable({ providedIn: 'root' })
export class AppUpdateService implements OnDestroy {
  private readonly current = signal<AppUpdateState>({
    status: AppUpdateStatus.None,
    installedVersion: null,
    installedBuild: null,
    latestBuild: null,
    minimumSupportedBuild: null,
    updateUrl: null,
  });
  readonly state = this.current.asReadonly();
  readonly status = computed(() => this.state().status);

  private policy: UpdatePolicy | null = null;
  private initialization?: Promise<void>;
  private inFlight?: Promise<void>;
  private listener?: PluginListenerHandle;
  private destroyed = false;
  private readonly storageKey = `shareorb.update-policy.v1.${Capacitor.getPlatform()}`;

  initialize(): Promise<void> {
    return (this.initialization ??= this.start());
  }

  private async start(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    // Register once without delaying local policy restoration.
    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void this.checkForUpdate();
    })
      .then(async (listener) => {
        if (this.destroyed) await listener.remove();
        else this.listener = listener;
      })
      .catch(() => this.diagnostic('Foreground listener unavailable.'));
    await this.initializeLocalPolicy();
  }

  checkForUpdate(): Promise<void> {
    if (!Capacitor.isNativePlatform() || this.destroyed) return Promise.resolve();

    return (this.inFlight ??= this.check()
      .catch(() => {
        this.diagnostic('Check unavailable; retaining last valid policy.');
      })
      .finally(() => {
        this.inFlight = undefined;
        // Notify presentation after every foreground check, including offline checks,
        // so timestamp-based optional dismissals can expire without a second listener.
        this.current.update((state) => ({ ...state }));
      }));
  }

  private async initializeLocalPolicy(): Promise<void> {
    if (!this.policy) {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(this.storageKey) || 'null');
        if (this.validPolicy(saved)) this.policy = saved;
      } catch {
        /* Storage is best effort and independent of authentication. */
      }
    }
    try {
      const info = await App.getInfo();
      const build = /^\d+$/.test(info.build) ? Number(info.build) : NaN;
      this.current.update((state) => ({
        ...state,
        installedVersion: info.version,
        installedBuild: this.validBuild(build) ? build : null,
      }));
    } catch {
      this.diagnostic('Installed build unavailable.');
    }
    this.evaluate();
  }

  private async check(): Promise<void> {
    await this.initialize();
    if (this.destroyed) return;
    // Read activated values before networking, including on an offline cold start.
    await this.readActivatedPolicy();
    try {
      await FirebaseRemoteConfig.setSettings({
        minimumFetchIntervalInSeconds: environment.production ? 7200 : 0,
        fetchTimeoutInSeconds: 4,
      });
      await FirebaseRemoteConfig.fetchAndActivate();
    } catch {
      this.diagnostic('Fetch unavailable; using activated or saved policy.');
    }
    await this.readActivatedPolicy();
  }

  private async readActivatedPolicy(): Promise<void> {
    try {
      // A single snapshot avoids mixing values from different activations. Read strings
      // because native numeric getters can truncate fractional build numbers.
      const { values } = await FirebaseRemoteConfig.getAll();
      const keys = ['latest_build', 'minimum_supported_build', 'update_url'];
      if (!keys.every((key) => values[key]?.source === GetValueSource.Remote)) return;
      const policy = {
        latestBuild: Number(values['latest_build'].value),
        minimumSupportedBuild: Number(values['minimum_supported_build'].value),
        updateUrl: values['update_url'].value,
      };
      if (!this.validPolicy(policy)) {
        this.diagnostic('Invalid policy ignored.');
        return;
      }
      this.policy = policy;
      this.evaluate();
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(policy));
      } catch {
        this.diagnostic('Policy persistence unavailable.');
      }
    } catch {
      this.diagnostic('Activated configuration unavailable.');
    }
  }

  private validBuild(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
  }

  private validPolicy(value: unknown): value is UpdatePolicy {
    if (!value || typeof value !== 'object') return false;
    const policy = value as UpdatePolicy;
    if (
      !this.validBuild(policy.latestBuild) ||
      !this.validBuild(policy.minimumSupportedBuild) ||
      policy.minimumSupportedBuild > policy.latestBuild ||
      typeof policy.updateUrl !== 'string'
    )
      return false;
    try {
      const url = new URL(policy.updateUrl);
      return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
    } catch {
      return false;
    }
  }

  private evaluate(): void {
    const build = this.state().installedBuild;
    const policy = this.policy;
    const status = this.determineUpdateStatus(build, policy);

    this.current.update((state) => ({ ...state, ...policy, status }));
    this.diagnostic('Evaluated update policy.');
  }

  private determineUpdateStatus(
    build: number | null,
    policy: UpdatePolicy | null,
  ): AppUpdateStatus {
    if (!build || !policy) return AppUpdateStatus.None;

    if (build < policy.minimumSupportedBuild) return AppUpdateStatus.Required;

    if (build < policy.latestBuild) return AppUpdateStatus.Optional;

    return AppUpdateStatus.None;
  }

  private diagnostic(message: string): void {
    try {
      if (isDevMode()) console.debug('[AppUpdate]', message, this.state());
    } catch {
      // Diagnostics must never reject a background operation.
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    void this.listener?.remove().catch(() => this.diagnostic('Listener cleanup unavailable.'));
  }
}
