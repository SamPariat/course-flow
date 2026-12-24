import type { ComponentProps } from 'react';

import type { Solid } from '@/shared/ui/solid-icons';

import type { SectionId } from '../viewmodel/use-navigation';

/** The solid shape of each section in the menus, as the old app has them. */
export const sectionIcons: Readonly<Record<SectionId, ComponentProps<typeof Solid>['name']>> = {
  dashboard: 'house',
  planner: 'calendar-dots',
  subjects: 'book-open',
  classroom: 'monitor-play',
  questions: 'exam',
  progress: 'chart-bar',
  settings: 'gear-six',
};
