import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { JsonLd } from '@/features/seo/view/json-ld';
import { publicSiteViewModel } from '@/features/seo/viewmodel/public-site-view-model';
import { PageHeader } from '@/shared/ui/page-header';

import { catalogueViewModel } from '../viewmodel/catalogue-view-model';

import { CatalogueShell } from './catalogue-shell';

export function SyllabusPage({ id }: { readonly id: string }) {
  const t = useTranslations('catalogue');
  const syllabus = catalogueViewModel.syllabus(id);
  if (syllabus === undefined) notFound();
  const { href, courses } = syllabus;
  const name = t('syllabusName', { subject: syllabus.subjectName });
  return (
    <CatalogueShell
      trail={[
        { name: t('home'), path: '/' },
        { name: t('coursesTitle'), path: catalogueViewModel.address.courses },
        { name, path: href, isContent: true },
      ]}
    >
      <PageHeader
        title={name}
        description={t('syllabusDescription', {
          units: syllabus.unitCount,
          topics: syllabus.topicCount,
          subject: syllabus.subjectName,
        })}
      />
      <div className="flex flex-col gap-4">
        {syllabus.units.map((unit) => (
          <section key={unit.id} id={unit.id} className="card card-pad">
            {unit.label !== undefined && (
              <p translate="no" className="hint">
                {unit.label}
              </p>
            )}
            {}
            <h2 translate="no" className="section-title">
              {unit.heading}
            </h2>
            <ol translate="no" className="mt-3 flex flex-col gap-3">
              {unit.topics.map((topic) => (
                <li key={topic.id}>
                  {topic.group !== undefined && <p className="mb-2 text-[12.5px] text-zinc-500">{topic.group}</p>}
                  <h3 className="flex gap-2 text-[14px] font-medium text-zinc-100">
                    {}
                    {topic.number !== undefined && <span className="num text-zinc-500">{topic.number}</span>}
                    <span>{topic.title}</span>
                  </h3>
                  <ul className="mt-1 list-disc pl-5 text-[13px] text-zinc-400">
                    {topic.subtopics.map((subtopic) => (
                      <li key={subtopic.id}>{subtopic.title}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      {syllabus.readings.length > 0 && (
        <section aria-labelledby="reading-h" className="mt-8">
          {}
          <h2 id="reading-h" className="section-title">
            {t('readingHeading')}
          </h2>
          <ul translate="no" className="mt-2 list-disc pl-5 text-[14px] text-zinc-400">
            {syllabus.readings.map((reading) => (
              <li key={reading}>{reading}</li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="courses-h" className="mt-8">
        {}
        <h2 id="courses-h" className="section-title">
          {t('subjectCourses')}
        </h2>
        <ul className="mt-2 flex flex-col">
          {courses.map((course) => (
            <li key={course.id} translate="no">
              <Link
                href={course.href}
                prefetch={false}
                className="inline-flex min-h-9 items-center text-[14px] text-accent-400 hover:underline max-md:min-h-11"
              >
                {course.name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <JsonLd
        text={publicSiteViewModel.listData(
          syllabus.units.map((unit) => ({ name: unit.heading, path: `${href}#${unit.id}` })),
        )}
      />
    </CatalogueShell>
  );
}
