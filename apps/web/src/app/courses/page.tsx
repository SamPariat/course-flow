import type { Metadata } from 'next';

import { CourseListPage } from '@/features/catalogue/view/course-list-page';
import { publicPageMetadata } from '@/features/seo/view/page-metadata';

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata('/courses');
}

export default function Page() {
  return <CourseListPage />;
}
