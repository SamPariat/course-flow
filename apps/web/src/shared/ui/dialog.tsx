'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dialog as Radix } from 'radix-ui';
import type { ReactNode } from 'react';

import { IconButton } from './button';
import { dialogFrame } from './dialog-frame';
import { useReturnFocus } from './use-return-focus';

interface DialogProps {
  readonly open: boolean;
  onClose(): void;
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly size?: 'sm' | 'md' | 'lg' | 'xl';
  /** For while closing would do nothing, so that the button does not look as if it would. */
  readonly isCloseDisabled?: boolean;
}

const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

export function Dialog(props: Readonly<DialogProps>) {
  const { open, title, description, children, footer, size = 'md', isCloseDisabled = false } = props;
  const t = useTranslations('ui');
  const focus = useReturnFocus();
  // Without a description Radix has to be told not to point at one.
  const undescribed = description === undefined ? { 'aria-describedby': undefined } : {};
  return (
    <Radix.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
    >
      <Radix.Portal>
        <Radix.Overlay className={dialogFrame.backdrop} />
        <Radix.Content asChild onOpenAutoFocus={focus.remember} onCloseAutoFocus={focus.restore} {...undescribed}>
          <dialog open className={`${dialogFrame.window} ${widths[size]}`}>
            <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
              <div className="flex items-start gap-3 border-b border-zinc-800 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <Radix.Title className={dialogFrame.title}>{title}</Radix.Title>
                  {description !== undefined && (
                    <Radix.Description asChild>
                      <div className="mt-0.5 text-[12.5px] text-zinc-400">{description}</div>
                    </Radix.Description>
                  )}
                </div>
                <Radix.Close asChild>
                  <IconButton label={t('close')} size="sm" disabled={isCloseDisabled}>
                    <X size={15} />
                  </IconButton>
                </Radix.Close>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 break-words">{children}</div>
              {footer !== undefined && <div className={dialogFrame.footer}>{footer}</div>}
            </div>
          </dialog>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
