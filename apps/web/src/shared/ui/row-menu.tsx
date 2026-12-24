'use client';

import { Ellipsis } from 'lucide-react';
import { DropdownMenu as Radix } from 'radix-ui';
import { useRef } from 'react';

import { ignoreHeldKey } from './held-key';

export interface RowMenuItem {
  readonly label: string;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  onSelect(): void;
}

interface RowMenuProps {
  /** Names the button, so say whose actions these are. */
  readonly label: string;
  readonly items: readonly RowMenuItem[];
}

/** The less used actions of one card or row, behind one button. */
export function RowMenu({ label, items }: Readonly<RowMenuProps>) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const chosenRef = useRef<RowMenuItem>(null);
  return (
    <Radix.Root modal={false}>
      <Radix.Trigger
        ref={buttonRef}
        aria-label={label}
        title={label}
        onKeyDownCapture={ignoreHeldKey}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100 max-sm:h-11 max-sm:w-11"
      >
        <Ellipsis size={18} aria-hidden />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align="end"
          sideOffset={4}
          onKeyDownCapture={ignoreHeldKey}
          className="z-20 w-40 rounded-lg border border-zinc-700 bg-raised p-1 shadow-2xl"
          onCloseAutoFocus={(event) => {
            // The action runs once the menu is gone and its button has the focus again, so that a window the action opens
            // gives the focus back to that button.
            const chosen = chosenRef.current;
            if (chosen === null) return;
            chosenRef.current = null;
            event.preventDefault();
            buttonRef.current?.focus();
            chosen.onSelect();
          }}
        >
          {items.map((item) => (
            <Radix.Item
              key={item.label}
              disabled={item.disabled === true}
              onSelect={() => {
                chosenRef.current = item;
              }}
              className={`flex min-h-9 w-full cursor-pointer items-center rounded-md px-2.5 text-left text-[13px] data-[disabled]:opacity-40 data-[highlighted]:bg-white/[0.06] max-sm:min-h-11 ${item.danger === true ? 'text-bad' : 'text-zinc-200'}`}
            >
              {item.label}
            </Radix.Item>
          ))}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
