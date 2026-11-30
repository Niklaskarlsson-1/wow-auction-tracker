import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Changes on navigation, so the error resets on the next page. */
  resetKey: string;
}

/** Catches errors in a page so the rest of the app (the menu) keeps working. */
export class ErrorBoundary extends Component<Props, { error: Error | null; key: string }> {
  state = { error: null as Error | null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: { error: Error | null; key: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (this.state.error) {
      return (
        <section className="page narrow center">
          <h1>Something went wrong</h1>
          <p className="muted">This page could not be shown. Please reload.</p>
          <button className="button primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}
