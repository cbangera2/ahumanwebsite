"use client";
import { Component, type ReactNode } from "react";

/** Without this, a browser that has WebGL turned off loses the whole page, not just the 3D. */
export default class SceneBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
