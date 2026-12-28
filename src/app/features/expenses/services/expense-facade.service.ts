import { inject, Injectable, InjectionToken } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  concatMap,
  filter,
  defer,
  EMPTY,
  expand,
  from,
  map,
  merge,
  Observable,
  of,
  reduce,
  skip,
  Subject,
  Subscription,
  switchMap,
  tap,
  toArray,
  finalize,
  takeUntil,
} from 'rxjs';
import { ShareOrbIdbService } from 'src/app/core/services/shareorb-idb.service';
import { NetworkService } from 'src/app/core/services/network.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { UiService } from 'src/app/core/services/ui.service';
import { LoadStatus } from 'src/app/core/store/models/list-state.model';
import { runAndSettle } from 'src/app/shared/utils/settle.helper';
import { CreateExpenseRequest, UpdateExpenseRequest } from '../models/create-expense.model';
import { ExpenseListItem, ExpenseListItemDetails } from '../models/expense-list-item.model';
import { ExpenseDetail } from '../models/expense.model';
import { mapExpenses } from '../utils/expense-list.utils';
import { ExpenseApiService } from './expense-api.service';
import { ExpenseIdbService, PendingExpense } from './expense-idb.service';
import { ExpensePaginatorService } from './expense-paginator.service';
import { ExpenseStore } from './expense-store';

const EXPENSE_CACHE_EVENTS = new InjectionToken('Expense cache events', {
  providedIn: 'root',
  factory: () => ({
    syncing: false,
    invalidated: new Subject<{ groupId: string; source: ExpenseFacade }>(),
  }),
});

@Injectable({
  providedIn: 'root',
})
export class ExpenseFacade {
  private readonly expenseApi = inject(ExpenseApiService);
  private readonly paginator = inject(ExpensePaginatorService);
  readonly store = inject(ExpenseStore);
  private readonly toastService = inject(ToastService);
  private readonly ui = inject(UiService);
  private readonly networkService = inject(NetworkService);
  private readonly idb = inject(ExpenseIdbService);

  private readonly database = inject(ShareOrbIdbService);
  private readonly cacheEvents = inject(EXPENSE_CACHE_EVENTS);
  private invalidatedGroupId: string | null = null;
  $loadExpenses?: Subscription;

  /**
   * Emits once every time a page load settles — success, empty, cached-only or
   * error alike, since every branch of the pipeline ends in `of([])`. This is
   * the completion signal the pull-to-refresh spinner waits on.
   */
  private readonly expensesSettled = new Subject<void>();

  constructor() {
    this.cacheEvents.invalidated.pipe(takeUntilDestroyed()).subscribe(({ groupId, source }) => {
      if (source !== this && this.store.key() === groupId) this.invalidatedGroupId = groupId;
    });
  }

  refreshInvalidatedExpenses(groupId: string): void {
    if (this.invalidatedGroupId !== groupId || !this.networkService.isOnline()) return;
    this.loadExpenses(groupId, { force: true, skipCache: true, preservePages: true });
  }

  // #region load methods
  /**
   * Loads the first page for a group, or does nothing when the store already
   * holds fresh data for it. The early return is what keeps the list intact
   * across tab switches and detail navigation: $loadExpenses lives on this
   * facade for this tab rather than on the component, so leaving it subscribed leaves the
   * pageRequest$ pipeline — and therefore the infinite scroll offset — exactly
   * where the user left it.
   */
  loadExpenses(
    groupId: string,
    opts: {
      force?: boolean;
      skipCache?: boolean;
      silentError?: boolean;
      preservePages?: boolean;
    } = {},
  ): void {
    if (!opts.force && this.$loadExpenses && this.store.isFreshFor(groupId)) return;

    this.$loadExpenses?.unsubscribe();
    this.invalidatedGroupId = null;
    const pageSize = this.paginator.pageSize();
    const loadedCount =
      opts.preservePages && this.store.key() === groupId
        ? this.store.items().reduce((count, month) => count + month.expenses.length, 0)
        : 0;
    const targetCount = Math.max(pageSize, loadedCount);
    // A cache-skipping reload has nothing to repaint the list with, so it keeps
    // the current items until the fresh page lands.
    if (opts.skipCache && this.store.key() === groupId) this.store.reload(groupId);
    else this.store.reset(groupId);
    this.store.setLoading();
    this.paginator.resetPagination();
    this.paginator.totalCount.set(0);

    const firstPage = { skip: 0, take: pageSize };

    // Use of(firstPage) to trigger the initial load synchronously — avoids the
    // ReplaySubject replay race where pageRequest$ would emit the stale skip value
    // before resetPagination()'s effect fires, causing a double request.
    // pageRequest$ is used only for "load more" (skip > 0).
    const ref$ = merge(
      of(firstPage),
      this.paginator.pageRequest$.pipe(
        skip(1),
        filter((page) => page.skip > Math.max(0, targetCount - pageSize)),
      ),
    ).pipe(
      switchMap((page) => {
        this.paginator.pageLoading.set(page.skip > 0);
        this.ui.listLoading.set(true);

        if (page.skip === 0) {
          return this.loadFirstPage(
            groupId,
            page,
            opts.skipCache ?? false,
            opts.silentError ?? false,
            targetCount,
          );
        }

        return this.loadNextPage(groupId, page);
      }),
    );

    this.$loadExpenses = ref$.subscribe({
      next: () => this.expensesSettled.next(),
      error: (err) => console.log('error in facade: ', err),
    });
  }

