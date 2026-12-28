import { PushService } from 'src/app/core/services/push.service';
import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  IonIcon,
  IonContent,
  IonHeader,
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
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';
import { NetworkService } from 'src/app/core/services/network.service';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { ListItemComponent } from 'src/app/shared/components/list-item/list-item.component';
import { OfflineEmptyStateComponent } from 'src/app/shared/components/offline-empty-state/offline-empty-state.component';
import { PaginateDirective } from 'src/app/shared/directives/paginate.directive';
import { RefreshDirective } from 'src/app/shared/directives/refresher.directive';
import { ActivityListItem } from '../../models/activity.model';
import { ActivityService } from '../../services/activity.service';

@Component({
  selector: 'app-activity-list',
  templateUrl: './activity-list.component.html',
  styleUrls: ['./activity-list.component.scss'],
  imports: [
    IonIcon,
    OrbLoaderComponent,
    IonList,
    IonTitle,
    IonToolbar,
    IonHeader,
    IonContent,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonRefresher,
    IonRefresherContent,
    ListItemComponent,
    EmptyStateComponent,
    PaginateDirective,
    RefreshDirective,
    OfflineEmptyStateComponent,
  ],
})
export class ActivityListComponent implements ViewWillEnter {
  readonly push = inject(PushService);
  service = inject(ActivityService);
  protected readonly network = inject(NetworkService);
  private router = inject(Router);

  constructor() {
    addIcons({ chevronForwardOutline });
  }

  /**
   * Ionic keeps this tab page alive, so the constructor does not run again on re-entry.
   * Keep loaded pages when Ionic restores this view. Pull to refresh reloads page one.
   * Offline we skip the request entirely — the template shows the offline state.
   */
  ionViewWillEnter(): void {
    if (!this.network.isOnline() || this.service.items().length) return;

    this.service.getAll();
  }

  /** getAll() resets pagination and replaces the items at skip 0 — no duplicates. */
  readonly onRefresh = (): Observable<void> => this.service.refreshList();

  openDetails(item: ActivityListItem) {
    const path = this.service.resolveNavigation(item.details);
    this.router.navigate(path, path[0] === '/groups' ? { queryParams: { fromHome: '0' } } : {});
  }
}
