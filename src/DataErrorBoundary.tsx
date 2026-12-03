import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

export default class DataErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("Could not run or save the dashboard:", error, info); }
  render() {
    if (this.state.failed) return <main className="install-page"><section className="install-panel"><h1>Dashboard error</h1><p>The app could not read or save data. Changes may not have been saved. Check available disk space and restore an encrypted backup if needed.</p></section></main>;
    return this.props.children;
  }
}
