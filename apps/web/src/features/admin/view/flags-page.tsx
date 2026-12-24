'use client';

import { useFeatureFlags } from '@/features/feature-flags/viewmodel/use-feature-flags';
import { Spinner } from '@/shared/ui/spinner';

import { AdminArea } from './admin-area';
import { FlagCard } from './flag-card';
import { ProblemNote } from './problem-note';

export function FlagsPage() {
  return (
    <AdminArea need="manageFlags">
      <Flags />
    </AdminArea>
  );
}

function Flags() {
  const model = useFeatureFlags();
  return (
    <div className="space-y-3">
      <ProblemNote code={model.errorCode} />
      {model.isLoading && <Spinner />}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {model.flags?.map((flag) => (
          <FlagCard key={flag.name} flag={flag} model={model} />
        ))}
      </div>
    </div>
  );
}
