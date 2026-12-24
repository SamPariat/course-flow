'use client';

import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';

import { useSession } from '@/features/session/viewmodel/use-session';
import { Problems } from '@/shared/api/problems';
import { CreateClassLinkInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

const noCourses: string[] = [];

const input = (value: { label: string; maxUses: number; validDays: number; courseIds: string[] }) => ({
  ...value,
  label: value.label.trim(),
});

/** A link for a group chat. Each person who opens it types their own name and address, which nobody confirms. */
export function useClassLink() {
  const { people, newLinks, gate } = useContainer();
  const session = useSession();
  const create = useMutation({
    ...people.createClassLink(),
    gcTime: 0,
    // Answered only after the list was read again, by when somebody else may be here: the links are not theirs.
    onMutate: () => ({ askedIn: gate.generation }),
    onSuccess: ({ createClassLink }, _variables, { askedIn }) => {
      if (askedIn === gate.generation) newLinks.addInvites([createClassLink]);
    },
  });

  const form = useForm({
    defaultValues: { label: '', maxUses: 100, validDays: 14, courseIds: noCourses },
    validators: {
      onSubmit: ({ value }) => Problems.onForm(Problems.ofInput(CreateClassLinkInputSchema, input(value))),
      onSubmitAsync: async ({ value }) => {
        try {
          await create.mutateAsync({ input: input(value) });
          return;
        } catch (error) {
          const fields = Problems.ofFields(error, ['label', 'maxUses', 'validDays', 'courseIds']);
          return Problems.onForm(fields);
        }
      },
    },
  });

  return {
    /** Whether to offer it at all. The API checks again. */
    isOffered: session.viewer?.features.includes('OPEN_CLASS_LINKS') === true,
    form,
    errorCode: Problems.codeOfFailure(create.error),
  };
}
