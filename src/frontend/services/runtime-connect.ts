/**
 * Connect to the runtime -- one path for the board settings' Connect button and for Login while
 * not connected (which asks for the board password and connects instead of refusing).
 *
 *   1. The board password (MCM20.1): the one typed, or in dev mode the one kept for this IP.
 *   2. The runtime's users and version: a version that does not fit the board is refused; an
 *      older runtime without a version asks before going on.
 *   3. The Suite's own login when the launcher handed one over, else the login dialog (whose
 *      outcome this waits for), or the create-user dialog on a runtime without users.
 *   4. A password typed for a successful connection is kept for the next one, and the board's
 *      address is written into the project, so the next start connects to the same board with it.
 */
import type { ProjectPort } from '../../middleware/shared/ports/project-port'
import type { RuntimePort } from '../../middleware/shared/ports/runtime-port'
import { openPLCStoreBase } from '../store'
import { validateRuntimeVersion } from '../utils/device'

export type ConnectResult = { ok: true } | { ok: false; reason: string }

const ask = (title: string, message: string, buttons: string[], type = 'warning'): Promise<number> =>
  new Promise((resolve) => {
    openPLCStoreBase.getState().modalActions.openModal('debugger-message', {
      type,
      title,
      message,
      buttons,
      onResponse: (i: number) => resolve(i),
    })
  })

/** Wait for the login dialog: connected, or closed without connecting. */
const waitForLogin = (): Promise<boolean> =>
  new Promise((resolve) => {
    const unsubscribe = openPLCStoreBase.subscribe((state) => {
      if (state.runtimeConnection.connectionStatus === 'connected') {
        unsubscribe()
        resolve(true)
      } else if (!state.modals['runtime-login']?.open) {
        unsubscribe()
        resolve(false)
      }
    })
  })

export function needsBoardPassword(deviceBoard: string | undefined): boolean {
  return (deviceBoard || '').startsWith('MCM20.1')
}

export async function connectToRuntime(
  runtime: RuntimePort,
  req: { boardPassword?: string; project?: ProjectPort } = {},
): Promise<ConnectResult> {
  const state = openPLCStoreBase.getState()
  const { deviceActions, modalActions } = state
  const { runtimeIpAddress: ip, deviceBoard } = state.deviceDefinitions.configuration
  if (!ip) return { ok: false, reason: 'no IP address set for the board' }

  if (needsBoardPassword(deviceBoard)) {
    if (req.boardPassword) {
      const r = await runtime.setBoardPassword(req.boardPassword)
      if (!r.success) {
        deviceActions.setRuntimeConnectionStatus('error')
        return { ok: false, reason: r.error ?? 'the board password was not taken' }
      }
    } else if (!(await runtime.hasBoardPassword())) {
      // the password kept for this board, else the board default (main process)
      const kept = await runtime.useRememberedBoardPassword?.(ip)
      if (!kept) return { ok: false, reason: "enter the board's password" }
    }
  }

  deviceActions.setRuntimeConnectionStatus('connecting')
  let info: Awaited<ReturnType<RuntimePort['getUsersInfo']>>
  try {
    info = await runtime.getUsersInfo()
  } catch {
    deviceActions.setRuntimeConnectionStatus('error')
    return { ok: false, reason: `the runtime at ${ip} does not answer` }
  }
  if (info.error) {
    deviceActions.setRuntimeConnectionStatus('error')
    return { ok: false, reason: String(info.error) }
  }

  const version = validateRuntimeVersion(deviceBoard, info.runtimeVersion)
  if (version.status === 'mismatch') {
    deviceActions.setRuntimeConnectionStatus('error')
    await ask('Runtime Version Mismatch', version.message || 'Unknown version mismatch error', ['OK'], 'error')
    return { ok: false, reason: 'the runtime version does not fit this board' }
  }
  if (version.status === 'missing') {
    const choice = await ask('Older Runtime Detected', version.message || 'Could not detect runtime version.', [
      'Continue Anyway',
      'Cancel',
    ])
    if (choice !== 0) {
      deviceActions.setRuntimeConnectionStatus('disconnected')
      return { ok: false, reason: 'cancelled' }
    }
  }

  let connected = false
  if (info.hasUsers) {
    const suite = runtime.loginWithSuiteAccount ? await runtime.loginWithSuiteAccount() : null
    if (suite?.success && suite.accessToken) {
      deviceActions.setRuntimeJwtToken(suite.accessToken)
      deviceActions.setRuntimeConnectionStatus('connected')
      connected = true
    } else {
      modalActions.openModal('runtime-login', null)
      connected = await waitForLogin()
    }
  } else {
    modalActions.openModal('runtime-create-user', null)
    deviceActions.setRuntimeConnectionStatus('disconnected')
    return { ok: false, reason: 'the runtime has no user yet: create one, then connect again' }
  }
  if (!connected) return { ok: false, reason: 'not logged in to the runtime' }

  // The board must take the password now, not at the first upload's deploy step.
  const checked = await checkBoardPassword(runtime)
  if (!checked.ok) {
    deviceActions.setRuntimeConnectionStatus('error')
    return checked
  }

  // a password typed for this board is kept for good (encrypted for this Windows user, never shown)
  if (req.boardPassword) void runtime.rememberBoardPassword?.(ip)
  if (req.project) await keepBoardAddress(req.project, ip)
  return { ok: true }
}

