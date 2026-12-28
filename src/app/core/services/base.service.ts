import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  catchError,
  EMPTY,
  filter,
  finalize,
  first,
  map,
  Observable,
  Subject,
  Subscription,
  switchMap,
  tap,
} from 'rxjs';
import { environment } from 'src/environments/environment';
import { runAndSettle } from '../../shared/utils/settle.helper';
import { BaseModel } from '../models/base-model';
import { PageData } from '../models/page-data';
import { PaginatorService } from './paginator.service';
import { apiErrorMessage } from './api-error';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { UiService } from './ui.service';

@Injectable({
  providedIn: 'root',
})
export abstract class BaseService<
  ListT extends BaseModel = any,
  ItemT extends BaseModel = any,
  UpdateT extends BaseModel = any,
  CreateT = any,
> extends PaginatorService {
  protected httpClient = inject(HttpClient);
  protected toastService = inject(ToastService);
  protected uiService = inject(UiService);

  protected abstract get ctrlApi(): string;
  protected abstract get listApi(): string | null;

  private rootUrl = environment.baseAPIUrl;

  items = signal<ListT[]>([]);
  listError = signal<string | null>(null);
  listLoading = signal(false);

  private listSubscription?: Subscription;

  /**
   * Emits once every time a list page request settles. It has to be driven by
   * finalize rather than the subscriber: the catchError below rethrows, which
   * tears the subscription down, and a pull-to-refresh waiting on a `next` that
   * never comes would leave its spinner running forever.
   */
  protected readonly listSettled = new Subject<void>();

  public get baseApi(): string {
    return `${this.rootUrl}/${this.ctrlApi}`;
  }

  public getAll(url?: string): void {
    this.listSubscription?.unsubscribe();
    this.listError.set(null);
    this.resetPagination();

    const api = this.buildApiUrl(url ?? this.listApi);

    this.listSubscription = this.pageRequest$
      .pipe(
        switchMap((qp) => {
          this.uiService.listLoading.set(qp.skip === 0);
          this.listLoading.set(qp.skip === 0);
          this.pageLoading.set(qp.skip > 0);

          return this.httpClient
            .get<PageData<ListT>>(api, {
              params: { skip: this.pageRequest().skip, take: this.pageRequest().take },
            })
            .pipe(
              first(),
              map((e) => {
                this.totalCount.set(e.totalCount);
                return this.customListMap(e.data);
              }),
              tap(() => {
                this.uiService.listLoading.set(false);
                this.listLoading.set(false);
                this.pageLoading.set(false);
              }),
              catchError((err) => {
                if (this.pageLoading()) this.pageError.set(true);
                console.error(err);
                this.uiService.listLoading.set(false);
                this.listLoading.set(false);
                this.pageLoading.set(false);
                const message = apiErrorMessage(err, 'Failed to load data.');
                this.listError.set(message);
                if (this.items().length) this.toastService.show('error', message);
                return EMPTY;
              }),
              finalize(() => this.listSettled.next()),
            );
        }),
      )
      .subscribe((data) => {
        if (this.pageRequest().skip === 0) this.items.set([...data]);
        else this.items.set([...(this.items() ?? []), ...data]);
      });
  }

  /**
   * Pull-to-refresh: getAll() already resets pagination and replaces `items` at
   * skip 0, so this reloads page one and completes once the request settles.
   */
  public refreshList(url?: string): Observable<void> {
    return runAndSettle(this.listSettled, () => this.getAll(url));
  }

  public cancelList(): void {
    this.listSubscription?.unsubscribe();
    this.listSubscription = undefined;
  }

  public getOne(route: ActivatedRoute): Observable<ItemT> {
    return route.params.pipe(
      first(),
      filter((p) => p['id'] !== 'new'),
      switchMap((p) => this.httpClient.get<ItemT>(`${this.baseApi}/${p['id']}`)),
      finalize(() => this.uiService.itemLoading.set(false)),
      catchError((err) => {
        console.error(err);
        throw err;
      }),
    );
  }

  public update(payload: UpdateT): Observable<ItemT> {
    this.uiService.itemLoading.set(true);

    return this.httpClient.put<ItemT>(`${this.baseApi}`, payload).pipe(
      first(),
      finalize(() => this.uiService.itemLoading.set(false)),
      tap((res) => {
        let newData: ListT[] = this.items().map((e) =>
          e.id != res.id ? { ...e } : this.mapToListItem(res),
        );
        this.items.set([...newData]);
      }),
      catchError((err) => {
        console.error(err);
        this.uiService.itemLoading.set(false);
        this.toastService.show('error', apiErrorMessage(err, 'Failed to update item.'));
        throw err;
      }),
    );
  }

  public create(payload: CreateT): Observable<ItemT> {
    this.uiService.itemLoading.set(true);

    return this.httpClient.post<ItemT>(`${this.baseApi}`, payload).pipe(
      first(),
      finalize(() => this.uiService.itemLoading.set(false)),
      tap((res) => {
        this.items.set([this.mapToListItem(res), ...this.items()]);
      }),
      catchError((err) => {
        console.error(err);
        this.uiService.itemLoading.set(false);
        this.toastService.show('error', apiErrorMessage(err, 'Failed to create item.'));
        throw err;
      }),
    );
  }

  public delete(id: string) {
    this.uiService.itemLoading.set(true);

    return this.httpClient.delete(`${this.baseApi}/${id}`).pipe(
      first(),
      finalize(() => this.uiService.itemLoading.set(false)),
      tap((res) => {
        const i = this.items().findIndex((e) => e.id === id);

        if (i === -1) return;

        const arr = [...this.items()];
        arr.splice(i, 1);
        this.items.set([...arr]);
      }),
      catchError((err) => {
        console.error(err);
        this.uiService.itemLoading.set(false);
        this.toastService.show('error', apiErrorMessage(err, 'Failed to delete item.'));
        throw err;
      }),
    );
  }

  protected mapToListItem(item: ItemT): ListT {
    return {} as any;
  }

  protected customListMap(items: any[]): ListT[] {
    return items;
  }

  private buildApiUrl(url: string | null = null) {
    if (!url) return `${this.baseApi}`;

    return `${this.baseApi}/${url}`;
  }
}
