/** A link that can be read only now, and who it is for. */
export interface NewLink {
  readonly url: string;
  readonly name: string;
  readonly email: string;
  readonly expiresAt: string;
  /** Whose actions it was made from, where it was not made with the form. */
  readonly fromPersonId?: string;
}

/** An invite as the API answers when it makes one. */
export interface MadeInvite {
  readonly url: string;
  readonly invite: {
    readonly id: string;
    readonly email: string | null;
    readonly displayName: string | null;
    readonly label: string | null;
    readonly expiresAt: string;
  };
}

/** Whom an action is done to. */
export interface LinkOwner {
  readonly id: string;
  readonly email: string;
}

interface InviteLink extends NewLink {
  readonly inviteId: string;
}

interface SignInLink extends NewLink {
  readonly personId: string;
}

const isSameAddress = (a: string, b: string) => a !== '' && a.toLowerCase() === b.toLowerCase();

/**
 * The links made and not yet put away. The API keeps only a hash of each, so this is the one place they can be read
 * again. Held in memory and nowhere else. One goes when the person presses Done, or when it has stopped working.
 */
export class NewLinks {
  #invites: readonly InviteLink[] = [];
  #signIns: readonly SignInLink[] = [];
  readonly #listeners = new Set<() => void>();

  public subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** The same array until something changes, as React wants of a store. */
  public invites(): readonly NewLink[] {
    return this.#invites;
  }

  public signIns(): readonly NewLink[] {
    return this.#signIns;
  }

  public addInvites(made: readonly MadeInvite[], fromPersonId?: string): void {
    const added = made.map(({ url, invite }) => ({
      inviteId: invite.id,
      url,
      name: invite.displayName ?? invite.email ?? invite.label ?? '',
      email: invite.email ?? '',
      expiresAt: invite.expiresAt,
      ...(fromPersonId !== undefined && { fromPersonId }),
    }));
    // A new invite for an address ends the one before. The same invite can be answered twice, after a double click.
    const older = this.#invites.filter((link) =>
      added.every(({ email, inviteId }) => inviteId !== link.inviteId && !isSameAddress(email, link.email)),
    );
    this.#set([...older, ...added], this.#signIns);
  }

  public addSignIn(person: LinkOwner & { readonly displayName: string }, url: string, expiresAt: string): void {
    const link = { personId: person.id, name: person.displayName, email: person.email, url, expiresAt };
    // A new sign-in link ends the one before.
    this.#set(this.#invites, [...this.#signIns.filter(({ personId }) => personId !== person.id), link]);
  }

  public revoked(inviteId: string): void {
    this.#set(
      this.#invites.filter((link) => link.inviteId !== inviteId),
      this.#signIns,
    );
  }

  /** Signing somebody out everywhere, suspending and removing end every link that lets them in. */
  public shutOut(person: LinkOwner): void {
    this.#set(
      this.#invites.filter((link) => !isSameAddress(link.email, person.email)),
      this.#signIns.filter((link) => link.personId !== person.id),
    );
  }

  public doneInvites(): void {
    this.#set([], this.#signIns);
  }

  public doneSignIns(): void {
    this.#set(this.#invites, []);
  }

  public clear(): void {
    this.#set([], []);
  }

  #set(invites: readonly InviteLink[], signIns: readonly SignInLink[]): void {
    this.#invites = invites;
    this.#signIns = signIns;
    for (const listener of this.#listeners) listener();
  }
}
