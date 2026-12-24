import { InvitePersonInputSchema } from '@/shared/graphql/input-schemas.gen';

/** Addresses as somebody pasted them: on lines, or with commas, semicolons or spaces between them. */
export class AddressList {
  public readonly addresses: readonly string[];
  /** The pieces that are not an address. */
  public readonly wrong: readonly string[];

  private constructor(addresses: readonly string[], wrong: readonly string[]) {
    this.addresses = addresses;
    this.wrong = wrong;
  }

  static #isAddress(piece: string): boolean {
    return InvitePersonInputSchema.shape.email.safeParse(piece).success;
  }

  public static parse(text: string): AddressList {
    const pieces = [...new Set(text.toLowerCase().split(/[\s,;]+/))].filter((piece) => piece !== '');
    return new AddressList(
      pieces.filter((piece) => this.#isAddress(piece)),
      pieces.filter((piece) => !this.#isAddress(piece)),
    );
  }
}
