import { ActivatedRoute } from '@angular/router';

export type GroupTab = 'groups' | 'activities';

export function groupTab(route: ActivatedRoute): GroupTab {
  return route.snapshot.data['groupTab'] ?? 'groups';
}

export function groupPath(tab: GroupTab, groupId: string, ...segments: string[]): string[] {
  const prefix = tab === 'groups' ? ['/groups'] : ['/activities', 'groups'];
  return [...prefix, groupId, ...segments];
}
