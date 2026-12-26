'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { type ManagedCourse, useManagedCourses } from '@/features/courses/viewmodel/use-managed-courses';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { NotFoundContent } from '@/features/shell/view/not-found-content';
import { SubjectSyllabus } from '@/features/syllabus/view/subject-syllabus';
import { useSyllabusTrouble } from '@/features/syllabus/viewmodel/use-syllabus-trouble';
import { Button } from '@/shared/ui/button';
import { SectionTabs } from '@/shared/ui/section-tabs';
import { Spinner } from '@/shared/ui/spinner';

import { AdminArea } from '../admin-area';

import { DetailsTab } from './details-tab';
import { MaterialTab } from './material-tab';
import { PeopleTab } from './people-tab';

/** The names in the address. */
const ID = 'id';
const TAB = 'tab';

export function CourseViewPage() {
  return (
    <AdminArea need="manageCourses">
      <Course />
    </AdminArea>
  );
}

/** The course named in the address. */
function Course() {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const params = useSearchParams();
  const list = useManagedCourses();
  const course = list.courses?.find(({ id }) => id === params.get(ID));

  if (list.isLoading) return <Spinner />;
  if (course !== undefined) return <CourseTabs key={course.id} course={course} asked={params.get(TAB)} />;
  if (list.errorCode === undefined) return <NotFoundContent />;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-[12.5px] text-bad">
        {words.of(list.errorCode)}
      </p>
      <Button
        size="sm"
        onClick={() => {
          list.retry();
        }}
      >
        {t('retry')}
      </Button>
    </div>
  );
}

function CourseTabs({ course, asked }: { readonly course: ManagedCourse; readonly asked: string | null }) {
  type Tab = 'details' | 'material' | 'people' | 'syllabus';
  const t = useTranslations('courses');
  const tabs: readonly Tab[] = [
    ...(course.can.manage ? (['details', 'people'] as const) : []),
    'syllabus',
    ...(course.can.editMaterial ? (['material'] as const) : []),
  ];
  // Its panel is hidden while another tab is open, and what went wrong in it must still be seen.
  const hasSyllabusTrouble = useSyllabusTrouble(course.subject.id);
  // The first that is theirs to change: an owner's details, an editor's material, and else the syllabus to read.
  const firsts: readonly Tab[] = ['details', 'material', 'syllabus'];
  const usual = firsts.find((tab) => tabs.includes(tab)) ?? 'syllabus';
  const open = tabs.find((tab) => tab === asked) ?? usual;
  // A tab that was opened stays, hidden, so that what was typed in it is there on coming back.
  const [visited, setVisited] = useState<readonly Tab[]>([open]);
  if (!visited.includes(open)) setVisited([...visited, open]);

  const address = `/admin/courses/view?id=${encodeURIComponent(course.id)}` as const;
  const addressOf = (tab: Tab) => `${address}&tab=${tab}` as const;
  const panels: Record<Tab, React.ReactNode> = {
    details: <DetailsTab course={course} />,
    people: <PeopleTab course={course} />,
    syllabus: (
      <SubjectSyllabus
        subjectId={course.subject.id}
        importHref={`/admin/courses/syllabus?subject=${encodeURIComponent(course.subject.id)}&course=${encodeURIComponent(course.id)}`}
      />
    ),
    material: <MaterialTab courseId={course.id} />,
  };

  return (
    <>
      <p className="mb-2">
        <Link href="/admin/courses" className="inline-flex min-h-7 items-center text-[13px] text-zinc-400 underline">
          {t('back')}
        </Link>
      </p>
      <h2 translate="no" className="section-title mb-3 wrap-anywhere">
        {course.name}
      </h2>
      <SectionTabs
        label={t('tabs.label')}
        isOnePage
        current={addressOf(open)}
        tabs={tabs.map((tab) => ({
          href: addressOf(tab),
          label: t(`tabs.${tab}`),
          mark: tab === 'syllabus' && hasSyllabusTrouble ? t('tabs.trouble') : undefined,
        }))}
      />
      {tabs
        .filter((tab) => visited.includes(tab))
        .map((tab) => (
          <div key={tab} hidden={tab !== open} className="space-y-4">
            {panels[tab]}
          </div>
        ))}
    </>
  );
}
