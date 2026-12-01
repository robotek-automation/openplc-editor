import { ReactNode, useEffect, useState } from 'react'

import { useAccelerator, useRuntime, useSystem } from '../../../../middleware/shared/providers'
import {
  onOpenSettingsRequest,
  setAutoRelogin,
  setClearConsoleOnBuild,
  setConfirmOnlineChange,
  setDevMode,
  setVerbose,
  useAutoRelogin,
  useClearConsoleOnBuild,
  useConfirmOnlineChange,
  useDevMode,
  useVerbose,
} from '../../../services/editor-settings'
import { LIVE_PERIOD_MAX, LIVE_PERIOD_MIN, setLivePeriod, useLivePeriod } from '../../../services/live-values'
import { Modal, ModalContent, ModalTitle } from '../../_molecules/modal'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className='flex flex-col gap-3'>
    <span className='text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400'>
      {title}
    </span>
    {children}
  </div>
)

const Toggle = ({
  label,
  help,
  checked,
  onChange,
}: {
  label: string
  help: string
  checked: boolean
  onChange: (value: boolean) => void
}) => (
  <label className='flex cursor-pointer items-start gap-3 text-sm text-neutral-850 dark:text-neutral-200'>
    <input type='checkbox' className='mt-1' checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>
      <span className='font-medium'>{label}</span>
      <span className='mt-1 block text-xs text-neutral-600 dark:text-neutral-400'>{help}</span>
    </span>
  </label>
)

/**
 * File > Settings: the editor's own settings, kept per user (not in the project).
 *
 * Online: the live values' read period (it was in the floating bar), and whether a build while
 * logged in asks before its online change. Console: verbose build output, a fresh console per
 * build. Connection: dev mode (the board password kept, encrypted for this Windows user).
 */
/** The application password (asked at start): the current one, then the new one twice. */
const AppPasswordSection = () => {
  const system = useSystem()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  if (!system.appChangePassword) return null
  const field = 'h-7 w-full rounded border border-neutral-300 bg-transparent px-2 text-sm dark:border-neutral-700'
  const change = async () => {
    if (!current || !next || !system.appChangePassword) return
    if (next !== again) {
      setMessage({ ok: false, text: 'The new passwords differ' })
      return
    }
    const r = await system.appChangePassword(current, next).catch(() => ({ success: false, error: 'No answer' }))
    if (r.success) {
      setCurrent('')
      setNext('')
      setAgain('')
    }
    setMessage(r.success ? { ok: true, text: 'Password changed' } : { ok: false, text: r.error || 'Not changed' })
  }
  return (
    <Section title='Suite password'>
      <span className='text-xs text-neutral-600 dark:text-neutral-400'>
        Asked when the Suite opens. Not the board password: that one is typed to connect.
      </span>
      <input
        type='password'
        autoComplete='off'
        aria-label='Current password'
        placeholder='Current password'
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        className={field}
      />
      <input
        type='password'
        autoComplete='off'
        aria-label='New password'
        placeholder='New password (6 characters or more)'
        value={next}
        onChange={(e) => setNext(e.target.value)}
        className={field}
      />
      <input
        type='password'
        autoComplete='off'
        aria-label='New password again'
        placeholder='New password again'
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        className={field}
      />
      <div className='flex items-center gap-3'>
        <button
          type='button'
          onClick={() => void change()}
          disabled={!current || !next}
          className='h-7 rounded-md bg-brand px-3 text-xs font-medium text-white hover:bg-brand-medium-dark disabled:opacity-50'
        >
          Change password
        </button>
        {message && (
          <span
            className={
              message.ok ? 'text-xs text-green-600 dark:text-green-400' : 'text-xs text-red-600 dark:text-red-400'
            }
          >
            {message.text}
          </span>
        )}
      </div>
    </Section>
  )
}

