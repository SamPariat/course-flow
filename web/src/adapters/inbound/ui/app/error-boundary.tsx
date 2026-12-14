import { Component, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "../design-system/button";
import { EmptyState } from "../design-system/empty-state";

/** Props for `ErrorBoundary`. */
export interface IErrorBoundaryProps {
  /** The part of the app to guard. */
  readonly children: ReactNode;
}

/** State of `ErrorBoundary`. */
export interface IErrorBoundaryState {
  /** Whether a child threw while rendering. */
  readonly failed: boolean;
}

/** Props for `ErrorFallback`. */
interface IErrorFallbackProps {
  readonly onRetry: () => void;
}

/**
 * What the student sees when a screen fails to render.
 *
 * @param props - The retry handler.
 * @returns The fallback.
 */
function ErrorFallback(props: IErrorFallbackProps): JSX.Element {
  const { t } = useTranslation();
  return (
    <div role="alert">
      <EmptyState
        title={t("errors.title")}
        description={t("errors.description")}
        action={
          <Button variant="primary" onClick={props.onRetry}>
            {t("errors.retry")}
          </Button>
        }
      />
    </div>
  );
}

/** Catches rendering errors below it and shows a translated fallback. React needs a class. */
export class ErrorBoundary extends Component<IErrorBoundaryProps, IErrorBoundaryState> {
  public override state: IErrorBoundaryState = { failed: false };

  /**
   * Marks the boundary as failed when a child throws.
   *
   * @returns The failed state.
   */
  public static getDerivedStateFromError(): IErrorBoundaryState {
    return { failed: true };
  }

  /**
   * Renders the children, or the fallback after a failure.
   *
   * @returns The children or the fallback.
   */
  public override render(): ReactNode {
    if (this.state.failed) {
      return (
        <ErrorFallback
          onRetry={(): void => {
            this.setState({ failed: false });
          }}
        />
      );
    }
    return this.props.children;
  }
}
