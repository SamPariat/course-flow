/** How the signed-in person is shown in the menu, from their e-mail address, as the old app does it. */
export class Person {
  public readonly email: string;

  public constructor(email: string) {
    this.email = email;
  }

  public get shortName(): string {
    return this.email.split('@', 1)[0] ?? this.email;
  }

  /** Two letters. */
  public get initials(): string {
    const parts = this.shortName.split(/[^a-z\d]+/i, 8).filter((part) => part !== '');
    const first = parts[0] ?? '';
    const second = parts[1]?.[0] ?? first[1] ?? '';
    return `${first[0] ?? ''}${second}`.toUpperCase();
  }
}
