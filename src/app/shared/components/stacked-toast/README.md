# ShareOrb Stacked Cards • Angular 21 + Ionic

Kopiraj folder stacked-toast u src/app/shared/components/. Nema dodatnih paketa.

U app.component.ts dodaj import i uključi ToastHostComponent u postojeći imports niz standalone komponente.

```ts
import { ToastHostComponent } from './shared/components/stacked-toast/stacked-toast.component';
```

Unutar ion-app, odmah iza postojećeg ion-router-outlet, dodaj jednom
```html
<app-toast-host />
```

U komponenti ili servisu koji prikazuje poruke prilagodi relativnu putanju.

```ts
import { inject } from '@angular/core';
import { ToastService } from './shared/components/stacked-toast/toast.service';

// Polje klase
private readonly toast = inject(ToastService);

// Primjeri poziva unutar metoda
// this.toast.show('success', 'Expense added');
// this.toast.show('error', 'Couldn’t save expense');
// this.toast.show('success', 'Invitation copied', 1500);
```

U stacked-toast.component.ts promijeni durationByStatus za cijelu aplikaciju. Vrijednosti su milisekunde mirovanja. Ulaz traje 370 ms, izlaz 270 ms. Reduced motion preskače animacije. Nova poruka odmah zamjenjuje prethodnu, čak i ako je identična. Prazne poruke se ignorišu.

Host je na vrhu ekrana. Gornja sigurna zona se dodaje automatski.
```scss
app-toast-host {
  --toast-top: 16px;
  --toast-z: 100000;
}
```

U aplikaciji je host postavljen iznad Ionic modala. Provjeri položaj na uređajima sa i bez tab bara, tastaturom i modalom. Za greške koje zahtijevaju ispravku zadrži i opis uz odgovarajuće polje. Prilikom zamjene postojećih toastova ukloni stari poziv za isti događaj.
