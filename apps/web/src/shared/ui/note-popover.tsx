'use client';

import { Popover as Radix } from 'radix-ui';
import { type ReactNode, useId } from 'react';

import { ignoreHeldKey } from './held-key';

interface NotePopoverProps {
  /** Names the button. It has to hold the words the button shows. */
  readonly label: string;
  /** Names what opens. */
  readonly title: string;
  readonly text: string;
  /** What the button shows. */
  readonly children: ReactNode;
}

/**
 * A mark that explains itself when pressed. The explanation is drawn at the end of the page, so it is no part of the name
 * of what the mark stands in, such as a table's row header.
 */
export function NotePopover({ label, title, text, children }: Readonly<NotePopoverProps>) {
  const textId = useId();
  return (
    <Radix.Root>
      <Radix.Trigger
        aria-label={label}
        onKeyDownCapture={ignoreHeldKey}
        className="inline-flex cursor-pointer items-center rounded-full"
      >
        {children}
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          aria-label={title}
          aria-describedby={textId}
          onKeyDownCapture={ignoreHeldKey}
          className="z-20 w-72 max-w-[calc(100vw-1rem)] rounded-lg border border-zinc-700 bg-raised p-3 shadow-2xl"
        >
          <p id={textId} className="text-[13px] break-words text-zinc-200">
            {text}
          </p>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
