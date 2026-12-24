import { expect, test } from '@playwright/test';

// The names the old app gave its pages (legacy/src/lib/pageTitle.ts), and those of the pages it did not have.
const TITLES = [
  { address: '/', title: 'CourseFlow · Plan your university courses day by day' },
  { address: '/dashboard', title: 'Dashboard · CourseFlow' },
  { address: '/course-planner', title: 'Course Planner · CourseFlow' },
  { address: '/subjects', title: 'Subjects · CourseFlow' },
  { address: '/classroom', title: 'Course Classroom · CourseFlow' },
  { address: '/questions', title: 'Question Bank · CourseFlow' },
  { address: '/analytics', title: 'Progress · CourseFlow' },
  { address: '/settings', title: 'Settings · CourseFlow' },
  { address: '/nowhere', title: 'Page not found · CourseFlow' },
  { address: '/courses', title: 'Courses · CourseFlow' },
  { address: '/courses/os_full', title: 'Operating System (Neso Full - 12 Ch) · CourseFlow' },
  { address: '/syllabus/os', title: 'Operating Systems syllabus · CourseFlow' },
  { address: '/sign-in', title: 'Sign in · CourseFlow' },
  { address: '/join', title: 'Join · CourseFlow' },
  { address: '/device', title: 'Sign in on this device · CourseFlow' },
  { address: '/admin', title: 'Admin · CourseFlow' },
  { address: '/admin/people', title: 'People · CourseFlow' },
  { address: '/admin/flags', title: 'Features · CourseFlow' },
];

for (const { address, title } of TITLES) {
  test(`${address} is called "${title}" before any script runs`, async ({ request }) => {
    const page = await request.get(address);
    expect(await page.text()).toContain(`<title>${title}</title>`);
  });
}
