import type { Metadata } from 'next';

import { catalogueParams } from '@/features/catalogue/view/catalogue-params';
import { SyllabusPage } from '@/features/catalogue/view/syllabus-page';
import { publicPageMetadata } from '@/features/seo/view/page-metadata';

// eslint-disable-next-line unicorn/consistent-boolean-name -- Next.js reads this name.
export const dynamicParams = false;

export function generateStaticParams() {
  return catalogueParams.syllabi();
}

interface Props {
  readonly params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return publicPageMetadata(`/syllabus/${id}`);
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <SyllabusPage id={id} />;
}
