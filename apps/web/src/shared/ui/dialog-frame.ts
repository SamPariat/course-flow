/** The classes a window and the dimmed page behind it share. */
class DialogFrame {
  public readonly backdrop =
    'fixed inset-0 z-50 bg-[rgb(5_4_4/0.74)] [html:not([data-motion=off])_&]:data-[state=closed]:[animation:fade-in_0.18s_ease-in_reverse_both]!';

  // Opening is motion.css's rule for `dialog[open]`; closing fades the same way the page behind does.
  public readonly window =
    'fixed inset-0 z-50 m-auto h-fit w-[calc(100%-1.5rem)] max-h-[calc(100dvh-2rem)] overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-300 shadow-[0_24px_60px_rgb(0_0_0/0.65)] [html:not([data-motion=off])_&]:data-[state=closed]:[animation:fade-in_0.18s_ease-in_reverse_both]!';

  public readonly title = 'font-[family-name:var(--font-display)] text-[20px] leading-7 break-words text-zinc-100';

  public readonly footer =
    'flex flex-wrap items-center justify-end gap-2 border-t border-zinc-800 bg-zinc-900 px-4 py-2.5';
}

export const dialogFrame = new DialogFrame();
