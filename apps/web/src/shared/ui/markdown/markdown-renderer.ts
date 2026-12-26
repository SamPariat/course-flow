import DOMPurify from 'dompurify';
import { Marked, type TokenizerAndRendererExtension } from 'marked';

/** What KaTeX offers here. It is loaded only where there is maths. */
export interface TexEngine {
  renderToString(latex: string, options: TexOptions): string;
}

interface TexOptions {
  displayMode: boolean;
  throwOnError: boolean;
  strict: 'ignore';
  trust: boolean;
  maxSize: number;
  maxExpand: number;
}

export interface MarkdownOptions {
  /** The reader wrote it. Somebody else's writing also loses whatever could dress it up as part of the page. */
  readonly isOwn: boolean;
  readonly tex: TexEngine | undefined;
  /** The words of the control that stands for a picture from another site. */
  pictureLabel(alt: string, host: string): string;
}

/** Where the note is read, to tell what is elsewhere. */
export interface ReadingPage {
  readonly origin: string;
  readonly href: string;
}

interface Formula {
  readonly latex: string;
  readonly isDisplay: boolean;
}

const FORBIDDEN_TAGS = [
  'style',
  'form',
  'input',
  'button',
  'video',
  'audio',
  'source',
  'track',
  'picture',
  'image',
  'feimage',
  'link',
];
const FORBIDDEN_ATTRIBUTES = ['srcset', 'background', 'poster'];
/**
 * With these a note could press a control of the page, speak as the page does, or be taken for a part of it: labels,
 * fields, live regions and landmarks. What stood inside stays as text.
 */
