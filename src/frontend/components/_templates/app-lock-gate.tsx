import { useSystem } from '@root/middleware/shared/providers'
import { FormEvent, ReactNode, useEffect, useState } from 'react'

/**
 * THE APPLICATION PASSWORD, asked before anything else when the application opens (SystemPort
 * appLockStatus / appUnlock). A platform without one, or with none set, goes straight in. The
 * password is typed, never shown; it is changed in Settings.
 */
const AppLockGate = ({ children }: { children: ReactNode }) => {
  const system = useSystem()
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!system.appLockStatus) {
      setState('open')
      return
    }
    system
      .appLockStatus()
      .then((s) => setState(s.unlocked ? 'open' : 'locked'))
      .catch(() => setState('open'))
  }, [system])

  if (state === 'open') return <>{children}</>
  if (state === 'checking') return <div className='h-screen w-screen bg-neutral-50 dark:bg-neutral-950' />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password || busy || !system.appUnlock) return
    setBusy(true)
    setError('')
    const r = await system.appUnlock(password).catch(() => ({ success: false, error: 'No answer' }))
    setBusy(false)
    setPassword('')
    if (r.success) setState('open')
    else setError(r.error || 'Wrong password')
  }

  return (
    <div className='flex h-screen w-screen items-center justify-center bg-neutral-50 dark:bg-neutral-950'>
      <form
        onSubmit={(e) => void submit(e)}
        className='flex w-[340px] flex-col gap-3 rounded-lg border border-neutral-300 bg-white p-6 shadow-lg dark:border-neutral-800 dark:bg-neutral-900'
      >
        <span className='text-lg font-semibold text-neutral-900 dark:text-neutral-100'>RoboPLC Suite</span>
        <label htmlFor='app-lock-password' className='text-sm text-neutral-700 dark:text-neutral-300'>
          Password
        </label>
        <input
          id='app-lock-password'
          type='password'
          autoFocus
          autoComplete='off'
          spellCheck={false}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className='h-9 rounded-md border border-neutral-300 bg-transparent px-2 text-sm text-neutral-900 dark:border-neutral-700 dark:text-neutral-100'
        />
        <span role='alert' className='min-h-[1.25rem] text-xs text-red-600 dark:text-red-400'>
          {error}
        </span>
        <button
          type='submit'
          disabled={!password || busy}
          className='h-9 rounded-md bg-brand px-4 text-sm font-medium text-white hover:bg-brand-medium-dark disabled:opacity-50'
        >
          Open
        </button>
      </form>
    </div>
  )
}

export { AppLockGate }
