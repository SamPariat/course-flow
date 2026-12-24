import type { Metadata } from 'next';

import { catalogueParams } from '@/features/catalogue/view/catalogue-params';
import { CoursePage } from '@/features/catalogue/view/course-page';
import { publicPageMetadata } from '@/features/seo/view/page-metadata';

// eslint-disable-next-line unicorn/consistent-boolean-name -- Next.js reads this name.
export const dynamicParams = false;

export function generateStaticParams() {
  return catalogueParams.courses();
}

interface Props {
  readonly params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return publicPageMetadata(`/courses/${id}`);
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <CoursePage id={id} />;
}
