export const signedOut = { status: 200, data: { signedIn: false } } as const;
export const signedIn = { status: 200, data: { signedIn: true } } as const;

/** What `viewer` answers: the owner, or with `isOwner: false` a student. */
export function viewerAnswer(isOwner: boolean) {
  return {
    status: 200,
    data: {
      data: {
        viewer: {
          id: 'viewer-1',
          displayName: 'Ana Rao',
          email: 'ana.rao@example.com',
          role: isOwner ? 'OWNER' : 'STUDENT',
          timeZone: 'UTC',
          dayEndsHour: 4,
          features: ['OPEN_CLASS_LINKS'],
          can: {
            openAdmin: isOwner,
            managePeople: isOwner,
            manageFlags: isOwner,
            manageCourses: isOwner,
            createCourses: isOwner,
          },
        },
      },
    },
  };
}
