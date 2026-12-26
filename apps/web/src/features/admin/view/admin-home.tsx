'use client';

import { NotFoundContent } from '@/features/shell/view/not-found-content';

import { useAdminAccess } from '../viewmodel/use-admin-access';

import { CoursesPage } from './courses/courses-page';
import { PeoplePage } from './people-page';

/** `/admin`: People for an owner, Courses for an editor. */
export function AdminHome() {
  const { can } = useAdminAccess('openAdmin');
  if (can?.managePeople === true) return <PeoplePage section="/admin/people" />;
  if (can?.manageCourses === true) return <CoursesPage section="/admin/courses" />;
  return <NotFoundContent />;
}
