import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { JsonLd } from '@/features/seo/view/json-ld';
import { publicSiteViewModel } from '@/features/seo/viewmodel/public-site-view-model';
import { PageHeader } from '@/shared/ui/page-header';

import { catalogueViewModel } from '../viewmodel/catalogue-view-model';

import { CatalogueShell } from './catalogue-shell';

export function CourseListPage() {
  const t = useTranslations('catalogue');
  const courses = catalogueViewModel.courses();
  const syllabi = catalogueViewModel.syllabi();
  return (
    <CatalogueShell
      trail={[
        { name: t('home'), path: '/' },
        { name: t('coursesTitle'), path: catalogueViewModel.address.courses },
      ]}
    >
      <PageHeader title={t('coursesTitle')} description={t('coursesDescription', { count: courses.length })} />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {courses.map((course) => (
          <li key={course.id} className="card card-pad">
            {}
            <h2 translate="no" className="section-title">
              <Link href={course.href} prefetch={false} className="hover:underline">
                {course.name}
              </Link>
            </h2>
            {}
            <p translate="no" className="hint mt-1">
              {course.source}
            </p>
            {}
            <p className="num mt-3 text-[13px] text-zinc-400">{t('lectureCount', { count: course.lectureCount })}</p>
            {}
            <p className="num text-[13px] text-zinc-400">{t('videoHours', { hours: course.hours })}</p>
          </li>
        ))}
      </ul>
      <section aria-labelledby="syllabi-h" className="mt-10">
        {}
        <h2 id="syllabi-h" className="section-title">
          {t('syllabusesHeading')}
        </h2>
        <ul className="mt-3 flex flex-col">
          {syllabi.map((syllabus) => (
            <li key={syllabus.id}>
              <Link
                href={syllabus.href}
                prefetch={false}
                className="inline-flex min-h-9 items-center text-[14px] text-accent-400 hover:underline max-md:min-h-11"
              >
                {t('syllabusName', { subject: syllabus.subjectName })}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <JsonLd
        text={publicSiteViewModel.listData(courses.map((course) => ({ name: course.name, path: course.href })))}
      />
    </CatalogueShell>
  );
}
