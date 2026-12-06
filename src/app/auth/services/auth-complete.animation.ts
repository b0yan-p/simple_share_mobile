import { AnimationBuilder, createAnimation } from '@ionic/angular/standalone';

export const authCompleteAnimation: AnimationBuilder = (_baseEl, options) => {
  const enteringEl = options.enteringEl as HTMLElement;
  const leavingEl = options.leavingEl as HTMLElement | undefined;
  const transition = createAnimation()
    .duration(320)
    .easing('ease-in-out')
    .fill('both');

  const entering = createAnimation()
    .addElement(enteringEl)
    .beforeRemoveClass('ion-page-invisible')
    .afterClearStyles(['opacity'])
    .keyframes([
      { offset: 0, opacity: 0 },
      { offset: 0.5, opacity: 0 },
      { offset: 1, opacity: 1 },
    ]);
  transition.addAnimation(entering);

  if (leavingEl) {
    const leaving = createAnimation()
      .addElement(leavingEl)
      .afterClearStyles(['opacity'])
      .keyframes([
        { offset: 0, opacity: 1 },
        { offset: 0.5, opacity: 0 },
        { offset: 1, opacity: 0 },
      ]);
    transition.addAnimation(leaving);
  }

  return transition;
};
