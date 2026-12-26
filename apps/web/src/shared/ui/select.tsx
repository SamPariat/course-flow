'use client';

import { Check } from 'lucide-react';
import { Select as Radix } from 'radix-ui';
import type { ComponentProps } from 'react';

interface SelectOption {
  /** Never empty: that is how "nothing chosen" is written. */
  readonly value: string;
  readonly label: string;
}

interface SelectProps extends Omit<ComponentProps<'button'>, 'children' | 'onChange' | 'value'> {
  /** Empty while nothing is chosen. */
  readonly value: string;
  readonly options: readonly SelectOption[];
  onChange(value: string): void;
  /** Shown while nothing is chosen. */
  readonly placeholder?: string;
  /** The options are people's or places' names, which a browser must not translate. */
  readonly isContent?: boolean;
  /** As wide as the longest option, as the browser's own list is when nothing gives it a width. */
  readonly isSizedToOptions?: boolean;
  /**
   * `small`: for a list inside a row. It is as wide as its longest option and takes its height, border, padding and
   * colours from `className`, as the browser's own list did.
   */
  readonly look?: 'field' | 'small';
}

/** As far from the right border as the text is from the left one. In the old app it touched the border. */
function Chevron({ isSmall }: Readonly<{ isSmall: boolean }>) {
  return (
    <svg
      aria-hidden
      width={isSmall ? 9 : 12}
      height={isSmall ? 6 : 8}
      viewBox="0 0 12 8"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={`absolute top-1/2 -translate-y-1/2 ${isSmall ? 'right-1' : 'right-2.5'}`}
    >
      <path d="M2 2 6 6 10 2" />
    </svg>
  );
}

/** One of many, from a list that drops down. */
export function Select({
  value,
  options,
  onChange,
  placeholder = '',
  isContent = false,
  isSizedToOptions = false,
  look = 'field',
  className = '',
  disabled,
  name,
  ...rest
}: Readonly<SelectProps>) {
  const translate = isContent ? 'no' : undefined;
  const shown = options.find((option) => option.value === value)?.label;
  const isSmall = look === 'small';
  const box = isSmall ? 'inline-flex' : 'field flex h-9 pr-7 pl-2.5';
  // The browser's own list rounds its longest option up to whole pixels before adding its room, and letters are
  // smoothed differently in a box that is a fraction narrower. A browser without `calc-size` ignores the width. The
  // extra 0.4px keeps the small one within 0.2px of the old one.
  const asWide = 'mr-3 w-[calc-size(max-content,round(up,size,1px))]';
  const fieldRoom = isSizedToOptions ? asWide : 'mr-[12.4px]';
  const room = isSmall ? 'mr-[12.8px]' : fieldRoom;
  const list = (
    <Radix.Root
      value={value}
      disabled={disabled === true}
      {...(name !== undefined && { name })}
      onValueChange={(next) => {
        // Inside a form Radix can report an empty choice by itself, before its list is known.
        if (next !== '') onChange(next);
      }}
    >
      {/* The browser keeps 4px before a list's text and room after it for the chevron, inside the padding. They are
          margins of the text here, not padding of the button, so that a list sharing a row is given the same width. */}
      <Radix.Trigger
        className={`${box} relative cursor-default items-center py-0 text-left leading-[normal] ${className}`}
        {...rest}
        translate={isContent ? 'yes' : undefined}
      >
        <span
          className={`${room} ml-1 grid min-w-0 grid-cols-[minmax(0,1fr)] overflow-hidden`}
          translate={shown === undefined ? undefined : translate}
        >
          {(isSizedToOptions || isSmall) &&
            [placeholder, ...options.map((option) => option.label)].map((label) => (
              // Drawn by the stylesheet, so that the button's text is only what was chosen.
              <span
                key={label}
                aria-hidden
                data-label={label}
                className="invisible whitespace-nowrap [grid-area:1/1] before:content-[attr(data-label)]"
              />
            ))}
          <span className="truncate [grid-area:1/1]">
            <Radix.Value placeholder={placeholder}>{shown}</Radix.Value>
          </span>
        </span>
        <Chevron isSmall={isSmall} />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          aria-label={rest['aria-label']}
          className="z-50 max-h-[min(20rem,var(--radix-select-content-available-height))] max-w-[calc(100vw-16px)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-zinc-700 bg-raised shadow-2xl"
        >
          <Radix.Viewport className="p-1">
            {options.map((option) => (
              <Radix.Item
                key={option.value}
                value={option.value}
                translate={translate}
                className="relative flex min-h-9 w-full cursor-pointer items-center rounded-md pr-8 pl-2.5 text-[13px] [overflow-wrap:anywhere] text-zinc-200 select-none data-[highlighted]:bg-white/[0.06] max-sm:min-h-11"
              >
                <Radix.ItemText>{option.label}</Radix.ItemText>
                <Radix.ItemIndicator className="absolute right-2.5">
                  <Check size={14} aria-hidden />
                </Radix.ItemIndicator>
              </Radix.Item>
            ))}
          </Radix.Viewport>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
  // Inside a form Radix keeps a hidden native list beside the button, whose options can only be marked from around it.
  return isContent ? (
    <span className="contents" translate="no">
      {list}
    </span>
  ) : (
    list
  );
}
