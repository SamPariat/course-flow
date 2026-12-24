import { describe, expect, it, vi } from 'vitest';

import { TabNews } from './tab-news';

/** As the browser's channels: what one posts, the others of the same name hear, not itself. */
function channels() {
  const open = new Set<EventTarget>();
  const posted: unknown[] = [];
  return {
    posted,
    open: () => {
      const channel = Object.assign(new EventTarget(), {
        postMessage: (data: unknown) => {
          posted.push(data);
          for (const other of open) if (other !== channel) other.dispatchEvent(new MessageEvent('message', { data }));
        },
        close: () => {
          open.delete(channel);
        },
      });
      open.add(channel);
      return channel;
    },
  };
}

describe('TabNews', () => {
  it('tells the other tabs that something changed, and nothing about anybody', () => {
    const browser = channels();
    const here = new TabNews(browser.open);
    const there = new TabNews(browser.open);
    const heardHere = vi.fn();
    const heardThere = vi.fn();
    here.listen(heardHere);
    const stop = there.listen(heardThere);
    here.tell();
    expect(heardThere).toHaveBeenCalledOnce();
    expect(heardHere).not.toHaveBeenCalled();
    expect(browser.posted).toEqual(['changed']);
    stop();
    here.tell();
    expect(heardThere).toHaveBeenCalledOnce();
  });

  it('says nothing before it listens, as while the site is being built', () => {
    const browser = channels();
    new TabNews(browser.open).tell();
    expect(browser.posted).toEqual([]);
  });
});
