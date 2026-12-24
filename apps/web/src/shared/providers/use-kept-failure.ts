'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

/**
 * The failure of any of several changes, held here because a mutation only shows how its latest run went: of two quick
 * changes, the first one's failure would be lost.
 */
export function useKeptFailure() {
  const queries = useQueryClient();
  const [failure, setFailure] = useState<Error | null>(null);
  return {
    failure,
    /** For the options of each mutation, where every run is heard of. */
    keep: (error: Error) => {
      setFailure((first) => first ?? error);
    },
    /** Call before a change. With none under way, the failures of the ones before are old news. */
    startAfresh: () => {
      if (queries.isMutating() === 0) setFailure(null);
    },
  };
}
