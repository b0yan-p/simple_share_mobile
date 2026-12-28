import { groupPath, groupTab } from 'src/app/features/groups/models/group-route';
import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { localCalendarDate } from 'src/app/shared/utils/calendar-date';
import { CurrencyPickerComponent } from 'src/app/shared/components/currency-picker/currency-picker.component';
import { GroupFacade } from 'src/app/features/groups/services/group-facade.service';
import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonDatetime,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonModal,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ViewDidEnter,
  ViewWillEnter,
  ViewWillLeave,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  calendarOutline,
  chevronDownOutline,
  chevronForwardOutline,
  closeCircle,
  cloudOfflineOutline,
  informationCircleOutline,
  peopleOutline,
  receiptOutline,
  timeOutline,
  walletOutline,
} from 'ionicons/icons';
import { first, from, forkJoin } from 'rxjs';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { UiService } from 'src/app/core/services/ui.service';
import { GroupMember } from 'src/app/features/groups/models/group-member.model';
import { GroupMemberFacade } from 'src/app/features/groups/services/group-member-facade.service';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { CreateExpenseRequest } from '../../models/create-expense.model';
import { AllocationKind, draftKey, expensePath } from '../../models/expense-draft.model';
import { ExpenseDraftStore } from '../../services/expense-draft.store';
import { ExpenseFacade } from '../../services/expense-facade.service';
import { ExpenseService } from '../../services/expense.service';
import { AMOUNT_MAX, AMOUNT_MIN, DESCRIPTION_MAX_LENGTH } from '../../utils/expense.constants';
import { fromMinor, toMinor, hasTwoDecimalPrecision } from '../../utils/money.util';

/**
 * Add / Edit Expense. The page owns the whole expense draft: amount, description
 * and date are edited here, payer and split configuration are edited on their own
 * screens and committed back into the same draft. Nothing reaches the API until
 * `Save Expense`.
 */
@Component({
  selector: 'app-expense-item',
  templateUrl: './expense-item.component.html',
  styleUrls: ['./expense-item.component.scss'],
  imports: [
    OrbLoaderComponent,
    CurrencyPickerComponent,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    EmptyStateComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonButton,
    IonTitle,
    IonContent,
    IonFooter,
    IonInput,
    IonModal,
    IonDatetime,
    IonIcon,
    IonSpinner,
  ],
})
export class ExpenseItemComponent implements ViewDidEnter, ViewWillEnter, ViewWillLeave {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly expenseService = inject(ExpenseService);
  private readonly expenseFacade = inject(ExpenseFacade);
  private readonly toastService = inject(ToastService);
  private readonly groupMemberFacade = inject(GroupMemberFacade);
  readonly draftStore = inject(ExpenseDraftStore);
  readonly uiService = inject(UiService);

  private readonly groupFacade = inject(GroupFacade);
  readonly maxDate = localCalendarDate();
  get currency(): string {
    return this.draftStore.currency();
  }
  changeCurrency(value: string): void {
    this.draftStore.setCurrency(value);
  }
  readonly amountMax = AMOUNT_MAX;
  readonly descriptionMaxLength = DESCRIPTION_MAX_LENGTH;

  groupId = '';
  editMode = false;
  expenseId = '';
  pendingMode = false;
  pendingTempId = '';
  readonly editingSettleUp = signal(false);

  /** Members could not be loaded from either the network or the cache. */
  readonly membersError = signal(false);
  readonly loading = signal(true);
  readonly loadError = signal('');
  /** One save request at a time , guards against double taps on the CTA. */
  readonly saving = signal(false);

  private readonly formValid = signal(false);
  /** Bumped whenever control state changes, so template guards stay reactive. */
  private readonly formTick = signal(0);
  readonly descriptionFocused = signal(false);

  private readonly amountInput = viewChild<IonInput>('amountInput');
  /** A fresh expense opens with the keyboard up; a returning one must not. */
  private focusAmountOnEnter = false;
  /** Set just before opening an editor screen so leaving does not drop the draft. */
  private navigatingToEditor = false;

