/**
 * Editor SystemPort adapter — delegates to Electron IPC bridge.
 *
 * Uses window.bridge methods to communicate with the main process
 * for system info, persistent storage (electron-store), external
 * links (shell.openExternal), and logging.
 *
 * IPC channels used:
 *   - system:get-system-info  (invoke)
 *   - app:store-get           (invoke)
 *   - app:store-set           (send)
 *   - open-external-link      (invoke)
 *   - util:log                (send)
 *   - app-lock:status / app-lock:unlock / app-lock:change (invoke)
 */

import type { SystemPort } from '../../shared/ports/system-port'
import type { SystemInfo } from '../../shared/ports/types'

export function createEditorSystemAdapter(): SystemPort {
  return {
    getSystemInfo(): Promise<SystemInfo> {
      return window.bridge.getSystemInfo()
    },

    getStoreValue(key: string): Promise<unknown> {
      return window.bridge.getStoreValue(key)
    },

    setStoreValue(key: string, value: string): void {
      window.bridge.setStoreValue(key, value)
    },

    openExternalLink(url: string): Promise<{ success: boolean }> {
      return window.bridge.openExternalLinkAccelerator(url)
    },

    log(level: 'info' | 'error', message: string): void {
      window.bridge.log(level, message)
    },

    appLockStatus() {
      return window.bridge.appLockStatus()
    },

    appUnlock(password: string) {
      return window.bridge.appUnlock(password)
    },

    appChangePassword(current: string, next: string) {
      return window.bridge.appChangePassword(current, next)
    },
  }
}
