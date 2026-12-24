'use client';

import { usePathname } from 'next/navigation';

import { Navigation, type Section, type Tab } from '../model/navigation';

export type { Section, SectionId, Tab } from '../model/navigation';

const navigation = new Navigation();

/** Where the links of the shell itself lead. */
export const addresses = {
  home: { pathname: '/dashboard' },
  account: { pathname: '/settings', hash: 'account' },
  admin: { pathname: '/admin' },
} as const;

/** The sections and phone tabs, and which of them this page is in. */
export function useNavigation() {
  const path = usePathname();
  return {
    path,
    sections: navigation.sections,
    tabs: navigation.tabs,
    isOn: (section: Section) => navigation.isOn(section, path),
    isTabOn: (tab: Tab) => navigation.isTabOn(tab, path),
  };
}
