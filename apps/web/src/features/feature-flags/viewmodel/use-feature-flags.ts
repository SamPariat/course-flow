'use client';

import { useMutation, useQuery } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import type { FeatureName } from '@/shared/graphql/documents.gen';
import { useContainer } from '@/shared/providers/container-context';
import { useKeptFailure } from '@/shared/providers/use-kept-failure';

/** The switches, and the people for whom one is different. */
export function useFeatureFlags() {
  const { flags } = useContainer();
  const list = useQuery(flags.list());
  const kept = useKeptFailure();
  const toggle = useMutation({ ...flags.set(), onError: kept.keep });
  const exception = useMutation({ ...flags.setException(), onError: kept.keep });
  const removal = useMutation({ ...flags.removeException(), onError: kept.keep });
  const all = [toggle, exception, removal];

  return {
    flags: list.data?.featureFlags,
    isLoading: list.isPending,
    set: (name: FeatureName, isEnabled: boolean) => {
      kept.startAfresh();
      toggle.mutate({ name, enabled: isEnabled });
    },
    setException: (name: FeatureName, personId: string, isEnabled: boolean) => {
      kept.startAfresh();
      exception.mutate({ name, personId, enabled: isEnabled });
    },
    removeException: (name: FeatureName, personId: string) => {
      kept.startAfresh();
      removal.mutate({ name, personId });
    },
    pendingName: all
      .map((change) => (change.isPending ? change.variables.name : undefined))
      .find((name) => name !== undefined),
    errorCode: Problems.codeOfFailure(kept.failure ?? list.error),
  };
}
