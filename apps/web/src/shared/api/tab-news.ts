/** `changed` is that somebody signed in or out, `here` only that a page was loaded and found somebody signed in. */
export type News = 'changed' | 'here';

/** Just enough of a `BroadcastChannel`, so a test can stand one in. */
interface Channel {
  addEventListener(type: 'message', listener: (event: Event) => void): void;
  postMessage(message: News): void;
  close(): void;
}

/**
 * Tells the other tabs of this browser that who is signed in may have changed, so they ask the API who is there. The message
 * says nothing about anybody.
 */
export class TabNews {
  readonly #open: () => Channel;
  #channel: Channel | undefined;

  public constructor(open: () => Channel = () => new BroadcastChannel('courseflow:session')) {
    this.#open = open;
  }

  /** Only listening opens the channel: while the site is being built nothing listens, and an open one would not end. */
  public listen(hear: (news: News) => void): () => void {
    const channel = this.#open();
    channel.addEventListener('message', (event) => {
      hear(event instanceof MessageEvent && event.data === 'here' ? 'here' : 'changed');
    });
    this.#channel = channel;
    return () => {
      channel.close();
      if (this.#channel === channel) this.#channel = undefined;
    };
  }

  public tell(news: News = 'changed'): void {
    this.#channel?.postMessage(news);
  }
}
