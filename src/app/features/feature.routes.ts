import { Routes } from '@angular/router';
import { LayoutWrapperComponent } from '../shared/wrappers/layout-wrapper/layout-wrapper.component';
import type { SettingsComponent } from './settings/pages/settings/settings.component';

import { ExpenseFacade } from './expenses/services/expense-facade.service';
import { ExpensePaginatorService } from './expenses/services/expense-paginator.service';
import { ExpenseStore } from './expenses/services/expense-store';

const groupRoutes: Routes = [
  {
    path: ':id',
    loadComponent: () =>
      import('./groups/pages/group-item/group-item.component').then(
        (m) => m.GroupItemComponent,
      ),
  },
  {
    path: ':id/details',
    loadComponent: () =>
      import('./groups/pages/group-detail-wrapper/group-detail-wrapper.component').then(
        (m) => m.GroupDetailWrapperComponent,
      ),
  },
  {
    path: ':id/expenses/new',
    loadComponent: () =>
      import('./expenses/pages/expense-item/expense-item.component').then(
        (c) => c.ExpenseItemComponent,
      ),
  },
  {
    path: ':id/expenses/new/payers',
    data: { kind: 'payers' },
    loadComponent: () =>
      import('./expenses/pages/expense-allocation/expense-allocation.component').then(
        (c) => c.ExpenseAllocationComponent,
      ),
  },
  {
    path: ':id/expenses/new/split',
    data: { kind: 'splits' },
    loadComponent: () =>
      import('./expenses/pages/expense-allocation/expense-allocation.component').then(
        (c) => c.ExpenseAllocationComponent,
      ),
  },
  {
    path: ':id/expenses/pending/:pendingId',
    loadComponent: () =>
      import('./expenses/pages/expense-item/expense-item.component').then(
        (c) => c.ExpenseItemComponent,
      ),
  },
  {
    path: ':id/expenses/pending/:pendingId/payers',
    data: { kind: 'payers' },
    loadComponent: () =>
      import('./expenses/pages/expense-allocation/expense-allocation.component').then(
        (c) => c.ExpenseAllocationComponent,
      ),
  },
  {
    path: ':id/expenses/pending/:pendingId/split',
    data: { kind: 'splits' },
    loadComponent: () =>
      import('./expenses/pages/expense-allocation/expense-allocation.component').then(
        (c) => c.ExpenseAllocationComponent,
      ),
  },
  {
    path: ':id/expenses/:expenseId/payers',
    data: { kind: 'payers' },
    loadComponent: () =>
      import('./expenses/pages/expense-allocation/expense-allocation.component').then(
        (c) => c.ExpenseAllocationComponent,
      ),
  },
  {
    path: ':id/expenses/:expenseId/split',
    data: { kind: 'splits' },
    loadComponent: () =>
      import('./expenses/pages/expense-allocation/expense-allocation.component').then(
        (c) => c.ExpenseAllocationComponent,
      ),
  },
  {
    path: ':id/expenses/:expenseId',
    loadComponent: () =>
      import('./expenses/pages/expense-item/expense-item.component').then(
        (c) => c.ExpenseItemComponent,
      ),
  },
  {
    path: ':id/expenses/:expenseId/details',
    loadComponent: () =>
      import('./expenses/pages/expense-detail/expense-detail.component').then(
        (c) => c.ExpenseDetailComponent,
      ),
  },
];

export const routes: Routes = [
  {
    path: '',
    component: LayoutWrapperComponent,
    children: [
      {
        path: 'home',
        loadComponent: () =>
          import('./home/pages/home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'groups',
        loadComponent: () =>
          import('./groups/pages/group-list/group-list.component').then(
            (m) => m.GroupListComponent,
          ),
      },
      ...groupRoutes.map((route) => ({ ...route, path: 'groups/' + route.path })),
      {
        path: 'activities/groups',
        data: { groupTab: 'activities' },
        providers: [ExpenseFacade, ExpenseStore, ExpensePaginatorService],
        children: groupRoutes
          .filter((route) => route.path?.startsWith(':id/expenses/:expenseId'))
          .map((route) => ({ ...route })),
      },
      {
        path: 'activities',
        loadComponent: () =>
          import('./activities/pages/activity-list/activity-list.component').then(
            (m) => m.ActivityListComponent,
          ),
      },
      {
        path: 'connections',
        loadComponent: () =>
          import('./connections/pages/connection-list/connection-list.component').then(
            (m) => m.ConnectionListComponent,
          ),
      },
      {
        path: 'settings/about',
        loadComponent: () =>
          import('./settings/pages/about/about.component').then((m) => m.AboutComponent),
      },
      {
        path: 'settings',
        canDeactivate: [(page: SettingsComponent) => page.canLeave()],
        loadComponent: () =>
          import('./settings/pages/settings/settings.component').then(
            (m) => m.SettingsComponent,
          ),
      },
    ],
  },
];
