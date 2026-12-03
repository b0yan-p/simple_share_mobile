import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/standalone';

@Component({
  selector: 'app-create-first-group-card',
  templateUrl: './create-first-group-card.component.html',
  styleUrl: './create-first-group-card.component.scss',
  imports: [IonButton, RouterLink],
})
export class CreateFirstGroupCardComponent {}
