import { groupPath } from '../../models/group-route';
import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { CreateFirstGroupCardComponent } from '../create-first-group-card/create-first-group-card.component';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonList, NavController } from '@ionic/angular/standalone';
import { NetworkService } from 'src/app/core/services/network.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { LoadStatus } from 'src/app/core/store/models/list-state.model';
import { ListItemComponent } from 'src/app/shared/components/list-item/list-item.component';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { GroupFacade } from '../../services/group-facade.service';

@Component({
  selector: 'app-recent-groups',
  templateUrl: './recent-groups.component.html',
  styleUrls: ['./recent-groups.component.scss'],
  imports: [
    OrbLoaderComponent,
    CreateFirstGroupCardComponent,
    IonList,
    IonButton,
    ListItemComponent,
    EmptyStateComponent,
  ],
})
export class RecentGroupsComponent {
  router = inject(Router);
  private readonly navController = inject(NavController);
  facade = inject(GroupFacade);
  network = inject(NetworkService);
  toastService = inject(ToastService);

  readonly loading = computed(() => this.facade.recentStore.status() === LoadStatus.Loading);

  navigateToGroups() {
    this.router.navigate(['groups']);
  }

  navigateToGroupDetails(groupId: string) {
    void this.navController.navigateRoot(groupPath('groups', groupId, 'details'), {
      queryParams: { fromHome: '1' },
    });
  }

  navigateToEditGroup(groupId: string) {
    this.router.navigate(groupPath('groups', groupId));
  }

  onDelete(groupId: string) {
    this.facade.deleteGroup(groupId).subscribe({
      next: () => this.toastService.show('success', 'Group deleted successfully!'),
      error: (err) =>
        this.toastService.show('error', apiErrorMessage(err, 'Could not delete group.')),
    });
  }
}