  /**
   * `skipCache` is what makes a pull-to-refresh show only server data: the IDB
   * record is left in place (so a failed request keeps its fallback) but it is
   * not painted, and it gets overwritten once the fresh page lands.
   */
  private loadFirstPage(
    groupId: string,
    page: { skip: number; take: number },
    skipCache = false,
    silentError = false,
    targetCount = page.take,
  ) {
    const cached$: Observable<{ items: ExpenseListItemDetails[]; totalCount: number } | null> =
      skipCache
        ? of(null)
        : this.idb.getExpenses(groupId).pipe(
            catchError((err) => {
              console.warn('Could not read cached expenses', err);
              return of(null);
            }),
          );

    return cached$.pipe(
      switchMap((cached) => {
        if (cached) {
          console.log(
            `[IDB HIT] group=${groupId}, items=${cached.items.length}, totalCount=${cached.totalCount}`,
          );
          this.paginator.totalCount.set(cached.totalCount);
          this.store.setItems(mapExpenses(cached.items));
          this.store.setReady();
        }

        if (!this.networkService.isOnline()) {
          this.ui.listLoading.set(false);
          this.paginator.pageLoading.set(false);
          if (!cached) {
            this.store.setError('No saved expenses on this device. Reconnect and try again.');
          }
          return of([] as ExpenseListItem[]);
        }

        const fetchPage = (skip: number) =>
          this.expenseApi
            .getExpenses(groupId, { ...page, skip })
            .pipe(map((result) => ({ ...result, nextOffset: skip + result.data.length })));

        return fetchPage(page.skip).pipe(
          expand(({ data, nextOffset, totalCount }) =>
            data.length && nextOffset < Math.min(targetCount, totalCount)
              ? fetchPage(nextOffset)
              : EMPTY,
          ),
          reduce(
            (window, result) => {
              window.data.push(...result.data);
              window.totalCount = result.totalCount;
              return window;
            },
            { data: [] as ExpenseListItemDetails[], totalCount: 0 },
          ),
          switchMap((res) => {
            const items = res.data;
            if (targetCount > page.take) {
              this.paginator.setPagination(Math.max(0, items.length - page.take), page.take);
            }
            this.paginator.totalCount.set(res.totalCount);
            console.log(
              `[API] group=${groupId}, items=${items.length}, totalCount=${res.totalCount}, skip=${page.skip}`,
            );

            if (!items.length) {
              this.ui.listLoading.set(false);
              this.paginator.pageLoading.set(false);
              if (res.totalCount > 0) {
                if (cached)
                  this.toastService.show(
                    'warning',
                    'Could not refresh expenses. Showing cached data.',
                  );
                else this.store.setError('Could not load expenses. Please try again.');
                return of([] as ExpenseListItem[]);
              }
              this.store.setItems([]);
              this.store.setReady();
              this.idb.saveExpenses(groupId, res.totalCount, []).subscribe({
                error: (err) => console.warn('Could not cache empty expense list', err),
              });
              return of([] as ExpenseListItem[]);
            }

            return this.idb.saveExpenses(groupId, res.totalCount, items).pipe(
              catchError((err) => {
                console.warn('Could not cache expenses', err);
                return of(void 0);
              }),
              tap(() => {
                this.ui.listLoading.set(false);
                this.paginator.pageLoading.set(false);
                this.store.setItems(mapExpenses(items));
                this.store.setReady();
              }),
              switchMap(() => of([] as ExpenseListItem[])),
            );
          }),
          catchError((err) => this.handleError(err, groupId, silentError)),
        );
      }),
      catchError((err) => this.handleError(err, groupId, silentError)),
    );
  }