/**
 * The address of a board that connected goes into the project (devices/configuration.json) at
 * once: without it the next start has no address, so neither the board nor the password kept for
 * it is found. Only that field changes on disk; other unsaved board settings stay unsaved.
 */
export async function keepBoardAddress(project: ProjectPort, ip: string): Promise<void> {
  const projectPath = openPLCStoreBase.getState().project.meta.path
  if (!projectPath || !ip) return
  const file = `${projectPath}/devices/configuration.json`.replace(/\/+/g, '/')
  try {
    const r = await project.readFileContent(file)
    const onDisk: Record<string, unknown> =
      r.success && r.content
        ? (JSON.parse(r.content) as Record<string, unknown>)
        : {
            ...openPLCStoreBase.getState().deviceDefinitions.configuration,
          }
    if (onDisk.runtimeIpAddress === ip) return
    onDisk.runtimeIpAddress = ip
    await project.saveFile(file, JSON.stringify(onDisk, null, 2))
  } catch {
    // a project that cannot be written (read-only folder): the address is typed again next time
  }
}

/**
 * Does the board take the password this connection holds? Asked at Connect, at Login and before
 * an upload or online change: a wrong password is said at once (and forgotten, so the next attempt
 * asks for it), instead of an upload compiling and then failing -- again and again -- at its
 * deploy step. Boards without a password, and an appliance that cannot check, pass.
 */
export async function checkBoardPassword(runtime: RuntimePort): Promise<ConnectResult> {
  const { runtimeIpAddress: ip, deviceBoard } = openPLCStoreBase.getState().deviceDefinitions.configuration
  if (!ip || !needsBoardPassword(deviceBoard) || !runtime.checkBoardPassword) return { ok: true }
  const r = await runtime.checkBoardPassword(ip)
  // Only a refusal stops here. A board that does not answer is said where it matters, by the
  // step that needs it (the upload's deploy, the Start), as before.
  if (r.success || !/refused/i.test(r.error ?? '')) return { ok: true }
  await runtime.setBoardPassword('')
  void runtime.forgetBoardPasswords?.(ip) // this board's kept one only: it changed
  const reason =
    "the board refused the board password: enter the board's root password again (board settings, under IP Address)"
  await ask(
    'Board password',
    "The board refused the board password. Enter the board's root password again in the board settings (under IP Address) and connect again.",
    ['OK'],
    'error',
  )
  return { ok: false, reason }
}
