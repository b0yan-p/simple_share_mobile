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
    const tabs = this.tabs;
    if (!tabs) return;
    if (this.switchingTab) {
      event.stopPropagation();
      return;
    }

    const activeTab = tabs.getSelected();
    const [pathname] = this.router.url.split(/[?#]/, 1);
    if (tab === 'home' || tab === 'activities') {
      event.stopPropagation();
      if (pathname !== '/' + tab) {
        void this.withTabFade(tabs, () =>
          this.navController.navigateRoot('/' + tab, { animated: false }),
        );
      }
      return;
    }

    if (activeTab !== tab) {
      event.stopPropagation();
      void this.withTabFade(tabs, () => tabs.select(event));
      return;
    }

    if (tab !== 'groups') return;
    const expenseDetail = /^\/groups\/([^/]+)\/expenses\/[^/]+\/details$/.exec(pathname);
    if (!expenseDetail) return;

    // Ionic handles other reselections by returning to the tab root.
    event.stopPropagation();
    void this.withTabFade(tabs, () =>
      this.navController.navigateBack(['/groups', expenseDetail[1], 'details'], {
        animated: false,
      }),
    );
  }

  onTabChanged(tab: string): void {
    this.poppingTab.set(tab);
  }

  private async withTabFade(
    tabs: IonTabs,
    navigate: () => Promise<boolean> | undefined,
  ): Promise<void> {
    this.switchingTab = true;
    const content = tabs.tabsInner.nativeElement;
    const fadeOut = content.animate?.([{ opacity: 1 }, { opacity: 0 }], {
      duration: 60,
      easing: 'ease-in',
      fill: 'forwards',
    });

    try {
      await fadeOut?.finished;
      await navigate();
      const fadeIn = content.animate?.([{ opacity: 0 }, { opacity: 1 }], {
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
      this.switchingTab = false;
    }
  }

  onTabPopEnd(tab: string): void {
    if (this.poppingTab() === tab) this.poppingTab.set(null);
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