  private loadNextPage(groupId: string, page: { skip: number; take: number }) {
    if (!this.networkService.isOnline()) {
      this.ui.listLoading.set(false);
      this.paginator.pageLoading.set(false);
      this.toastService.show('error', 'Cannot load more while offline');
      return of([] as ExpenseListItem[]);
    }

    return this.expenseApi.getExpenses(groupId, page).pipe(
      switchMap((res) => {
        const newItems = res?.data ?? [];
        this.paginator.totalCount.set(res.totalCount);
        console.log(
          `[API] group=${groupId}, items=${newItems.length}, totalCount=${res.totalCount}, skip=${page.skip}`,
        );

        if (!newItems.length) {
          this.ui.listLoading.set(false);
          this.paginator.pageLoading.set(false);
          return of([] as ExpenseListItem[]);
        }

        // Other tabs can write the shared cache. Append to this tab's own loaded pages.
        const previousItems = this.store.items().flatMap((month) => month.expenses);
        const allItems = [...previousItems, ...newItems];
        return this.idb.saveExpenses(groupId, res.totalCount, allItems).pipe(
          catchError((err) => {
            console.warn('Could not cache expense page', err);
            return of(void 0);
          }),
          tap(() => {
            this.ui.listLoading.set(false);
            this.paginator.pageLoading.set(false);
            this.store.setItems(mapExpenses(allItems));
            this.store.setReady();
          }),
          switchMap(() => of([] as ExpenseListItem[])),
        );
      }),
      catchError((err) => this.handleError(err, groupId)),
    );
  }

  private handleError(err: any, groupId?: string, silentError = false) {
    console.warn(`[API ERROR] group=${groupId}`, err);
    if (this.paginator.pageLoading()) this.paginator.pageError.set(true);
    this.ui.listLoading.set(false);
    this.paginator.pageLoading.set(false);
    const message = apiErrorMessage(err, 'Failed to load expenses');
    this.store.setError(message);
    if (this.store.items().length && !silentError) this.toastService.show('error', message);
    return of([] as ExpenseListItem[]);
  }

  loadExpense(groupId: string, expenseId: string): Observable<ExpenseDetail> {
    return this.expenseApi.getExpense(groupId, expenseId);
  }
  // #endregion

  // #region Mutation methods
  createExpense(
    groupId: string,
    payload: CreateExpenseRequest,
  ): Observable<{ id: string; queued: boolean; refreshed: boolean }> {
    return this.idb
      .savePendingExpense({
        userId: this.database.userId,
        tempId: payload.clientExpenseId,
        groupId,
        payload,
        createdAt: new Date().toISOString(),
      })
      .pipe(
        concatMap(() =>
          this.networkService.isOnline()
            ? this.syncPendingExpenses(payload.clientExpenseId)
            : of(void 0),
        ),
        concatMap(() => this.idb.getPendingExpense(payload.clientExpenseId)),
        concatMap((pending) =>
          pending
            ? of({ id: payload.clientExpenseId, queued: true, refreshed: true })
            : this.refreshAfterMutation(groupId).pipe(
                map((refreshed) => ({ id: payload.clientExpenseId, queued: false, refreshed })),
              ),
        ),
      );
  }

  updateExpense(groupId: string, payload: UpdateExpenseRequest): Observable<boolean> {
    return this.expenseApi
      .updateExpense(groupId, payload)
      .pipe(concatMap(() => this.refreshAfterMutation(groupId)));
  }

  deleteExpense(groupId: string, expenseId: string): Observable<boolean> {
    return this.expenseApi
      .deleteExpense(groupId, expenseId)
      .pipe(concatMap(() => this.refreshAfterMutation(groupId)));
  }

  /** A successful mutation stays successful if its subsequent local refresh fails. */
  refreshAfterMutation(groupId: string): Observable<boolean> {
    return defer(() => this.refreshExpenses(groupId, true)).pipe(
      map(() => this.store.status() !== LoadStatus.Error),
      catchError((error) => {
        console.warn('[EXPENSE] Could not refresh after accepted mutation', error);
        return of(false);
      }),
    );
  }
  // #endregion

  // #region pending expense operations
  getPendingExpenses(): Observable<PendingExpense[]> {
    return this.idb.getPendingExpenses();
  }

  getPendingExpense(tempId: string): Observable<PendingExpense | undefined> {
    return this.idb.getPendingExpense(tempId);
  }

  updatePendingExpense(
    tempId: string,
    groupId: string,
    payload: CreateExpenseRequest,
  ): Observable<void> {
    return this.idb.savePendingExpense({
      userId: this.database.userId,
      tempId,
      groupId,
      payload,
      createdAt: new Date().toISOString(),
    });
  }

  removePendingExpense(tempId: string): Observable<void> {
    return this.idb.deletePendingExpense(tempId);
  }
  // #endregion

