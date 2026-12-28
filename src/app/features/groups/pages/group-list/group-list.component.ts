import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { CreateFirstGroupCardComponent } from '../../components/create-first-group-card/create-first-group-card.component';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import {
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonList,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
  ViewWillEnter,
} from '@ionic/angular/standalone';
import { Observable } from 'rxjs';
import { NetworkService } from 'src/app/core/services/network.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { LoadStatus } from 'src/app/core/store/models/list-state.model';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { ListItemComponent } from 'src/app/shared/components/list-item/list-item.component';
import { OfflineWarningComponent } from 'src/app/shared/components/offline-warning/offline-warning.component';
import { PaginateDirective } from 'src/app/shared/directives/paginate.directive';
import { RefreshDirective } from 'src/app/shared/directives/refresher.directive';
import { GroupFacade } from '../../services/group-facade.service';
import { GroupPaginatorService } from '../../services/group-paginator.service';

@Component({
  selector: 'app-group-list',
  templateUrl: './group-list.component.html',
  styleUrls: ['./group-list.component.scss'],
  imports: [
    OrbLoaderComponent,
    CreateFirstGroupCardComponent,
    IonList,
    IonIcon,
    IonFabButton,
    IonFab,
    IonHeader,
    RouterModule,
    IonToolbar,
    IonTitle,
    IonContent,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonRefresher,
    IonRefresherContent,
    ListItemComponent,
    EmptyStateComponent,
    PaginateDirective,
    RefreshDirective,
    OfflineWarningComponent,
  ],
})
export class GroupListComponent implements ViewWillEnter {
  router = inject(Router);
  facade = inject(GroupFacade);
  paginator = inject(GroupPaginatorService);
  toastService = inject(ToastService);
  network = inject(NetworkService);

  /**
   * Read off the store rather than the global UiService.listLoading: that signal
   * is shared with the activity and expense lists, so a group fetch settling
   * would flip their loading state too.
   */
  readonly loading = computed(() => this.facade.store.status() === LoadStatus.Loading);

  /** Offline with nothing cached: offering "create a group" would only be rejected. */
  readonly offlineAndEmpty = computed(
    () => !this.network.isOnline() && this.facade.store.items().length === 0,
  );

  /**
   * Ionic keeps this tab page alive, so ngOnInit does not run again on re-entry.
   * The list has no freshness state, so every entry reloads from here.
   */
  ionViewWillEnter(): void {
    if (!this.facade.store.items().length) this.facade.loadGroups();
  }

  /**
   * Reloads page one from the API without painting the cache first. The gesture
   * is only reachable at the top of the list, so dropping back to one page
   * cannot strand the user mid-scroll.
   */
  readonly onRefresh = (): Observable<void> => this.facade.refreshGroups();

  onDelete(id: string) {
    this.facade.deleteGroup(id).subscribe({
      next: () => this.toastService.show('success', 'Group deleted successfully!'),
      error: (err) =>
        this.toastService.show('error', apiErrorMessage(err, 'Could not delete group.')),
    });
  }
}
