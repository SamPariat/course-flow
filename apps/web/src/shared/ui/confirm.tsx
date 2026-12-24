'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AlertDialog as Radix } from 'radix-ui';
import { createContext, type ReactNode, use, useCallback, useRef, useState } from 'react';

import { Button, IconButton } from './button';
import { dialogFrame } from './dialog-frame';
import { ignoreHeldKey } from './held-key';
import { useReturnFocus } from './use-return-focus';

export interface ConfirmOptions {
  readonly title: string;
  readonly message?: ReactNode;
  readonly confirmLabel?: string;
  readonly danger?: boolean;
}

type ConfirmFunction = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFunction>(() => {
  throw new Error('useConfirm needs a ConfirmProvider above it');
});

/** In-app replacement for window.confirm. */
export function ConfirmProvider({ children }: { readonly children: ReactNode }) {
  const t = useTranslations('ui');
  const focus = useReturnFocus();
  // What was asked stays while the window fades out.
  const [asked, setAsked] = useState<ConfirmOptions>({ title: '' });
  const [open, setOpen] = useState(false);
  const answerRef = useRef<(isYes: boolean) => void>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const shouldGoOn = useCallback<ConfirmFunction>(async (options) => {
    setAsked(options);
    setOpen(true);
    return new Promise((resolve) => {
      answerRef.current = resolve;
    });
  }, []);

  const close = (isYes: boolean) => {
    answerRef.current?.(isYes);
    answerRef.current = null;
    setOpen(false);
  };

  return (
    <ConfirmContext value={shouldGoOn}>
      {children}
      <Radix.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) close(false);
        }}
      >
        <Radix.Portal>
          {/* Radix keeps a question open on a click beside it. The old window closed, which answers no. The keyboard has
              Escape. */}
          <Radix.Overlay
            className={dialogFrame.backdrop}
            onClick={() => {
              close(false);
            }}
          />
          <Radix.Content
            asChild
            aria-describedby={undefined}
            onCloseAutoFocus={focus.restore}
            onKeyDownCapture={ignoreHeldKey}
            onOpenAutoFocus={(event) => {
              focus.remember();
              // The old app puts you on the answer that goes on.
              event.preventDefault();
              confirmRef.current?.focus();
            }}
          >
            <dialog open className={`${dialogFrame.window} max-w-md`}>
              <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
                <div className="flex items-start gap-3 border-b border-zinc-800 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Radix.Title className={dialogFrame.title}>{asked.title}</Radix.Title>
                  </div>
                  <IconButton
                    label={t('close')}
                    size="sm"
                    onClick={() => {
                      close(false);
                    }}
                  >
                    <X size={15} />
                  </IconButton>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 break-words">
                  <div className="text-[13.5px] text-zinc-300">{asked.message}</div>
                </div>
                <div className={dialogFrame.footer}>
                  <Radix.Cancel asChild>
                    <Button>{t('cancel')}</Button>
                  </Radix.Cancel>
                  <Button
                    ref={confirmRef}
                    variant={asked.danger === true ? 'danger' : 'primary'}
                    onClick={() => {
                      close(true);
                    }}
                  >
                    {asked.confirmLabel ?? t('confirm')}
                  </Button>
                </div>
              </div>
            </dialog>
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </ConfirmContext>
  );
}

export function useConfirm(): ConfirmFunction {
  return use(ConfirmContext);
}
