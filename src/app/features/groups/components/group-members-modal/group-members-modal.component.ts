import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { Component, computed, inject, Input, OnInit, signal } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
  GestureController,
  ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { addOutline, arrowBackOutline, checkmarkCircle } from 'ionicons/icons';
import { catchError, filter, forkJoin, from, map, Observable, of, switchMap, tap } from 'rxjs';
import { AvatarComponent } from 'src/app/shared/components/avatar/avatar.component';
import { ChipComponent } from 'src/app/shared/components/chip/chip.component';
import { RefreshDirective } from 'src/app/shared/directives/refresher.directive';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { GroupMember, GroupRole, isVirtualMember } from '../../models/group-member.model';
import { GroupMemberFacade } from '../../services/group-member-facade.service';
import { GroupService } from '../../services/group.service';
import { AddMemberModalComponent } from '../add-member-modal/add-member-modal.component';
import { disableAddMemberSheetDrag } from '../add-member-modal/add-member-sheet-gesture';
import { MemberActionsSheetComponent } from '../member-actions-sheet/member-actions-sheet.component';

@Component({
  selector: 'app-group-members-modal',
  templateUrl: './group-members-modal.component.html',
  styleUrls: ['./group-members-modal.component.scss'],
  standalone: true,
  imports: [
    OrbLoaderComponent,
    AvatarComponent,
    ChipComponent,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonIcon,
    IonList,
    IonItem,
    IonRefresher,
    IonRefresherContent,
    RefreshDirective,
    EmptyStateComponent,
  ],
})
export class GroupMembersModalComponent implements OnInit {
  @Input({ required: true }) groupId!: string;
  /** The viewer's own member id, from GroupOverview.currentMemberId. */
  @Input() currentMemberId: string | null = null;

  private modalController = inject(ModalController);
  private gestureController = inject(GestureController);
  private groupMemberFacade = inject(GroupMemberFacade);
  private groupService = inject(GroupService);

  members = signal<GroupMember[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  /** Non-zero right after a bulk add, driving the green confirmation banner. */
  addedCount = signal(0);

  /** Whether anything changed, so the caller knows to refresh its own list. */
  private changed = signal(false);

  private currency = '';
  private netByMemberId = signal(new Map<string, number>());

  withoutAccountCount = computed(() => this.members().filter((m) => isVirtualMember(m)).length);

  rows = computed(() =>
    this.members().map((member) => ({
      member,
      isOwner: member.groupRole === GroupRole.Owner,
      isVirtual: isVirtualMember(member),
    })),
  );

  /** Removal is owner-only on the backend, so don't offer it to anyone else. */
  private viewerIsOwner = computed(() =>
    this.members().some(
      (m) => m.memberId === this.currentMemberId && m.groupRole === GroupRole.Owner,
    ),
  );

  constructor() {
    addIcons({ addOutline, arrowBackOutline, checkmarkCircle });
  }

  ngOnInit(): void {
    this.load().subscribe();
  }

  readonly onRefresh = (): Observable<void> => this.load();

  dismiss(): void {
    this.modalController.dismiss(null, this.changed() ? 'confirm' : 'cancel');
  }

  openAddPeople(): void {
    from(
      this.modalController.create({
        component: AddMemberModalComponent,
        componentProps: {
          groupId: this.groupId,
          existingMemberIds: this.members().map((m) => m.memberId),
        },
        breakpoints: [0, 0.92],
        initialBreakpoint: 0.92,
        expandToScroll: false,
        handle: false,
      }),
    )
      .pipe(
        switchMap((modal) =>
          from(modal.present()).pipe(
            tap(() => disableAddMemberSheetDrag(modal, this.gestureController)),
            map(() => modal),
          ),
        ),
        switchMap((modal) => from(modal.onWillDismiss())),
        filter(({ role }) => role === 'confirm'),
        tap(({ data }) => {
          this.addedCount.set(data?.addedCount ?? 0);
          this.changed.set(true);
        }),
        switchMap(() => this.load()),
      )
      .subscribe();
  }

  openMemberActions(member: GroupMember): void {
    from(
      this.modalController.create({
        component: MemberActionsSheetComponent,
        componentProps: {
          groupId: this.groupId,
          member,
          currency: this.currency,
          netBalance: this.netByMemberId().get(member.memberId) ?? null,
          canRemove: this.viewerIsOwner() && member.memberId !== this.currentMemberId,
        },
        breakpoints: [0, 0.65],
        initialBreakpoint: 0.65,
      }),
    )
      .pipe(
        switchMap((modal) => from(modal.present()).pipe(map(() => modal))),
        switchMap((modal) => from(modal.onWillDismiss())),
        filter(({ role, data }) => role === 'confirm' && !!data?.removed),
        tap(() => {
          this.addedCount.set(0);
          this.changed.set(true);
        }),
        switchMap(() => this.load()),
      )
      .subscribe();
  }

  /** Returns the load so the refresher can wait for it; callers subscribe. */
  protected load(): Observable<void> {
    this.loading.set(true);
    this.error.set(null);

    // Balances are decoration here: if that call fails the member list must
    // still render, so it collapses to null rather than erroring the pair.
    return forkJoin({
      members: this.groupMemberFacade.getGroupMembers(this.groupId).pipe(
        catchError((err) => {
          this.error.set(apiErrorMessage(err, 'Could not load members.'));
          return of([] as GroupMember[]);
        }),
      ),
      balances: this.groupService
        .getGroupBalances(this.groupId)
        .pipe(catchError(() => of(null))),
    }).pipe(
      tap(({ members, balances }) => {
        this.members.set(members ?? []);
        this.currency = balances?.currency ?? '';
        this.netByMemberId.set(
          new Map((balances?.members ?? []).map((b) => [b.memberId, b.net])),
        );
        this.loading.set(false);
      }),
      map(() => void 0),
    );
  }
}