  readonly form = new FormGroup({
    totalAmount: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(AMOUNT_MIN),
      Validators.max(AMOUNT_MAX),
      (control) =>
        control.value == null || hasTwoDecimalPrecision(Number(control.value))
          ? null
          : { amountPrecision: true },
    ]),
    description: new FormControl<string>('', [
      Validators.required,
      Validators.maxLength(DESCRIPTION_MAX_LENGTH),
    ]),
    expenseDate: new FormControl<string | null>(localCalendarDate(), [Validators.required]),
  });

  readonly totalMinor = this.draftStore.totalMinor;
  readonly paidByRow = this.draftStore.paidByRow;
  readonly splitRow = this.draftStore.splitRow;
  readonly summary = this.draftStore.summary;

  /** Allocations are only worth complaining about once there is an amount. */
  readonly payerError = computed(() => this.totalMinor() > 0 && !this.draftStore.payerValid());
  readonly splitError = computed(() => this.totalMinor() > 0 && !this.draftStore.splitValid());

  readonly canSave = computed(() => {
    this.formTick();
    if (this.saving()) return false;
    if (this.editMode && !this.draftStore.draft()?.financialChanged)
      return this.form.controls.description.valid;
    return this.formValid() && this.draftStore.payerValid() && this.draftStore.splitValid();
  });

  /** Inline description error, shown only once the user has engaged with it. */
  readonly descriptionError = computed(() => {
    this.formTick();
    const control = this.form.controls.description;

    return control.invalid && (control.touched || control.dirty);
  });

  get saveLabel(): string {
    return this.pendingMode
      ? 'Update Pending'
      : this.editMode
        ? 'Update expense'
        : 'Save expense';
  }

  get title(): string {
    return this.pendingMode ? 'Edit Pending' : this.editMode ? 'Edit expense' : 'Add expense';
  }

  constructor() {
    addIcons({
      alertCircleOutline,
      calendarOutline,
      chevronDownOutline,
      chevronForwardOutline,
      closeCircle,
      cloudOfflineOutline,
      informationCircleOutline,
      peopleOutline,
      receiptOutline,
      timeOutline,
      walletOutline,
    });

    this.form.controls.totalAmount.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((amount) => {
        this.draftStore.setTotalMinor(toMinor(amount));
        this.draftStore.markFinancialChanged();
      });

    this.form.controls.description.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((description) =>
        this.draftStore.patchDetails({ description: description ?? '' }),
      );

    this.form.controls.expenseDate.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((expenseDate) =>
        this.draftStore.patchDetails({
          expenseDate: expenseDate?.slice(0, 10) ?? localCalendarDate(),
        }),
      );

    this.form.statusChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.formValid.set(this.form.valid);
      this.formTick.update((tick) => tick + 1);
    });
  }

  ionViewWillEnter(): void {
    // Focused flow: hide the bottom tab bar so only the pinned CTA shows.
    this.uiService.tabBarVisible.set(false);
    this.navigatingToEditor = false;
    this.saving.set(false);

    const params = this.route.snapshot.params;
    this.groupId = params['id'];
    this.expenseId = params['expenseId'] ?? '';
    this.pendingTempId = params['pendingId'] ?? '';
    this.editMode = !!this.expenseId;
    this.pendingMode = !!this.pendingTempId;
    if (!this.editMode) this.editingSettleUp.set(false);

    // Returning from the payer / split editor , the draft (and therefore the
    // members and the amounts) is already in place, so leave it alone.
    if (this.draftStore.isFor(this.currentDraftKey())) {
      this.focusAmountOnEnter = false;
      this.syncFormFromDraft();
      return;
    }

    this.focusAmountOnEnter = !this.editMode && !this.pendingMode;

    this.draftStore.clear();
    this.form.reset({ expenseDate: localCalendarDate() });
    this.formValid.set(this.form.valid);
    this.formTick.update((tick) => tick + 1);
    this.loadMembers();
  }

  /**
   * Ionic fires this once the page transition has finished, which is the point
   * the input is mounted and actually focusable , no setTimeout guessing at how
   * long the animation takes.
   */
  ionViewDidEnter(): void {
    if (!this.focusAmountOnEnter) return;

    this.focusAmountOnEnter = false;
    const input = this.amountInput();

    if (!input) return;

    from(input.setFocus()).pipe(first()).subscribe();
  }

  ionViewWillLeave(): void {
    // Restore the tab bar for the rest of the app.
    this.uiService.tabBarVisible.set(true);

    // Anything other than a hop to an editor screen ends the flow: drop the
    // draft so the next expense never starts from stale data.
    if (!this.navigatingToEditor) this.draftStore.clear();
  }

  /**
   * Public so the empty state can retry. The facade is network-first with a
   * cache fallback, which this screen used to reimplement without the fallback.
   */
  loadMembers(): void {
    this.loading.set(true);
    this.membersError.set(false);
    this.loadError.set('');

    if (this.pendingMode) {
      this.expenseFacade.getPendingExpense(this.pendingTempId).subscribe({
        next: (pending) => {
          if (!pending?.members) {
            this.loading.set(false);
            this.loadError.set('Saved member data is unavailable. Reconnect and try again.');
            return;
          }
          this.loadPendingExpenseData(this.currentDraftKey(), pending.members);
        },
        error: () => {
          this.loading.set(false);
          this.loadError.set('Could not load pending expense.');
        },
      });
      return;
    }

    forkJoin({
      members: this.groupMemberFacade.getGroupMembers(this.groupId),
      group: this.groupFacade.loadGroupOverview(this.groupId),
    }).subscribe({
      next: ({ members, group }) => {
        if (!group?.currency) {
          this.loading.set(false);
          this.membersError.set(true);
          this.loadError.set('Group currency is unavailable. Try again.');
          return;
        }
        const key = this.currentDraftKey();

        if (this.pendingMode) this.loadPendingExpenseData(key, members);
        else if (this.editMode) this.loadExpenseData(key, members);
        else {
          this.draftStore.start(key, this.groupId, members, group.currency);
          this.loading.set(false);
        }

        this.syncFormFromDraft();
      },
      // An inline state rather than a redirect: router.navigate() from the async
      // tail of ionViewWillEnter races the Ionic transition and can be dropped,
      // which left the user on a page with no members and no explanation.
      error: (err) => {
        this.loading.set(false);
        this.membersError.set(true);
        this.loadError.set(apiErrorMessage(err, 'Could not load group members.'));
      },
    });
  }

  openPayers(): void {
    this.openEditor('payers');
  }

  openSplit(): void {
    this.openEditor('splits');
  }

  /** Minor units as a major-unit number, for the `number` pipe. */
  major(minor: number): number {
    return fromMinor(minor);
  }

  /** Clears the description without giving the row a second tap target. */
  clearDescription(): void {
    this.form.controls.description.setValue('');
    this.form.controls.description.markAsTouched();
    this.formTick.update((tick) => tick + 1);
  }

  finishDescription(event: Event): void {
    event.preventDefault();
    (event.target as HTMLInputElement | null)?.blur();
  }

  submit(): void {
    if (!this.canSave()) return;

    const draft = this.draftStore.draft();

    if (!draft) return;

    this.saving.set(true);
    this.uiService.itemLoading.set(true);

    const basePayload: CreateExpenseRequest = {
      clientExpenseId: draft.expenseId,
      description: draft.description,
      expenseDate: draft.expenseDate.slice(0, 10),
      originalAmount: fromMinor(draft.totalMinor),
      originalCurrency: draft.currency,
      payments: toMemberAmounts(draft.payers.entries),
      splits: toMemberAmounts(draft.splits.entries),
    };

    const onError = (err: { error?: { detail?: string; message?: string } }) => {
      // The draft is deliberately left intact so the user can retry.
      this.saving.set(false);
      this.uiService.itemLoading.set(false);
      this.toastService.show('error', apiErrorMessage(err, 'Failed to save expense'));
    };

    if (this.pendingMode) {
      this.expenseFacade
        .updatePendingExpense(this.pendingTempId, this.groupId, basePayload)
        .subscribe({
          next: () => {
            this.finishSave('Pending expense updated');
            this.router.navigate(groupPath('groups', this.groupId, 'details'), {
              replaceUrl: true,
            });
          },
          error: onError,
        });
    } else if (this.editMode) {
      // The legacy service does not touch the cache, so drop it explicitly ,
      // otherwise the list would keep serving the pre-edit rows.
      this.expenseFacade
        .updateExpense(this.groupId, {
          id: this.expenseId,
          description: draft.description,
          ...(draft.financialChanged
            ? {
                financial: {
                  expenseDate: basePayload.expenseDate,
                  originalAmount: basePayload.originalAmount,
                  originalCurrency: basePayload.originalCurrency,
                  payments: basePayload.payments,
                  splits: basePayload.splits,
                },
              }
            : {}),
        })
        .subscribe({
          next: (refreshed) => {
            this.finishSave(
              refreshed ? 'Expense updated!' : 'Expense updated. Display may be out of date.',
            );
            this.router.navigate(
              groupPath(
                groupTab(this.route),
                this.groupId,
                'expenses',
                this.expenseId,
                'details',
              ),
              { replaceUrl: true },
            );
          },
          error: onError,
        });
    } else {
      this.expenseFacade.createExpense(this.groupId, basePayload).subscribe({
        next: ({ queued, refreshed }) => {
          this.finishSave(
            queued
              ? 'Expense saved offline, will sync when connected'
              : refreshed
                ? 'Expense added!'
                : 'Expense added. Display may be out of date.',
          );
          this.router.navigate(groupPath('groups', this.groupId, 'details'), {
            replaceUrl: true,
          });
        },
        error: onError,
      });
    }
  }

  protected get groupOverviewHref(): string {
    return groupPath('groups', this.groupId, 'details').join('/');
  }

  private finishSave(message: string): void {
    this.saving.set(false);
    this.uiService.itemLoading.set(false);
    this.draftStore.clear();
    this.toastService.show('success', message);
  }

  private openEditor(kind: AllocationKind): void {
    if (!this.draftStore.draft() || this.editingSettleUp()) return;

    this.navigatingToEditor = true;
    this.router.navigate([
      ...expensePath(groupTab(this.route), this.groupId, {
        expenseId: this.expenseId,
        pendingId: this.pendingTempId,
      }),
      kind === 'payers' ? 'payers' : 'split',
    ]);
  }

  private currentDraftKey(): string {
    return draftKey(groupTab(this.route), this.groupId, {
      expenseId: this.expenseId,
      pendingId: this.pendingTempId,
    });
  }

  private syncFormFromDraft(): void {
    const draft = this.draftStore.draft();

    if (!draft) return;

    this.form.patchValue(
      {
        totalAmount: draft.totalMinor ? fromMinor(draft.totalMinor) : null,
        description: draft.description,
        expenseDate: draft.expenseDate.slice(0, 10),
      },
      { emitEvent: false },
    );
    this.form.updateValueAndValidity({ emitEvent: false });
    this.formValid.set(this.form.valid);
  }

  private loadPendingExpenseData(key: string, members: GroupMember[]): void {
    this.expenseFacade.getPendingExpense(this.pendingTempId).subscribe({
      next: (pending) => {
        if (!pending) {
          this.loading.set(false);
          this.membersError.set(true);
          this.loadError.set('Pending expense was not found.');
          return;
        }

        this.draftStore.hydrate(key, this.groupId, members, {
          id: pending.tempId,
          description: pending.payload.description,
          expenseDate: pending.payload.expenseDate,
          totalAmount: pending.payload.originalAmount,
          currency: pending.payload.originalCurrency,
          payments: pending.payload.payments.map((x) => ({
            memberId: x.memberId,
            amount: x.originalAmount,
          })),
          splits: pending.payload.splits.map((x) => ({
            memberId: x.memberId,
            amount: x.originalAmount,
          })),
        });
        this.syncFormFromDraft();
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.membersError.set(true);
        this.loadError.set(apiErrorMessage(err, 'Failed to load pending expense'));
      },
    });
  }

  private loadExpenseData(key: string, members: GroupMember[]): void {
    this.expenseService.getExpense(this.groupId, this.expenseId).subscribe({
      next: (expense) => {
        this.editingSettleUp.set(expense.isSettleUp);
        this.draftStore.hydrate(key, this.groupId, members, {
          id: expense.id,
          description: expense.description,
          expenseDate: expense.expenseDate,
          totalAmount: expense.originalAmount,
          currency: expense.originalCurrency,
          payments: expense.paidBy.map((x) => ({
            memberId: x.memberId,
            amount: x.originalAmount,
          })),
          splits: expense.splittedBy.map((x) => ({
            memberId: x.memberId,
            amount: x.originalAmount,
          })),
        });
        this.syncFormFromDraft();
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.membersError.set(true);
        this.loadError.set(apiErrorMessage(err, 'Failed to load expense'));
      },
    });
  }
}

function toMemberAmounts(
  entries: readonly { memberId: string; selected: boolean; amountMinor: number }[],
) {
  return entries
    .filter((entry) => entry.selected && entry.amountMinor > 0)
    .map((entry) => ({
      memberId: entry.memberId,
      originalAmount: fromMinor(entry.amountMinor),
    }));
}
