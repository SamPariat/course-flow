'use client';

import './index.css';

import { ErrorView } from '@/features/shell/view/error-view';
import { errorMessages } from '@/shared/i18n/error-words';
import { AppProviders } from '@/shared/providers/app-providers';
import { MessagesProvider } from '@/shared/providers/messages-provider';

interface GlobalErrorProps {
  readonly error: Error;
  reset(): void;
}

export default function GlobalError(props: Readonly<GlobalErrorProps>) {
  return (
    <html lang="en" className="dark">
      <body>
        <AppProviders>
          <MessagesProvider locale="en" messages={errorMessages}>
            <ErrorView
              error={props.error}
              retry={() => {
                props.reset();
              }}
            />
          </MessagesProvider>
        </AppProviders>
      </body>
    </html>
  );
}
