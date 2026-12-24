import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { JsonLd } from '@/features/seo/view/json-ld';
import { publicSiteViewModel } from '@/features/seo/viewmodel/public-site-view-model';
import { buttonClass } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { PageHeader } from '@/shared/ui/page-header';

import { type CourseDetail, catalogueViewModel } from '../viewmodel/catalogue-view-model';

import { CatalogueShell } from './catalogue-shell';

export function CoursePage({ id }: { readonly id: string }) {
  const t = useTranslations('catalogue');
  const course = catalogueViewModel.course(id);
  if (course === undefined) notFound();
  const { href, hours } = course;
  return (
    <CatalogueShell
      trail={[
        { name: t('home'), path: '/' },
        { name: t('coursesTitle'), path: catalogueViewModel.address.courses },
        { name: course.name, path: href, isContent: true },
      ]}
    >
      <PageHeader
        title={<span translate="no">{course.name}</span>}
        description={<span translate="no">{course.source}</span>}
        actions={
          <>
            {course.syllabusHref !== undefined && (
              <Link href={course.syllabusHref} prefetch={false} className={buttonClass('primary')}>
                {t('readSyllabus')}
              </Link>
            )}
            {course.url !== undefined && (
              <a
                href={course.url}
                rel="noreferrer"
                // The longest label on a button: it wraps where the words are spaced wider than the screen allows.
                className={buttonClass('secondary', 'md', 'h-auto! py-1.5 text-center whitespace-normal! md:min-h-9')}
              >
                {t('openCourse')}
              </a>
            )}
          </>
        }
      />
      <ul aria-label={t('facts')} className="mb-6 flex flex-col gap-1 text-[14px] text-zinc-400">
        <li translate="no">{course.subjectName}</li>
        <li>{t('lectureCount', { count: course.lectureCount })}</li>
        <li>{t('videoHours', { hours })}</li>
        {course.books !== undefined && (
          <li>{t.rich('homework', { books: () => <span translate="no">{course.books}</span> })}</li>
        )}
      </ul>
      {}
      <h2 className="section-title mb-3">{t('lecturesHeading')}</h2>
      {course.lectures.length === 0 ? (
        <EmptyState title={t('noLecturesTitle')} level={3}>
          {t('noLecturesBody')}
        </EmptyState>
      ) : (
        <Lectures lectures={course.lectures} />
      )}
      <JsonLd
        text={publicSiteViewModel.courseData({
          name: course.name,
          description: t('courseDescription', {
            name: course.name,
            count: course.lectureCount,
            hours,
            source: course.source,
          }),
          path: href,
          basedOn: course.url,
        })}
      />
    </CatalogueShell>
  );
}

function Lectures({ lectures }: Pick<CourseDetail, 'lectures'>) {
  const t = useTranslations('catalogue');
  return (
    <div className="card overflow-hidden">
      {}
      <table className="table-compact table-stack w-full">
        <thead>
          <tr>
            <th scope="col">{t('number')}</th>
            <th scope="col">{t('lecture')}</th>
            <th scope="col">{t('section')}</th>
            <th scope="col">{t('length')}</th>
          </tr>
        </thead>
        <tbody>
          {lectures.map((lecture) => (
            <tr key={lecture.id}>
              {}
              <td className="num text-zinc-500">{lecture.number}</td>
              <td data-main translate="no">
                {lecture.youtubeUrl === undefined ? (
                  lecture.title
                ) : (
                  <a href={lecture.youtubeUrl} rel="noreferrer" className="text-accent-400 hover:underline">
                    {lecture.title}
                  </a>
                )}
              </td>
              <td translate="no" className="text-zinc-400">
                {lecture.section}
              </td>
              {}
              <td className="num text-zinc-400">{lecture.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
