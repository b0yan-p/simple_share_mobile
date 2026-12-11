import { Component, inject, signal, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import {
  IonIcon,
  IonTabBar,
  IonTabButton,
  IonTabs,
  NavController,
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
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon],
})
export class LayoutWrapperComponent {
  @ViewChild(IonTabs) private tabs?: IonTabs;
  readonly uiService = inject(UiService);
  readonly poppingTab = signal<string | null>(null);
  private readonly router = inject(Router);
  private readonly navController = inject(NavController);
  private switchingTab = false;
  tabItems: TabItem[] = TabItems;

  onTabButtonClick(event: CustomEvent, tab: string): void {
    event.stopPropagation();
    if (this.switchingTab) return;

    const path = this.router.url.split(/[?#]/, 1)[0].split('/');
    const activeTab = this.tabs?.outlet.getActiveStackId();
    const url =
      tab === 'groups' && path[1] === 'groups' && path[2] && path[3] === 'expenses'
        ? `/groups/${path[2]}/details`
        : activeTab === tab
          ? `/${tab}`
          : (this.tabs?.outlet.getLastUrl(tab) ?? `/${tab}`);

    if (this.router.url === url) return;
    const previousTab = this.tabs?.tabBar?.selectedTab;
    if (previousTab && previousTab !== tab) this.poppingTab.set(tab);
    if (this.tabs?.tabBar) this.tabs.tabBar.selectedTab = tab;
    void this.switchTab(url, previousTab);
  }

  onTabPopEnd(tab: string): void {
    if (this.poppingTab() === tab) this.poppingTab.set(null);
  }

  private async switchTab(url: string, previousTab?: string): Promise<void> {
    this.switchingTab = true;
    let navigated = false;
    const content = this.tabs?.tabsInner.nativeElement;
    const fadeOut = content?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 60,
      easing: 'ease-in',
      fill: 'forwards',
    });

    try {
      await fadeOut?.finished;
      navigated = await this.navController.navigateRoot(url, { animated: false });

      const fadeIn = content?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 80,
        easing: 'ease-out',
        fill: 'both',
      });
      fadeOut?.cancel();
      await fadeIn?.finished;
      fadeIn?.cancel();
    } catch (error) {
      console.error('Could not switch tab', error);
    } finally {
      fadeOut?.cancel();
      if (!navigated && previousTab && this.tabs?.tabBar) {
        this.poppingTab.set(null);
        this.tabs.tabBar.selectedTab = previousTab;
      }
      this.switchingTab = false;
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
