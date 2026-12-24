'use client';

import { ErrorView } from '@/features/shell/view/error-view';

interface ErrorPageProps {
  readonly error: Error;
  reset(): void;
}

export default function ErrorPage(props: Readonly<ErrorPageProps>) {
  return (
    <ErrorView
      error={props.error}
      retry={() => {
        props.reset();
      }}
    />
  );
}
