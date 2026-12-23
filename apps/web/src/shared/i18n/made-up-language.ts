import { type MessageFormatElement, parse, TYPE } from '@formatjs/icu-messageformat-parser';
import { printAST } from '@formatjs/icu-messageformat-parser/printer.js';

export interface MessageTree {
  readonly [key: string]: MessageTree | string;
}

const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ACCENTED = 'åƀçðéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýžÅƁÇÐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ';

/**
 * A language that exists only to test the site. English stays readable in it but every letter is changed, so any plain
 * letter left on a page is a text that was never moved into a message file. Every word is also a third longer, as in
 * German, and values are marked with ⟦ ⟧ because those are not translated.
 */
export class MadeUpLanguage {
  public translate(messages: MessageTree): MessageTree {
    return Object.fromEntries(
      Object.entries(messages).map(([key, value]) => [
        key,
        typeof value === 'string' ? this.#translateMessage(value) : this.translate(value),
      ]),
    );
  }

  #translateMessage(message: string): string {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- The package declares this one enum twice.
    return printAST(parse(message).flatMap((element) => this.#translateElement(element)));
  }

  #translateElement(element: MessageFormatElement): MessageFormatElement[] {
    switch (element.type) {
      case TYPE.literal: {
        return [{ ...element, value: this.#changeWords(element.value) }];
      }
      case TYPE.tag: {
        return [{ ...element, children: element.children.flatMap((child) => this.#translateElement(child)) }];
      }
      case TYPE.plural:
      case TYPE.select: {
        const options = Object.fromEntries(
          Object.entries(element.options).map(([name, option]) => [
            name,
            { ...option, value: option.value.flatMap((child) => this.#translateElement(child)) },
          ]),
        );
        return [{ ...element, options }];
      }
      case TYPE.argument:
      case TYPE.date:
      case TYPE.number:
      case TYPE.time: {
        return [{ type: TYPE.literal, value: '⟦' }, element, { type: TYPE.literal, value: '⟧' }];
      }
      case TYPE.pound: {
        return [element];
      }
    }
  }

  #changeWords(text: string): string {
    return text.replaceAll(/[a-z]+/gi, (word) => {
      const accented = word.replaceAll(/./g, (letter) => ACCENTED.charAt(PLAIN.indexOf(letter)));
      return accented + '~'.repeat(Math.ceil(word.length / 3));
    });
  }
}
