import { Component, input, output } from '@angular/core';
import { IonSpinner } from '@ionic/angular/standalone';

export type AppleSignInButtonAppearance = 'white' | 'white-outline';

@Component({
  selector: 'app-apple-sign-in-button',
  templateUrl: './apple-sign-in-button.component.html',
  styleUrls: ['./apple-sign-in-button.component.scss'],
  imports: [IonSpinner],
})
export class AppleSignInButtonComponent {
  readonly appearance = input<AppleSignInButtonAppearance>('white');
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly signIn = output<void>();
}
