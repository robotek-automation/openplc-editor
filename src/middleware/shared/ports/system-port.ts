/**
 * SystemPort — Abstracts application-level platform services.
 *
 * Editor adapter: Delegates to Electron APIs (electron-store, shell, app).
 * Web adapter:    Uses browser APIs (localStorage, window.open, navigator).
 *
 * ## Editor IPC methods replaced:
 *   - window.bridge.getSystemInfo()
 *   - window.bridge.getStoreValue()
 *   - window.bridge.setStoreValue()
 *   - window.bridge.openExternalLinkAccelerator()
 *   - window.bridge.log()
 *
 * ## Web equivalents:
 *   - navigator.userAgent / window.matchMedia for system info
 *   - localStorage for persistent key-value storage
 *   - window.open() for external links
 *   - console.log/error for logging
 */

import type { SystemInfo } from './types'

export interface SystemPort {
  /** Get platform info (OS, architecture, dark mode preference, window state). */
  getSystemInfo(): Promise<SystemInfo>

  /**
   * Get a persistent key-value store value.
   * Editor: reads from electron-store.
   * Web: reads from localStorage.
   */
  getStoreValue(key: string): Promise<unknown>

  /**
   * Set a persistent key-value store value.
   * Editor: writes to electron-store.
   * Web: writes to localStorage.
   */
  setStoreValue(key: string, value: string): void

  /**
   * Open an external URL in the default browser.
   * Editor: uses shell.openExternal().
   * Web: uses window.open().
   */
  openExternalLink(url: string): Promise<{ success: boolean }>

  /**
   * Log a message (for diagnostics, not UI console).
   * Editor: logs via main process logger.
   * Web: logs via console or remote logging service.
   */
  log(level: 'info' | 'error', message: string): void

  /**
   * The application password asked at start (RoboPLC Suite), not a board's. Optional: a platform
   * without one leaves them out and nothing is asked.
   * Editor: the main process keeps only its hash (suite-lock.ts).
   */
  appLockStatus?(): Promise<{ required: boolean; unlocked: boolean }>
  appUnlock?(password: string): Promise<{ success: boolean; error?: string }>
  appChangePassword?(current: string, next: string): Promise<{ success: boolean; error?: string }>
}