const SettingsModal = () => {
  const accelerator = useAccelerator()
  const runtime = useRuntime()
  const devMode = useDevMode()
  const verbose = useVerbose()
  const confirmOnline = useConfirmOnlineChange()
  const clearOnBuild = useClearConsoleOnBuild()
  const autoRelogin = useAutoRelogin()
  const livePeriod = useLivePeriod()
  const [periodText, setPeriodText] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => onOpenSettingsRequest(() => setOpen(true)), [])
  // Ctrl+, also where the native menu (and its accelerator) is hidden.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (!accelerator.onOpenSettings) return
    return accelerator.onOpenSettings(() => setOpen(true))
  }, [accelerator])

  const commitPeriod = (text: string) => {
    setLivePeriod(text)
    setPeriodText(null)
  }

  return (
    <Modal open={open} onOpenChange={setOpen}>
      {/* Fits any window: never taller or wider than the screen, the settings scroll inside. */}
      <ModalContent className='flex h-fit max-h-[90vh] w-[500px] max-w-[95vw] select-none flex-col gap-5 overflow-y-auto rounded-lg p-6'>
        <ModalTitle className='text-xl font-semibold'>Settings</ModalTitle>

        <Section title='Online'>
          <label className='flex items-start gap-3 text-sm text-neutral-850 dark:text-neutral-200'>
            <input
              type='number'
              aria-label='Live values period in seconds'
              min={LIVE_PERIOD_MIN}
              max={LIVE_PERIOD_MAX}
              step={0.1}
              value={periodText ?? livePeriod.toFixed(1)}
              onChange={(e) => setPeriodText(e.target.value)}
              onBlur={(e) => commitPeriod(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitPeriod((e.target as HTMLInputElement).value)
              }}
              className='h-7 w-16 rounded border border-neutral-300 bg-transparent px-1 text-sm dark:border-neutral-700'
            />
            <span>
              <span className='font-medium'>Live values update period (s)</span>
              <span className='mt-1 block text-xs text-neutral-600 dark:text-neutral-400'>
                How often the values in the code are read while logged in, {LIVE_PERIOD_MIN} to {LIVE_PERIOD_MAX} s; 1.0
                by default. A shorter period loads the PLC&apos;s debug channel more.
              </span>
            </span>
          </label>
          <Toggle
            label='Ask before an online change'
            help='Logged in, the build menu does an online change only. On, it asks first: OK, Cancel or Go offline.'
            checked={confirmOnline}
            onChange={setConfirmOnlineChange}
          />
          <Toggle
            label='Log in again when the PLC is back'
            help='When the PLC goes off while logged in (stopped, restarted, the board not answering), the editor logs out and says so. On, it logs in again by itself once the PLC runs again -- the same program only; otherwise it tells you and leaves it to you. On by default.'
            checked={autoRelogin}
            onChange={setAutoRelogin}
          />
        </Section>

        <Section title='Console'>
          <Toggle
            label='Verbose'
            help='Show every detail of a build: each compiler command, plugin states, tool checks. Off by default: the console shows the steps, warnings and errors.'
            checked={verbose}
            onChange={setVerbose}
          />
          <Toggle
            label='Clear the console at each build'
            help='Each build starts with an empty console.'
            checked={clearOnBuild}
            onChange={setClearConsoleOnBuild}
          />
        </Section>

        <Section title='Connection'>
          <Toggle
            label='Dev mode'
            help='Keep the board password of the last connection (encrypted for this Windows user) and use it again when you Connect or Log in, without asking. Off by default; switching it off deletes every kept password. Leave it off on a PC that other people use.'
            checked={devMode}
            onChange={(value) => setDevMode(value, () => runtime.forgetBoardPasswords?.())}
          />
        </Section>

        <AppPasswordSection />

        <div className='flex justify-end'>
          <button
            type='button'
            onClick={() => setOpen(false)}
            className='h-8 rounded-md bg-brand px-4 text-sm font-medium text-white hover:bg-brand-medium-dark'
          >
            Close
          </button>
        </div>
      </ModalContent>
    </Modal>
  )
}

export { SettingsModal }
