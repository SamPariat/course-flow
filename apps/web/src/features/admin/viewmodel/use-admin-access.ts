'use client';

import { usePathname } from 'next/navigation';

import { useSession } from '@/features/session/viewmodel/use-session';

/** What an admin page needs the person to be allowed. */
export type AdminNeed = 'manageCourses' | 'manageFlags' | 'managePeople' | 'openAdmin';

/** The pages of Admin, and what each needs. */
export const adminPages = [
  { id: 'people', href: '/admin/people', need: 'managePeople' },
  { id: 'courses', href: '/admin/courses', need: 'manageCourses' },
  { id: 'flags', href: '/admin/flags', need: 'manageFlags' },
] as const;

/** What this person may open in Admin, to draw it. The API checks everything again. */
export function useAdminAccess(need: AdminNeed) {
  const { viewer } = useSession();
  return {
    path: usePathname(),
    isAllowed: viewer?.can[need] === true,
    can: viewer?.can,
    viewerId: viewer?.id,
  };
}
