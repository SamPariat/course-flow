interface Counted {
  readonly flags: readonly unknown[];
  readonly topics: readonly {
    readonly flags: readonly unknown[];
    readonly subtopics: readonly { readonly flags: readonly unknown[] }[];
  }[];
}

interface Headed {
  readonly title: string;
  readonly number: string | null;
  readonly group: string | null;
  readonly name: string;
}

/** Limits, names and counts of a syllabus, as the old app writes them. */
export class SyllabusWords {
  public static readonly maxCharacters = 200_000;
  public static readonly maxFileBytes = 2_000_000;

  /** Shown as it is: it is the shape of what can be pasted. */
  public static readonly jsonExample = `{
  "units": [
    {
      "label": "Unit 1",
      "title": "Unit title as printed",
      "topics": [
        { "number": "1.1", "title": "Topic as printed", "subtopics": ["Subtopic as printed"] }
      ]
    }
  ]
}`;

  /** Counted in characters, as the API counts them. */
  public isTooLong(text: string): boolean {
    // eslint-disable-next-line @typescript-eslint/no-misused-spread -- code points are what the API counts.
    return text.length > SyllabusWords.maxCharacters && [...text].length > SyllabusWords.maxCharacters;
  }

  public isTextFile(name: string, type: string): boolean {
    return /\.(?:txt|md|markdown|json|csv)$/i.test(name) || type.startsWith('text/');
  }

  /** A file's words, or nothing for one that is not text, whatever it is called. */
  public textOf(bytes: ArrayBuffer): string | undefined {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return text.includes('\0') ? undefined : text;
    } catch {
      return undefined;
    }
  }

  /** How many of each there are in what is on screen. */
  public counts(units: readonly Counted[]) {
    const topics = units.flatMap((unit) => unit.topics);
    const subtopics = topics.flatMap((topic) => topic.subtopics);
    const flagged = [...units, ...topics, ...subtopics].filter(({ flags }) => flags.length > 0).length;
    return { units: units.length, topics: topics.length, subtopics: subtopics.length, flagged };
  }

  /** A heading as a list writes it. */
  public groupName(group: string): string {
    const short = group.replace(/^(?:overview of|the) /i, '').replace(/ concept$/i, '');
    // "iOS" and "n-Queen" keep their small first letter.
    return /^[a-z]{2,}/.test(short) ? short.charAt(0).toUpperCase() + short.slice(1) : short;
  }

  /** A topic's name where its heading is not on screen. */
  public label(topic: Headed): string {
    return topic.number === null ? topic.name : `${topic.number} ${topic.name}`;
  }

  /** A topic's own words, for a list that already shows its heading. */
  public underHeading(topic: Headed): string {
    const title = `${topic.title.charAt(0).toUpperCase()}${topic.title.slice(1)}`;
    return topic.number === null ? title : `${topic.number} ${title}`;
  }

  /** Topics in order, together under the heading they share, so it is said once. A lone one keeps it in its name. */
  public byHeading<Topic extends Headed>(topics: readonly Topic[]) {
    const groups: { heading: string | undefined; topics: Topic[] }[] = [];
    for (const [index, topic] of topics.entries()) {
      const { group } = topic;
      const isShared = group !== null && [topics[index - 1], topics[index + 1]].some((next) => next?.group === group);
      const heading = isShared ? this.groupName(group) : undefined;
      const last = groups.at(-1);
      if (last !== undefined && last.heading === heading) last.topics.push(topic);
      else groups.push({ heading, topics: [topic] });
    }
    return groups;
  }

  /** A received document's name without how it was sent. */
  public sourceName(label: string): string {
    return label
      .replace(/\((?:image|photo|text) you sent\)/i, '')
      .replace(/ you typed in the chat/i, '')
      .replaceAll(/ {2,}/g, ' ')
      .trim();
  }
}
