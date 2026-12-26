'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Problems } from '@/shared/api/problems';
import type { MoveDirection } from '@/shared/graphql/documents.gen';
import { useContainer } from '@/shared/providers/container-context';

import { useCarefulSend } from './use-careful-send';

/** A course's material, or with `isDeleted` what can still be brought back, and what can be done to each. */
export function useMaterialList(courseId: string, isDeleted: boolean) {
  const { material } = useContainer();
  const queries = useQueryClient();
  const careful = useCarefulSend();
  const list = useQuery(material.list(courseId, isDeleted));
  const publish = useMutation(material.setPublished());
  const move = useMutation(material.move());
  const remove = useMutation(material.remove());
  const restore = useMutation(material.restore());

  /** What students see now, read again. */
  const present = async () => {
    const { courseMaterial } = await queries.query({ ...material.list(courseId, false), staleTime: 0 });
    return courseMaterial;
  };
  const find = async (id: string) => {
    const found = await present();
    return found.find((item) => item.id === id);
  };

  return {
    items: list.data?.courseMaterial,
    isLoading: list.isPending,
    errorCode: Problems.codeOfFailure(list.error),
    retry: () => {
      void list.refetch();
    },
    setPublished: async (id: string, isPublished: boolean) =>
      careful.send({
        key: `publish ${id} ${String(isPublished)}`,
        change: async () => publish.mutateAsync({ id, published: isPublished }),
        arrived: async () => {
          const now = await find(id);
          return now?.published === isPublished;
        },
      }),
    move: async (id: string, direction: MoveDirection) => {
      const place = list.data?.courseMaterial.findIndex((item) => item.id === id) ?? -1;
      const wanted = place + (direction === 'UP' ? -1 : 1);
      return careful.send({
        key: `move ${id} ${direction} ${String(place)}`,
        change: async () => move.mutateAsync({ id, direction }),
        arrived: async () => {
          const found = await present();
          return found.findIndex((item) => item.id === id) === wanted;
        },
      });
    },
    remove: async (id: string) =>
      careful.send({
        key: `delete ${id}`,
        change: async () => remove.mutateAsync({ id }),
        arrived: async () => (await find(id)) === undefined,
      }),
    restore: async (id: string) =>
      careful.send({
        key: `restore ${id}`,
        change: async () => restore.mutateAsync({ id }),
        arrived: async () => (await find(id)) !== undefined,
      }),
    isPending: careful.isPending,
    trouble: careful.trouble,
  };
}

export type Material = NonNullable<ReturnType<typeof useMaterialList>['items']>[number];
