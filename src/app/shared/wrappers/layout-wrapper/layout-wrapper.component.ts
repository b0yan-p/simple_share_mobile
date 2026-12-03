import { Component, inject } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import {
  IonIcon,
  IonLabel,
  IonRippleEffect,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  home,
  homeOutline,
  people,
  peopleOutline,
  pulse,
  pulseOutline,
  settings,
  settingsOutline,
  wallet,
  walletOutline,
} from 'ionicons/icons';
import { UiService } from '../../../core/services/ui.service';
import { TabItem, TabItems } from '../tab-items.model';

@Component({
  selector: 'app-layout-wrapper',
  templateUrl: './layout-wrapper.component.html',
  styleUrls: ['./layout-wrapper.component.scss'],
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonRippleEffect, RouterModule],
})
export class LayoutWrapperComponent {
  readonly uiService = inject(UiService);
  private readonly router = inject(Router);
  tabItems: TabItem[] = TabItems;

  onTabButtonClick(event: CustomEvent, tab: string): void {
    if (tab !== 'groups') return;

    const path = this.router.url.split(/[?#]/, 1)[0].split('/');
    if (path[1] === 'groups' && path[2] && path[3] === 'expenses') {
      event.stopPropagation();
      void this.router.navigate(['groups', decodeURIComponent(path[2]), 'details']);
    }
  }

  constructor() {
    addIcons({
      home,
      homeOutline,
      wallet,
      walletOutline,
      pulse,
      pulseOutline,
      people,
      peopleOutline,
      settings,
      settingsOutline,
    });
  }
}
