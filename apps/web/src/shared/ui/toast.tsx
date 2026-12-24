'use client';

import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Toast as Radix } from 'radix-ui';
import { createContext, type ReactNode, use, useCallback, useRef, useState } from 'react';

import { motion } from './motion';

type Tone = 'success' | 'error' | 'info';

export interface ToastAction {
  readonly label: string;
  run(): void;
}

interface Message {
  readonly id: number;
  readonly text: string;
  readonly tone: Tone;
  readonly action: ToastAction | undefined;
  readonly leaving: boolean;
}

/** With an action (such as Undo) the message stays longer, so there is time to press it. */
interface ToastOptions {
  readonly tone?: Tone;
  readonly action?: ToastAction;
}

type ToastFunction = (text: string, options?: ToastOptions) => void;

const ToastContext = createContext<ToastFunction>(() => {
  throw new Error('useToast needs a ToastProvider above it');
});

const SHOWN_MS = 3200;
const SHOWN_WITH_ACTION_MS = 12_000;
const LEAVING_MS = 190;

const icons = {
  success: <CheckCircle2 size={16} className="shrink-0 text-ok" />,
  error: <AlertTriangle size={16} className="shrink-0 text-bad" />,
  info: <Info size={16} className="shrink-0 text-accent-400" />,
};

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const t = useTranslations('ui');
  const [messages, setMessages] = useState<readonly Message[]>([]);
  const lastRef = useRef(0);

  // It glides away before it is gone.
  const drop = useCallback((id: number) => {
    setMessages((all) => all.map((message) => (message.id === id ? { ...message, leaving: true } : message)));
    setTimeout(
      () => {
        setMessages((all) => all.filter((message) => message.id !== id));
      },
      motion.level() === 'off' ? 0 : LEAVING_MS,
    );
  }, []);

  const push = useCallback<ToastFunction>((text, { tone = 'success', action } = {}) => {
    lastRef.current += 1;
    const message = { id: lastRef.current, text, tone, action, leaving: false };
    setMessages((all) => [...all.slice(-2), message]);
  }, []);

  return (
    <ToastContext value={push}>
      <Radix.Provider label={t('notification')}>
        {children}
        {messages.map(({ id, text, tone, action, leaving }) => (
          <Radix.Root
            key={id}
            open
            duration={action === undefined ? SHOWN_MS : SHOWN_WITH_ACTION_MS}
            onOpenChange={(open) => {
              if (!open) drop(id);
            }}

            className={`${leaving ? 'toast-out' : 'toast-in pointer-events-auto'} flex max-w-md items-center gap-2 rounded-full border border-zinc-700 bg-raised px-4 py-2 text-[13px] text-zinc-100 shadow-[0_10px_30px_rgb(0_0_0/0.55)]`}
          >
            {icons[tone]}
            <Radix.Title>{text}</Radix.Title>
            {action !== undefined && (
              <Radix.Action
                altText={action.label}
                className="-my-1 -mr-2 ml-1 min-h-8 rounded-full px-3 font-semibold text-accent-300 hover:bg-white/[0.06] hover:text-zinc-50 max-md:min-h-11"
                onClick={() => {
                  action.run();
                }}
              >
                {action.label}
              </Radix.Action>
            )}
          </Radix.Root>
        ))}
        <Radix.Viewport
          label={t('notifications', { hotkey: '{hotkey}' })}
          className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6"
        />
      </Radix.Provider>
    </ToastContext>
  );
}

export function useToast(): ToastFunction {
  return use(ToastContext);
}
