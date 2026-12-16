"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface AgentErrorBoundaryProps {
  children: ReactNode;
}

interface AgentErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Isolates rendering failures inside the AI QR Agent workspace so an unexpected
 * AI payload never takes down the rest of the FastCC QR application.
 */
export class AgentErrorBoundary extends Component<
  AgentErrorBoundaryProps,
  AgentErrorBoundaryState
> {
  state: AgentErrorBoundaryState = {
    hasError: false,
    errorMessage: "",
  };

  static getDerivedStateFromError(error: Error): AgentErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error?.message || "Unexpected rendering error in AI QR Agent.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[AgentErrorBoundary]", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-border bg-surface p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h1 className="text-lg font-semibold text-foreground">
                AI QR Agent encountered a display error
              </h1>
              <p className="mt-1 text-sm text-muted">
                Your saved QR codes and Dashboard are completely safe. You can
                reset the agent workspace or continue manually from the
                Dashboard.
              </p>
              {this.state.errorMessage && (
                <p className="mt-3 rounded-md bg-canvas-muted px-3 py-2 font-mono text-xs text-muted">
                  {this.state.errorMessage}
                </p>
              )}
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex items-center gap-2 rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background transition hover:opacity-90"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Agent Workspace
                </button>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-canvas-muted"
                >
                  Go to Dashboard
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }
}
