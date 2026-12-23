'use client';

import { type ServiceStatusViewModel, useServiceStatusViewModel } from '../viewmodel/use-service-status-view-model';

const WORDS: Readonly<Record<ServiceStatusViewModel['state'], string>> = {
  connected: 'Connected.',
  unavailable: 'CourseFlow cannot be reached right now.',
  waking: 'Loading your data…',
};

export function ServiceStatusLine() {
  const { state } = useServiceStatusViewModel();
  return (
    <p role="status" className="text-sm text-zinc-400">
      {WORDS[state]}
    </p>
  );
}
