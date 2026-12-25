import type { Route } from 'next';
import Link from 'next/link';

interface SectionTabsProps {
  /** Names the navigation. */
  readonly label: string;
  /** The address of the page being read. */
  readonly current: string;
  readonly tabs: readonly {
    readonly href: Route;
    readonly label: string;
    /** What needs a look there, for a tab that may be hidden. A dot shows it, and these words are read out. */
    readonly mark?: string | undefined;
  }[];
  /** The tabs are parts of one page: what was typed in one is still there on coming back. */
  readonly isOnePage?: boolean;
}

/** Two or three pages of one section, as tabs under its title. Links, so Back and new tabs work. */
export function SectionTabs({ label, current, tabs, isOnePage = false }: Readonly<SectionTabsProps>) {
  return (
    <nav aria-label={label} className="-mt-1 mb-4 flex flex-wrap gap-0.5 border-b border-zinc-800">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          data-stays={isOnePage ? '' : undefined}
          aria-current={tab.href === current ? 'page' : undefined}
          data-on={tab.href === current ? '' : undefined}
          className={`flex h-9 items-center border-b-2 px-3 text-[13px] font-medium transition-colors max-md:h-11 ${
            tab.href === current
              ? 'border-accent-400 text-zinc-50'
              : 'border-transparent text-zinc-400 hover:border-zinc-600 hover:text-zinc-100'
          }`}
        >
          {tab.label}
          {tab.mark !== undefined && (
            <>
              <span aria-hidden className="ml-1.5 size-2 rounded-full bg-amber-300 forced-colors:bg-[CanvasText]" />
              <span className="sr-only"> ({tab.mark})</span>
            </>
          )}
        </Link>
      ))}
    </nav>
  );
}
