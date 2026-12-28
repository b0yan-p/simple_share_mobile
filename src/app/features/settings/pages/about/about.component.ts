import { Component, inject, signal } from '@angular/core';
import { AppLauncher } from '@capacitor/app-launcher';
import { Share } from '@capacitor/share';
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonTitle,
  IonToolbar,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  arrowUpOutline,
  chatbubbleOutline,
  chevronForwardOutline,
  globeOutline,
  heartOutline,
  shareSocialOutline,
} from 'ionicons/icons';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { UiService } from 'src/app/core/services/ui.service';
import { environment } from 'src/environments/environment';
import { HelpFeedbackSheetComponent } from '../../components/help-feedback-sheet/help-feedback-sheet.component';

@Component({
  selector: 'app-about',
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
  imports: [
    IonBackButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonTitle,
    IonToolbar,
    HelpFeedbackSheetComponent,
  ],
})
export class AboutComponent {
  protected readonly appVersion = environment.appVersion;
  protected readonly year = new Date().getFullYear();
  protected readonly sharing = signal(false);
  private readonly websiteUrl = 'https://shareorb.app/';
  private readonly toast = inject(ToastService);
  private readonly ui = inject(UiService);

  constructor() {
    addIcons({
      arrowUpOutline,
      chatbubbleOutline,
      chevronForwardOutline,
      globeOutline,
      heartOutline,
      shareSocialOutline,
    });
  }

  ionViewWillEnter(): void {
    this.ui.tabBarVisible.set(false);
  }

  ionViewWillLeave(): void {
    this.ui.tabBarVisible.set(true);
  }

  protected async openWebsite(): Promise<void> {
    try {
      const result = await AppLauncher.openUrl({ url: this.websiteUrl });
      if (!result.completed) throw new Error('Could not open URL');
    } catch {
      window.open(this.websiteUrl, '_blank', 'noopener,noreferrer');
    }
  }

  protected async shareApp(): Promise<void> {
    if (this.sharing()) return;
    this.sharing.set(true);
    try {
      const available = await Share.canShare()
        .then(({ value }) => value)
        .catch(() => false);
      if (!available) {
        try {
          await navigator.clipboard.writeText(this.websiteUrl);
          this.toast.show('success', 'ShareOrb link copied.');
        } catch {
          this.toast.show('error', 'Could not copy the link. Please try again.');
        }
        return;
      }
      await Share.share({
        title: 'ShareOrb',
        text: 'Split expenses. Not friendships.',
        url: this.websiteUrl,
        dialogTitle: 'Share with friends',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/cancel|abort/i.test(message)) {
        this.toast.show('error', 'Could not open sharing. Please try again.');
      }
    } finally {
      this.sharing.set(false);
    }
  }
}
