import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonSpinner,
  IonTitle,
  IonToolbar,
  NavController,
  Platform,
  ViewWillEnter,
  ViewWillLeave,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircle, chevronBackOutline } from 'ionicons/icons';
import { distinctUntilChanged, map, Subscription } from 'rxjs';
import {
  InvitationNavigationInfo,
  invitationReturnUrl,
} from 'src/app/auth/services/invitation-navigation';
import { TokenStorageService } from 'src/app/auth/services/token-storage.service';
import { PendingInvitationService } from 'src/app/auth/services/pending-invitation.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { AvatarComponent } from 'src/app/shared/components/avatar/avatar.component';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { InvitePreview } from '../../models/invite-preview.model';
import { GroupFacade } from '../../services/group-facade.service';
import { GroupService } from '../../services/group.service';

/**
 * Entry point for an invite link or QR scan. Lives outside the tab shell: the
 * route preserves the existing shell when opened from a running session.
 */
@Component({
  selector: 'app-join-group',
  templateUrl: './join-group.component.html',
  styleUrls: ['./join-group.component.scss'],
  standalone: true,
  imports: [
    OrbLoaderComponent,
    AvatarComponent,
    EmptyStateComponent,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButton,
    IonButtons,
    IonIcon,
    IonSpinner,
  ],
})
export class JoinGroupComponent implements OnInit, ViewWillEnter, ViewWillLeave {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private readonly nav = inject(NavController);
  private readonly platform = inject(Platform);
  private readonly session = inject(TokenStorageService);
  private backSubscription?: Subscription;
  private leaving = false;
  private returnTo = this.currentInvitationReturn();
  private groupService = inject(GroupService);
  private groupFacade = inject(GroupFacade);
  private toastService = inject(ToastService);

  private readonly invitations = inject(PendingInvitationService);
  private readonly destroyRef = inject(DestroyRef);
  private previewRequest?: Subscription;
  private joinRequest?: Subscription;
  token = '';

  /**
   * Only known once the preview lands: the link carries a token, and the group
   * id it belongs to is deliberately not derivable from it.
   */
  private groupId: string | null = null;

  preview = signal<InvitePreview | null>(null);
  loading = signal(true);
  failed = signal(false);
  failureMessage = signal('');
  joining = signal(false);
  joined = signal(false);
  /** The backend treats re-joining as success, so say so instead of celebrating. */
  alreadyMember = signal(false);

  constructor() {
    this.destroyRef.onDestroy(() => this.backSubscription?.unsubscribe());
    addIcons({ alertCircleOutline, checkmarkCircle, chevronBackOutline });
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('token') ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((token) => {
        this.returnTo = this.currentInvitationReturn() ?? this.returnTo;
        this.joinRequest?.unsubscribe();
        this.token = token;
        this.groupId = null;
        this.preview.set(null);
        this.joined.set(false);
        this.joining.set(false);
        this.alreadyMember.set(false);
        this.loadPreview();
      });
  }

  loadPreview(): void {
    this.previewRequest?.unsubscribe();
    this.loading.set(true);
    this.failed.set(false);
    this.failureMessage.set('');

    this.previewRequest = this.groupService
      .getInvitePreview(this.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.preview.set(preview);
          this.groupId = preview.groupId;
          this.loading.set(false);
        },
        error: (err) => {
          if (err instanceof HttpErrorResponse && err.status === 404) {
            this.invitations.clear(this.token);
          }
          this.failed.set(true);
          this.failureMessage.set(
            err instanceof HttpErrorResponse && err.status === 404
              ? 'This invite link is no longer valid, or the group has been removed.'
              : apiErrorMessage(err, 'Could not load this invitation.'),
          );
          this.loading.set(false);
        },
      });
  }

  join(): void {
    if (this.joining()) return;
    this.joining.set(true);

    this.joinRequest = this.groupFacade
      .joinGroup(this.token)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.invitations.clear(this.token);
          this.joining.set(false);
          this.groupId = result.groupId;
          this.alreadyMember.set(result.alreadyMember);
          this.joined.set(true);
        },
        error: (err) => {
          if (
            err instanceof HttpErrorResponse &&
            err.status === 404 &&
            ['invite_not_found', 'group_not_found'].includes(err.error?.code)
          ) {
            this.invitations.clear(this.token);
          }
          this.joining.set(false);
          this.toastService.show('error', apiErrorMessage(err, 'Could not join group.'));
        },
      });
  }

  ionViewWillEnter(): void {
    this.backSubscription?.unsubscribe();
    // Warm invitations have a native outlet predecessor. Only cold entry
    // needs a page-scoped fallback.
    if (!this.returnTo) {
      this.backSubscription = this.platform.backButton.subscribeWithPriority(1, () => {
        void this.cancel();
      });
    }
  }

  ionViewWillLeave(): void {
    this.backSubscription?.unsubscribe();
  }

  canLeave(): boolean {
    if (!this.session.isAuthenticated()) return true;
    if (this.joining()) return false;
    this.invitations.clear(this.token);
    return true;
  }

  async openGroup(): Promise<void> {
    if (!this.groupId || this.leaving) return;
    this.leaving = true;
    const groupPath = ['/groups', this.groupId, 'details'];
    const invitationReturnTo = this.returnTo ?? '/home';
    try {
      if (this.returnTo) {
        // Restore the shell before opening its child route, so replacing the
        // invitation never removes a view from the nested tab outlet.
        if (!(await this.nav.navigateBack(this.returnTo, { animated: false }))) return;
        if (
          this.router.url.split(/[?#]/, 1)[0] ===
          this.router.serializeUrl(this.router.createUrlTree(groupPath))
        )
          return;
        await this.nav.navigateForward(groupPath, { info: { invitationReturnTo } });
      } else {
        await this.nav.navigateRoot(groupPath, {
          replaceUrl: true,
          info: { invitationReturnTo },
        });
      }
    } finally {
      this.leaving = false;
    }
  }

  async cancel(): Promise<void> {
    if (this.joining() || this.leaving) return;
    this.leaving = true;
    try {
      if (this.returnTo && this.session.isAuthenticated()) {
        await this.nav.navigateBack(this.returnTo);
      } else {
        this.invitations.clear(this.token);
        await this.nav.navigateRoot(this.session.isAuthenticated() ? '/home' : '/welcome', {
          replaceUrl: true,
        });
      }
    } finally {
      this.leaving = false;
    }
  }

  private currentInvitationReturn(): string | undefined {
    const info = this.router.currentNavigation()?.extras.info as
      InvitationNavigationInfo | undefined;
    return invitationReturnUrl(info?.invitationReturnTo);
  }
}