  // #region sync/refresh methods
  /**
   * Drops the cached pages and reloads the first one. Call this after every
   * mutation, including the ones made through the legacy ExpenseService: Ionic
   * keeps the group screen alive while an expense page is pushed on top of it,
   * so ExpenseListComponent.ngOnInit does not reliably run again on the way
   * back and cannot be relied on to notice that the data went stale.
   */
  refreshExpenses(groupId: string, silentError = false): Observable<void> {
    return this.invalidateExpenses(groupId).pipe(
      switchMap(() => this.reloadExpenses(groupId, silentError, true)),
    );
  }

  /**
   * Reloads from the API without painting the cache. Mutations retain the
   * loaded page window so a return to the list keeps its scrollable content.
   */
  reloadExpenses(
    groupId: string,
    silentError = false,
    preservePages = false,
  ): Observable<void> {
    return runAndSettle(this.expensesSettled, () =>
      this.loadExpenses(groupId, {
        force: true,
        skipCache: true,
        silentError,
        preservePages,
      }),
    );
  }

  syncPendingExpenses(creatingId?: string): Observable<void> {
    return defer(() => {
      if (this.cacheEvents.syncing || this.database.blocked) return of(void 0);
      this.cacheEvents.syncing = true;
      return this.idb.getPendingExpenses().pipe(
        catchError((error) => {
          console.error('[SYNC] Could not read pending expenses', error);
          this.toastService.show('warning', 'Could not read pending expenses on this device.');
          return of([] as PendingExpense[]);
        }),
        switchMap((pending) => {
          if (!pending.length) return of(void 0);

          return from(pending).pipe(
            concatMap((item) =>
              this.idb.markAttempted(item.tempId).pipe(
                concatMap((current) =>
                  this.expenseApi.createExpense(current.groupId, {
                    ...current.payload,
                    clientExpenseId: current.tempId,
                  }),
                ),
                map(() => true),
                catchError((err) =>
                  this.idb
                    .recordPendingError(
                      item.tempId,
                      err?.error?.detail ?? 'Could not confirm sync. Retry when online.',
                      [400, 403, 404, 422].includes(err?.status),
                    )
                    .pipe(
                      map(() => false),
                      catchError((storageError) => {
                        console.error('[SYNC] Could not record pending error', storageError);
                        this.toastService.show(
                          'warning',
                          'Could not save the sync error on this device.',
                        );
                        return of(false);
                      }),
                    ),
                ),
                concatMap((accepted) =>
                  accepted
                    ? this.afterAcceptance(() =>
                        this.idb.deletePendingExpense(item.tempId),
                      ).pipe(
                        concatMap(() =>
                          this.afterAcceptance(() => this.invalidateExpenses(item.groupId)),
                        ),
                        map(() => true),
                      )
                    : of(false),
                ),
              ),
            ),
            toArray(),
            tap((results) => {
              // The expense form confirms the current save separately.
              const synced = results.filter(
                (ok, i) => ok && pending[i].tempId !== creatingId,
              ).length;
              const failed = results.filter((ok) => !ok).length;
              const syncConfirmation =
                synced > 0
                  ? `${synced} pending expense${synced > 1 ? 's' : ''} synced successfully.`
                  : '';
              if (failed > 0) {
                this.toastService.show(
                  'error',
                  `${syncConfirmation} Failed to sync ${failed} expense${failed > 1 ? 's' : ''}. Will retry when online.`.trim(),
                );
              } else if (syncConfirmation) {
                this.toastService.show('success', syncConfirmation);
              }
            }),
            map(() => void 0),
          );
        }),
        takeUntil(this.database.ended),
        finalize(() => {
          this.cacheEvents.syncing = false;
        }),
      );
    });
  }
  // #endregion

  // #region util methods
  /**
   * Call after any mutation, including ones made through the legacy
   * ExpenseService: drops the cached page data and marks the store stale so the
   * next visit to the list refetches instead of serving what it already holds.
   */
  invalidateExpenses(groupId: string): Observable<void> {
    if (this.store.key() === groupId) {
      this.store.invalidate();
      this.invalidatedGroupId = groupId;
    }
    return this.idb
      .deleteExpenses(groupId)
      .pipe(finalize(() => this.cacheEvents.invalidated.next({ groupId, source: this })));
  }

  private afterAcceptance(operation: () => Observable<void>): Observable<void> {
    return defer(operation).pipe(
      catchError((error) => {
        console.error('[EXPENSE] Local update failed after server acceptance', error);
        this.toastService.show('warning', 'Expense saved. Local data could not be refreshed.');
        return of(void 0);
      }),
    );
  }
}
