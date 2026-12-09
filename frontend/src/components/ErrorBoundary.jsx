import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // Keep the console breadcrumb; the toast layer handles user-facing messaging.
    console.error('Unhandled UI error', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="shell">
          <div className="card error-card">
            <h1>Something went wrong</h1>
            <p className="muted">The page hit an unexpected error. Reload to try again.</p>
            <button type="button" onClick={this.handleReset}>
              Try again
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
