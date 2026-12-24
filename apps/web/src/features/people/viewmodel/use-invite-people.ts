'use client';

import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { InvitePersonInputSchema } from '@/shared/graphql/input-schemas.gen';
import { useContainer } from '@/shared/providers/container-context';

import { AddressList } from '../model/address-list';

const noCourses: string[] = [];

const input = (value: { email: string; displayName: string; courseIds: string[] }) => ({
  email: value.email.trim(),
  ...(value.displayName.trim() !== '' && { displayName: value.displayName.trim() }),
  courseIds: value.courseIds,
});

/** Invites one person with a form, or a pasted list of addresses. The links can be read only now. */
export function useInvitePeople() {
  const { people, newLinks, gate } = useContainer();
  const invite = useMutation({
    ...people.invite(),
    gcTime: 0,
    // Answered only after the list was read again, by when somebody else may be here: the links are not theirs.
    onMutate: () => ({ askedIn: gate.generation }),
    onSuccess: ({ invitePeople }, _variables, { askedIn }) => {
      if (askedIn === gate.generation) newLinks.addInvites(invitePeople);
    },
  });
  const [wrongAddresses, setWrongAddresses] = useState<readonly string[]>([]);

  const form = useForm({
    defaultValues: { email: '', displayName: '', courseIds: noCourses },
    validators: {
      onSubmit: ({ value }) => Problems.onForm(Problems.ofInput(InvitePersonInputSchema, input(value))),
      onSubmitAsync: async ({ value }) => {
        try {
          await invite.mutateAsync({ people: [input(value)] });
          form.reset();
          return;
        } catch (error) {
          const fields = Problems.ofFields(error, ['email', 'displayName', 'courseIds']);
          return Problems.onForm(fields);
        }
      },
    },
  });

  return {
    form,
    /** Nothing is sent while one of the pieces is not an address: see `wrongAddresses`. */
    inviteList: (text: string, courseIds: string[]) => {
      const list = AddressList.parse(text);
      setWrongAddresses(list.wrong);
      if (list.wrong.length > 0 || list.addresses.length === 0) return;
      invite.mutate({ people: list.addresses.map((email) => ({ email, courseIds })) });
    },
    wrongAddresses,
    /** The links are in `useNewLinks`. */
    hasInvited: invite.isSuccess,
    startAgain: () => {
      invite.reset();
    },
    isPending: invite.isPending,
    errorCode: Problems.codeOfFailure(invite.error),
  };
}