const OTHERS_TAGS = [
  'dialog',
  'label',
  'output',
  'textarea',
  'select',
  'option',
  'optgroup',
  'datalist',
  'fieldset',
  'legend',
  'progress',
  'meter',
  'nav',
  'main',
  'header',
  'footer',
  'aside',
  'search',
  'section',
  'article',
  'map',
  'area',
];
/** With these a note could cover the page, pretend to be part of it, take the keyboard, or name what is outside it. */
const OTHERS_ATTRIBUTES = [
  'style',
  'class',
  'id',
  'name',
  'role',
  'tabindex',
  'accesskey',
  'for',
  'form',
  'list',
  'usemap',
  'popover',
  'autofocus',
  'contenteditable',
];
/** A backslash can spell "url(" in CSS, so any style that has one is dropped too. */
const LOADS = /url\s*\(|image-set|image\s*\(|@import|\\/i;
/**
 * SVG's paint attributes are CSS, where a load can be spelled in many ways. So only these are kept: a colour, a word, or
 * exactly a part of the same drawing.
 */
const PLAIN_PAINTS = [
  // A colour written as a number, or a word.
  /^(?:#[\da-f]{3,8}|[a-z-]+)$/i,
  /^(?:rgb|hsl)a?\([\d\s.,%/]*\)$/i,
  // Exactly a part of the same drawing.
  /^url\(#[\w-]+\)$/i,
];
const PAINTS = /^(?:fill|stroke|filter|mask|clip-path|cursor|marker(?:-start|-mid|-end)?)$/i;
/** For somebody else's maths: in ems, the largest thing it may draw, and how far its macros may unfold. */
const OTHERS_MATHS = { maxSize: 20, maxExpand: 500 };
const OWN_MATHS = { maxSize: Infinity, maxExpand: 1000 };

/**
 * Markdown with LaTeX maths, `$inline$` and `$$display$$`, as the old app draws it. The Markdown is cleaned with
 * DOMPurify; what KaTeX draws, which escapes its input, is put in afterwards where the maths stood.
 */
export class MarkdownRenderer {
  public static hasMaths(source: string): boolean {
    return source.includes('$');
  }

  readonly #page: ReadingPage;
  readonly #options: MarkdownOptions;

  public constructor(page: ReadingPage, options: MarkdownOptions) {
    this.#page = page;
    this.#options = options;
  }

  /** New nodes for one note, ready to be put on the page. */
  public render(source: string): DocumentFragment {
    const formulas: Formula[] = [];
    const clean = this.#clean(this.#html(source, formulas));
    for (const link of clean.querySelectorAll('a')) this.#guard(link);
    for (const element of clean.querySelectorAll('*')) this.#stopLoading(element);
    for (const picture of clean.querySelectorAll('img')) this.#askFirst(picture);
    this.#draw(clean, formulas);
    return clean;
  }

  #html(source: string, formulas: Formula[]): string {
    const markdown = new Marked({ gfm: true, breaks: true });
    markdown.use({ extensions: [this.#blockMaths(formulas), this.#inlineMaths(formulas)] });
    try {
      return markdown.parse(source, { async: false });
    } catch {
      const paragraph = document.createElement('p');
      paragraph.textContent = source;
      return paragraph.outerHTML;
    }
  }

  #clean(html: string): DocumentFragment {
    const { isOwn } = this.#options;
    const clean: DocumentFragment | null = DOMPurify.sanitize(html, {
      RETURN_DOM_FRAGMENT: true,
      ADD_ATTR: ['target', 'data-mx'],
      FORBID_TAGS: isOwn ? FORBIDDEN_TAGS : [...FORBIDDEN_TAGS, ...OTHERS_TAGS],
      FORBID_ATTR: isOwn ? FORBIDDEN_ATTRIBUTES : [...FORBIDDEN_ATTRIBUTES, ...OTHERS_ATTRIBUTES],
      ALLOW_DATA_ATTR: isOwn,
      ALLOW_ARIA_ATTR: isOwn,
    });
    return clean ?? document.createDocumentFragment();
  }

  /** Marks where a formula stood. No quotes: it can end up inside an attribute, such as the words for a picture. */
  #placeholder(formulas: Formula[], latex: string, isDisplay: boolean, tag: 'div' | 'span'): string {
    formulas.push({ latex, isDisplay });
    return `<${tag} data-mx=${String(formulas.length - 1)}></${tag}>`;
  }

  #blockMaths(formulas: Formula[]): TokenizerAndRendererExtension {
    return {
      name: 'blockMath',
      level: 'block',
      start: (source) => {
        const match = /(?:^|\n)\$\$/.exec(source);
        return match === null ? undefined : match.index + match[0].length - 2;
      },
      tokenizer: (source) => {
        const match = /^\$\$([\s\S]+?)\$\$[^\S\n]*(?:\n+|$)/.exec(source);
        if (match === null) return;
        return { type: 'blockMath', raw: match[0], text: (match[1] ?? '').trim() };
      },
      renderer: (token) => this.#placeholder(formulas, String(token['text']), true, 'div'),
    };
  }

  #inlineMaths(formulas: Formula[]): TokenizerAndRendererExtension {
    return {
      name: 'inlineMath',
      level: 'inline',
      start: (source) => /(?<!\\)\$/.exec(source)?.index,
      tokenizer: (source) => {
        const shown = /^\$\$((?:\\.|[^$\\])+)\$\$/.exec(source);
        if (shown !== null) {
          return { type: 'inlineMath', raw: shown[0], text: (shown[1] ?? '').trim(), isDisplay: true };
        }
        const match = /^\$((?:\\.|[^$\\\n])+)\$(?!\d)/.exec(source);
        const text = match?.[1] ?? '';
        // "$5 and $10" is money, not maths: the content may not start or end with a space.
        if (match === null || /^\s|\s$/.test(text)) return;
        return { type: 'inlineMath', raw: match[0], text, isDisplay: false };
      },
      renderer: (token) => this.#placeholder(formulas, String(token['text']), token['isDisplay'] === true, 'span'),
    };
  }

  /** Where an address leads when that is another site. */
  #outsideHost(address: string): string | undefined {
    try {
      const url = new URL(address, this.#page.href);
      return /^https?:$/.test(url.protocol) && url.origin !== this.#page.origin ? url.host : undefined;
    } catch {
      return;
    }
  }

  #guard(link: Element): void {
    const address = link.getAttribute('href') ?? link.getAttribute('xlink:href') ?? '';
    // Somebody else's note leads nowhere but to an https address. Any other link is only its words.
    if (!this.#options.isOwn && !/^https:\/\//i.test(address)) {
      link.replaceWith(...link.childNodes);
      return;
    }
    if (!/^https?:/i.test(address) && this.#outsideHost(address) === undefined) return;
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  }

  #stopLoading(element: Element): void {
    const style = element.getAttribute('style');
    if (style !== null && LOADS.test(style)) element.removeAttribute('style');
    for (const name of element.getAttributeNames()) {
      const value = element.getAttribute(name)?.trim() ?? '';
      if (PAINTS.test(name) && PLAIN_PAINTS.every((plain) => !plain.test(value))) element.removeAttribute(name);
    }
  }

  /** Opening a note must not tell another site that you read it, so a picture from one waits to be asked for. */
  #askFirst(picture: HTMLImageElement): void {
    const address = picture.getAttribute('src') ?? '';
    const host = this.#outsideHost(address);
    if (host === undefined) return;
    const alt = picture.getAttribute('alt') ?? '';
    const ask = document.createElement('span');
    ask.className = 'remote-img';
    ask.setAttribute('role', 'button');
    ask.setAttribute('tabindex', '0');
    ask.dataset['remoteImg'] = address;
    ask.textContent = this.#options.pictureLabel(alt, host);
    const show = (event: Event) => {
      // The picture may stand inside a link, which asking for it must not follow.
      event.preventDefault();
      const shown = document.createElement('img');
      shown.referrerPolicy = 'no-referrer';
      shown.alt = alt;
      shown.tabIndex = -1;
      shown.src = address;
      ask.replaceWith(shown);
      shown.focus();
    };
    ask.addEventListener('click', show);
    ask.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') show(event);
    });
    picture.replaceWith(ask);
  }

  /** Puts each formula where it stood. Only elements are looked for, so nothing written into an attribute is touched. */
  #draw(clean: DocumentFragment, formulas: readonly Formula[]): void {
    for (const mark of clean.querySelectorAll('[data-mx]')) {
      const formula = formulas[Number(mark instanceof HTMLElement ? mark.dataset['mx'] : undefined)];
      if (formula === undefined || mark.childNodes.length > 0) continue;
      mark.replaceWith(this.#placed(mark, this.#tex(formula)));
    }
  }

  /** Maths that stood on its own gets the old app's box around it. */
  #placed(mark: Element, drawn: Node): Node {
    if (mark.tagName !== 'DIV') return drawn;
    const block = document.createElement('div');
    block.className = 'math-block';
    block.append(drawn);
    return block;
  }

  /** What KaTeX draws, or the formula as it was written while there is no KaTeX or it cannot read it. */
  #tex({ latex, isDisplay }: Formula): Node {
    const written = document.createElement('code');
    written.textContent = latex;
    const { tex, isOwn } = this.#options;
    if (tex === undefined) return written;
    try {
      const template = document.createElement('template');
      // KaTeX escapes what it is given, and with `trust` off it makes no links, pictures or styles of the writer's.
      template.innerHTML = tex.renderToString(latex, {
        displayMode: isDisplay,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        ...(isOwn ? OWN_MATHS : OTHERS_MATHS),
      });
      return template.content;
    } catch {
      return written;
    }
  }
}
