import { GestureController } from '@ionic/angular/standalone';

export function disableAddMemberSheetDrag(
  modal: HTMLIonModalElement,
  gestureController: GestureController,
): void {
  const wrapper = modal.shadowRoot?.querySelector<HTMLElement>('[part="content"]');
  if (!wrapper) return;

  // Ionic's sheet drag has priority 40. Capture vertical gestures above it
  // without blocking native scrolling inside ion-content.
  const gesture = gestureController.create({
    el: wrapper,
    gestureName: 'addMemberSheetScroll',
    gesturePriority: 41,
    direction: 'y',
    threshold: 10,
    passive: true,
  });

  gesture.enable();
  void modal.onDidDismiss().then(() => gesture.destroy());
}
