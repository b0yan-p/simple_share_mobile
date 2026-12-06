export interface TabItem {
  name: string;
  label: string;
  icon: string;
  activeIcon: string;
}

export const TabItems: TabItem[] = [
  {
    name: 'home',
    label: 'Home',
    icon: 'assets/icons/svg/home.svg',
    activeIcon: 'assets/icons/svg/home.svg',
  },
  {
    name: 'groups',
    label: 'Groups',
    icon: 'assets/icons/svg/group.svg',
    activeIcon: 'assets/icons/svg/group.svg',
  },
  {
    name: 'activities',
    label: 'Activity',
    icon: 'assets/icons/svg/activity.svg',
    activeIcon: 'assets/icons/svg/activity.svg',
  },
  {
    name: 'connections',
    label: 'Friends',
    icon: 'assets/icons/svg/friends.svg',
    activeIcon: 'assets/icons/svg/friends.svg',
  },
  {
    name: 'settings',
    label: 'Settings',
    icon: 'assets/icons/svg/settings.svg',
    activeIcon: 'assets/icons/svg/settings.svg',
  },
];
