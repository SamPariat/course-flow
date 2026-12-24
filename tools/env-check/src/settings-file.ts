import { parseEnv } from 'node:util';

export type Stage = 'beta' | 'prod';

/** The settings that each file needs. */
const NEEDED: Record<Stage, readonly string[]> = {
  beta: ['DATABASE_URL', 'OWNER_SETUP_CODE'],
  prod: ['DATABASE_URL', 'OWNER_SETUP_CODE', 'SITE_URL', 'SITE_PROXY_SECRET', 'NEXT_PUBLIC_SITE_ORIGIN'],
};

/** Beta runs on this computer: `mise run dev` sets these, and the file must not. */
const FIXED_IN_BETA = ['PORT', 'SITE_URL', 'COOKIE_SECURE', 'NEXT_PUBLIC_SITE_ORIGIN', 'SITE_PROXY_SECRET'];

/** Two files with one of these in common would mix beta and prod. */
const NEVER_SHARED = ['DATABASE_URL', 'OWNER_SETUP_CODE'];

/** Goes past every permission rule, and CourseFlow never needs it. */
const TOO_POWERFUL = /SUPABASE_(?:SECRET|SERVICE_ROLE)/u;

/** Anything else before the first `=` may hold a part of a value, such as after a mistyped `NAME:value=`. */
const NAME = /^[A-Z][A-Z0-9_]*$/u;

/** One `.env` file. What it finds wrong names settings and never holds a value. */
export class SettingsFile {
  readonly #stage: Stage;
  readonly #values: ReadonlyMap<string, string>;

  public constructor(stage: Stage, text: string) {
    this.#stage = stage;
    this.#values = new Map(Object.entries(parseEnv(text)).map(([name, value = '']) => [name, value]));
  }

  public get values(): Readonly<Record<string, string>> {
    return Object.fromEntries(this.#values);
  }

  /** @param other - The file of the other stage, if there is one. */
  public problems(other?: SettingsFile): string[] {
    return [
      ...this.#unreadable(),
      ...this.#missing(),
      ...this.#unwanted(),
      ...this.#addresses(),
      ...(other === undefined ? [] : this.#shared(other)),
    ];
  }

  #unreadable(): string[] {
    const isReadable = Object.keys(this.values).every((name) => NAME.test(name));
    return isReadable ? [] : ['a line does not start with a name in capitals and an equals sign'];
  }

  #missing(): string[] {
    return NEEDED[this.#stage].filter((name) => !this.#has(name)).map((name) => `${name} is empty or missing`);
  }

  #unwanted(): string[] {
    const powerful = Object.keys(this.values)
      .filter((name) => NAME.test(name) && TOO_POWERFUL.test(name))
      .map((name) => `${name} must not be here: it goes past every permission rule`);
    if (this.#stage === 'prod') return powerful;
    const fixed = FIXED_IN_BETA.filter((name) => this.#values.has(name));
    return [...powerful, ...fixed.map((name) => `${name} is set by \`mise run dev\` and must not be here`)];
  }

  /** The website and the API have to agree on where the site is. */
  #addresses(): string[] {
    if (this.#stage === 'beta' || !this.#has('SITE_URL') || !this.#has('NEXT_PUBLIC_SITE_ORIGIN')) return [];
    const isSame = this.#values.get('SITE_URL') === this.#values.get('NEXT_PUBLIC_SITE_ORIGIN');
    return isSame ? [] : ['SITE_URL and NEXT_PUBLIC_SITE_ORIGIN have to be the same'];
  }

  #shared(other: SettingsFile): string[] {
    return NEVER_SHARED.filter((name) => this.#has(name) && this.#values.get(name) === other.#values.get(name)).map(
      (name) => `${name} is the same in both files: beta and prod must not share it`,
    );
  }

  #has(name: string): boolean {
    return (this.#values.get(name) ?? '') !== '';
  }
}
