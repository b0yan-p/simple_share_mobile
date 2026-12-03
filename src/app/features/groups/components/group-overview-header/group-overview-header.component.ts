import { NgClass } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { IonIcon, IonRippleEffect } from '@ionic/angular/standalone';
import { AvatarComponent } from 'src/app/shared/components/avatar/avatar.component';
import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { GroupMember } from '../../models/group-member.model';
import { GroupOverview } from '../../models/group-overview.model';
import { GROUP_TYPE_TITLES, GroupType } from '../../models/group-type.model';

@Component({
  selector: 'app-group-overview-header',
  templateUrl: './group-overview-header.component.html',
  styleUrls: ['./group-overview-header.component.scss'],
  imports: [IonRippleEffect, IonIcon, AvatarComponent, OrbLoaderComponent, NgClass],
})
export class GroupOverviewHeaderComponent {
  readonly REDUCED_NUMBER_OF_MEMBERS: number = 3;

  group = input.required<GroupOverview>();
  coverImageUrl = input.required<string>();
  active = input(true);
  members = input<GroupMember[]>();

  private readonly coverImage = viewChild<ElementRef<HTMLImageElement>>('coverImage');
  private readonly coverResult = signal<{
    url: string;
    status: 'loaded' | 'failed';
    cached: boolean;
  } | null>(null);
  readonly coverStatus = computed(() =>
    this.coverResult()?.url === this.coverImageUrl() ? this.coverResult()!.status : 'loading',
  );
  readonly coverIsCached = computed(
    () =>
      this.coverResult()?.url === this.coverImageUrl() && this.coverResult()?.cached === true,
  );

  readonly groupTypeTitle = computed(
    () =>
      GROUP_TYPE_TITLES[this.group().type ?? GroupType.Other] ??
      GROUP_TYPE_TITLES[GroupType.Other],
  );

  reducedMembers = computed(
    () => this.members()?.slice(0, this.REDUCED_NUMBER_OF_MEMBERS) ?? [],
  );
  /** How many members the capped stack leaves out, rendered as a "+N" bubble. */
  hiddenCount = computed(() =>
    Math.max(0, (this.members()?.length ?? 0) - this.REDUCED_NUMBER_OF_MEMBERS),
  );

  viewMembers = output<void>();
  coverImageError = output<string>();

  constructor() {
    afterRenderEffect(() => {
      const image = this.coverImage()?.nativeElement;
      const url = this.coverImageUrl();
      if (!image || image.getAttribute('src') !== url || !image.complete) return;

      if (image.naturalWidth > 0) {
        this.coverResult.set({ url, status: 'loaded', cached: true });
      } else {
        this.markCoverFailed(url);
      }
    });
  }

  onCoverLoad(event: Event): void {
    const image = event.target as HTMLImageElement;
    const url = this.coverImageUrl();
    if (image.getAttribute('src') !== url || image.naturalWidth === 0) return;
    if (this.coverResult()?.url === url && this.coverResult()?.status === 'loaded') return;
    this.coverResult.set({ url, status: 'loaded', cached: false });
  }

  onCoverError(event: Event): void {
    const image = event.target as HTMLImageElement;
    const url = this.coverImageUrl();
    if (image.getAttribute('src') === url) this.markCoverFailed(url);
  }

  private markCoverFailed(url: string): void {
    if (this.coverResult()?.url === url && this.coverResult()?.status === 'failed') return;
    this.coverResult.set({ url, status: 'failed', cached: false });
    this.coverImageError.emit(url);
  }
}
