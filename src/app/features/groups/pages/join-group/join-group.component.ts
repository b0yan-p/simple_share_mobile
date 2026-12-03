import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircle, chevronBackOutline } from 'ionicons/icons';
import { distinctUntilChanged, map, Subscription } from 'rxjs';
import { PendingInvitationService } from 'src/app/auth/services/pending-invitation.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { ToastService } from 'src/app/core/services/toast.service';
import { AvatarComponent } from 'src/app/shared/components/avatar/avatar.component';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { InvitePreview } from '../../models/invite-preview.model';
import { GroupFacade } from '../../services/group-facade.service';
import { GroupService } from '../../services/group.service';

/**
 * Entry point for an invite link or QR scan. Lives outside the tab shell: the
 * user arrives here from outside the app, with nowhere to navigate back to.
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
    IonIcon,
    IonSpinner,
  ],
})
export class JoinGroupComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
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
          this.toastService.errorToast(apiErrorMessage(err, 'Could not join group.'));
        },
      });
  }

  openGroup(): void {
    if (this.groupId) {
      this.router.navigate(['groups', this.groupId, 'details'], { replaceUrl: true });
    }
  }

  goHome(): void {
    this.invitations.clear(this.token);
    this.router.navigate(['home']);
  }
}
