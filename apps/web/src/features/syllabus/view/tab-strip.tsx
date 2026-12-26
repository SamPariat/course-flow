import { Tabs as Radix } from 'radix-ui';

import { Glide } from '@/shared/ui/glide';

interface TabStripProps<Value extends string> {
  /** Names the list of tabs. */
  readonly label: string;
  readonly value: Value;
  readonly tabs: readonly { readonly value: Value; readonly label: string; readonly count?: number | undefined }[];
}

/** The old app's row of tabs. It goes inside Radix's `Tabs.Root`, which chooses and moves between them. */
export function TabStrip<Value extends string>({ label, value, tabs }: Readonly<TabStripProps<Value>>) {
  return (
    <Radix.List aria-label={label} className="relative -mb-px flex gap-0.5 overflow-x-auto border-b border-zinc-800">
      <Glide isLine className="bg-accent-500" />
      {tabs.map((tab) => (
        <Radix.Trigger
          key={tab.value}
          value={tab.value}
          data-on={tab.value === value ? '' : undefined}
          className={`flex h-9 shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium transition-colors max-md:h-11 ${
            tab.value === value
              ? 'border-transparent text-zinc-50'
              : 'border-transparent text-zinc-400 hover:border-zinc-600 hover:text-zinc-100'
          }`}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="num rounded-full bg-zinc-800 px-1.5 text-[12px] text-zinc-400">{tab.count}</span>
          )}
        </Radix.Trigger>
      ))}
    </Radix.List>
  );
}
