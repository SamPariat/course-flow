'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { useManagedCourses } from '@/features/courses/viewmodel/use-managed-courses';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Button } from '@/shared/ui/button';
import { SectionCard } from '@/shared/ui/section-card';
import { Spinner } from '@/shared/ui/spinner';
import { Table } from '@/shared/ui/table';

import { useAdminAccess } from '../../viewmodel/use-admin-access';
import { AdminArea } from '../admin-area';

import { NewCourse } from './new-course';

const COLUMNS = ['course', 'subject', 'access'] as const;

export function CoursesPage({ section }: { readonly section?: '/admin/courses' }) {
  return (
    <AdminArea need="manageCourses" {...(section !== undefined && { section })}>
      <CourseList />
    </AdminArea>
  );
}

function CourseList() {
  const t = useTranslations('courses');
  const words = useErrorWords();
  const router = useRouter();
  const { can } = useAdminAccess('manageCourses');
  const list = useManagedCourses();
  const [isMaking, setIsMaking] = useState(false);
  const newRef = useRef<HTMLButtonElement>(null);
  const canCreate = can?.createCourses === true;

  return (
    <div className="space-y-4">
      {isMaking && (
        <NewCourse
          onMade={(id) => {
            router.push(`/admin/courses/view?id=${encodeURIComponent(id)}`);
          }}
          onCancel={() => {
            newRef.current?.focus();
            setIsMaking(false);
          }}
        />
      )}
      <SectionCard
        title={t('title')}
        isSpaced
        action={
          canCreate && (
            <Button
              ref={newRef}
              variant="primary"
              aria-expanded={isMaking}
              onClick={() => {
                setIsMaking(true);
              }}
            >
              {t('new')}
            </Button>
          )
        }
      >
        {list.isLoading && <Spinner />}
        {list.errorCode !== undefined && (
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
        )}
        {list.courses?.length === 0 && <p className="hint">{t('none')}</p>}
        {list.courses !== undefined && list.courses.length > 0 && (
          <Table label={t('title')} columns={COLUMNS.map((column) => t(`columns.${column}`))}>
            {list.courses.map((course) => (
              <tr key={course.id}>
                <th scope="row" data-main className="font-normal !whitespace-normal">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden
                      className="size-2.5 shrink-0 rounded-full forced-color-adjust-none"
                      style={{ background: course.colour }}
                    />
                    <Link
                      href={`/admin/courses/view?id=${encodeURIComponent(course.id)}`}
                      translate="no"
                      className="min-w-0 py-2 text-[13px] wrap-anywhere text-zinc-100 underline decoration-zinc-600 underline-offset-2"
                    >
                      {course.name}
                    </Link>
                  </span>
                </th>
                <td data-label={t('columns.subject')}>
                  <span translate="no">{course.subject.short}</span>
                </td>
                <td data-label={t('columns.access')}>{t(`visibility.${course.visibility}`)}</td>
              </tr>
            ))}
          </Table>
        )}
      </SectionCard>
    </div>
  );
}
