import { groupPath } from 'src/app/features/groups/models/group-route';
import { OrbLoaderComponent } from 'src/app/shared/components/orb-loader/orb-loader.component';
import { CurrencyPickerComponent } from 'src/app/shared/components/currency-picker/currency-picker.component';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonIcon,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { peopleOutline, informationCircleOutline, gitNetworkOutline } from 'ionicons/icons';
import { ToastService } from 'src/app/shared/components/stacked-toast/toast.service';
import { UiService } from 'src/app/core/services/ui.service';
import { apiErrorMessage } from 'src/app/core/services/api-error';
import { EmptyStateComponent } from 'src/app/shared/components/empty-state/empty-state.component';
import { GroupCoverPickerComponent } from '../../components/group-cover-picker/group-cover-picker.component';
import { GroupTypePickerComponent } from '../../components/group-type-picker/group-type-picker.component';
import { isGroupCoverKey, resolveGroupCover } from '../../models/group-cover-catalog';
import { GroupType } from '../../models/group-type.model';
import { CreateGroup } from '../../models/create-group.model';
import { UpdateGroup } from '../../models/update-group.model';
import { GroupFacade } from '../../services/group-facade.service';
import { GroupService } from '../../services/group.service';

@Component({
  selector: 'app-group-item',
  templateUrl: './group-item.component.html',
  styleUrls: ['./group-item.component.scss'],
  imports: [
    OrbLoaderComponent,
    CurrencyPickerComponent,
    GroupTypePickerComponent,
    GroupCoverPickerComponent,
    IonButton,
    IonIcon,
    IonToggle,
    IonInput,
    EmptyStateComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonFooter,
    ReactiveFormsModule,
  ],
})
export class GroupItemComponent implements OnInit {
  route = inject(ActivatedRoute);
  service = inject(GroupService);
  facade = inject(GroupFacade);
  uiService = inject(UiService);
  toastService = inject(ToastService);
  router = inject(Router);

  itemId = 'new';
  currencyLocked = false;
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  form = new FormGroup(
    {
      type: new FormControl(GroupType.Trip, { nonNullable: true }),
      coverImageKey: new FormControl(resolveGroupCover(GroupType.Trip).key, {
        nonNullable: true,
      }),
      id: new FormControl(),
      currency: new FormControl('EUR', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      name: new FormControl<string>('', [Validators.required]),
      simplifyDebts: new FormControl<boolean>(true),
    },
    {
      validators: (form) => {
        const { type, coverImageKey } = form.value;
        return isGroupCoverKey(type, coverImageKey) ? null : { invalidGroupCover: true };
      },
    },
  );

  item$ = this.service.getOne(this.route);

  constructor() {
    addIcons({ peopleOutline, informationCircleOutline, gitNetworkOutline });
  }

  ionViewWillEnter(): void {
    this.uiService.tabBarVisible.set(false);
  }

  ionViewWillLeave(): void {
    this.uiService.tabBarVisible.set(true);
  }

  ngOnInit() {
    if (this.route.snapshot.params['id'] === 'new') {
      this.loading.set(false);
      return;
    }
    this.loadGroup();
  }

  loadGroup(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.item$.subscribe({
      next: (data) => {
        this.loading.set(false);
        console.log(data);
        this.itemId = data.id;
        const type = data.type ?? GroupType.Other;
        this.form.patchValue({
          ...data,
          type,
          coverImageKey: resolveGroupCover(type, data.coverImageKey).key,
        });
        this.currencyLocked = !!data.currencyLocked;
        if (data.id !== 'new' && !data.canChangeCurrency) this.form.controls.currency.disable();
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(apiErrorMessage(err, 'Could not load this group.'));
      },
    });
  }

  changeGroupType(type: GroupType): void {
    this.form.patchValue({ type, coverImageKey: resolveGroupCover(type).key });
    this.form.controls.type.markAsDirty();
    this.form.controls.coverImageKey.markAsDirty();
  }

  selectCover(key: string): void {
    if (!isGroupCoverKey(this.form.controls.type.value, key)) return;
    this.form.controls.coverImageKey.setValue(key);
    this.form.controls.coverImageKey.markAsDirty();
  }

  submit() {
    if (this.form.invalid) return;

    if (this.itemId === 'new') {
      this.create();
    } else {
      this.update();
    }
  }

  protected create() {
    this.facade.createGroup(this.form.value as CreateGroup).subscribe({
      next: (res) => {
        this.toastService.show('success', 'Group created successfully!');
        // replaceUrl drops the form from the navigation stack , otherwise back
        // returns to the still-filled form and save creates a duplicate group.
        this.router.navigate(groupPath('groups', res.id, 'details'), {
          replaceUrl: true,
        });
      },
      error: (err) => {
        console.error('ERROR: ', err);
        this.toastService.show('error', apiErrorMessage(err, 'Could not create group.'));
      },
    });
  }

  protected update() {
    this.facade.updateGroup(this.form.value as UpdateGroup).subscribe({
      next: (res) => {
        this.toastService.show('success', 'Group updated successfully!');
        this.router.navigate(groupPath('groups', res.id, 'details'), {
          replaceUrl: true,
        });
      },
      error: (err) => {
        console.error('ERROR: ', err);
        this.toastService.show('error', apiErrorMessage(err, 'Could not update group.'));
      },
    });
  }
}
