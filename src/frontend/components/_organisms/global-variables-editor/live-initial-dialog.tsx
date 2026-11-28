/**
 * "Live values -> initial values" (RoboPLC Suite 1.16.0): while logged in, every global that can
 * take its live value, one row each. Those whose live value differs from the project's initial
 * value come first; the retained ones of them ticked, the others not. Since 1.16.4 the unchanged
 * ones are listed too ("same", greyed, a switch hides them) with a count of what was read: a
 * retained position that already equals its initial value showed nowhere, and an empty list
 * could not be told from one that read nothing. Apply writes the ticked live values into the project's initial values (the PLC and
 * its retained values are not touched); a save keeps them, and a clean upload or a new machine
 * from this project then starts with them.
 */
import { useEffect, useMemo, useState } from 'react'

import { useDebugger } from '../../../../middleware/shared/providers'
import { type LiveRow, readLiveInitials } from '../../../services/live-initial-values'
import type { LiveSkip } from '../../../utils/live-initial-values'

type Props = {
  onApply: (values: Map<string, string>) => void
  onClose: () => void
}

const LiveInitialDialog = ({ onApply, onClose }: Props) => {
  const port = useDebugger()
  const [rows, setRows] = useState<LiveRow[] | null>(null)
  const [skipped, setSkipped] = useState<LiveSkip[]>([])
  const [error, setError] = useState<string | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [showSame, setShowSame] = useState(true)

  useEffect(() => {
    let live = true
    readLiveInitials(port)
      .then(({ rows: r, skipped: s }) => {
        if (!live) return
        const changed = r.filter((x) => x.changed)
        setRows(r)
        setSkipped(s)
        setTicked(new Set(changed.filter((x) => x.retain).map((x) => x.name)))
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [port])

  const unreadable = useMemo(() => (rows ?? []).filter((r) => r.live === null), [rows])
  const readable = useMemo(() => (rows ?? []).filter((r) => r.live !== null), [rows])
  const differ = useMemo(() => readable.filter((r) => r.changed).length, [readable])
  const groups = useMemo(() => {
    // the ones that differ first, then (when shown) the ones already equal to the initial value
    const order = (list: LiveRow[]) => [
      ...list.filter((r) => r.changed),
      ...(showSame ? list.filter((r) => !r.changed) : []),
    ]
    return [
      { title: 'Retained', rows: order(readable.filter((r) => r.retain)), all: readable.filter((r) => r.retain) },
      { title: 'Other global variables', rows: order(readable.filter((r) => !r.retain)), all: readable.filter((r) => !r.retain) },
    ]
  }, [readable, showSame])

  const toggle = (name: string) =>
    setTicked((t) => {
      const n = new Set(t)
      if (n.has(name)) n.delete(name)
      else n.add(name)
      return n
    })

  const apply = () => {
    const values = new Map<string, string>()
    for (const r of rows ?? []) if (ticked.has(r.name) && r.live !== null) values.set(r.name, r.live)
    onApply(values)
  }

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/40' onClick={onClose}>
      <div
        role='dialog'
        aria-label='Live values to initial values'
        className='flex max-h-[80vh] w-[860px] flex-col gap-3 rounded-lg bg-white p-4 text-xs shadow-xl dark:bg-neutral-900 dark:text-neutral-200'
        onClick={(e) => e.stopPropagation()}
      >
        <div className='text-sm font-semibold'>Live values → initial values</div>
        <div className='text-neutral-500'>
          The ticked live values become the project's initial values, in every global variable list. The PLC and
          its retained values are not changed. Save the project to keep them; a clean upload or a new machine from
          this project then starts with them.
        </div>

        {error && <div className='text-red-500'>Could not read the PLC: {error}</div>}
        {!error && rows === null && <div>Reading the live values…</div>}
        {rows !== null && (
          <div className='flex items-center gap-3'>
            <span>
              {readable.length} read from the PLC, {differ} differ from the initial value
              {differ === 0 && readable.length > 0 ? ': every live value is already the initial value' : ''}.
            </span>
            <label className='ml-auto flex cursor-pointer items-center gap-1'>
              <input type='checkbox' checked={showSame} onChange={() => setShowSame((v) => !v)} />
              Show unchanged
            </label>
          </div>
        )}

        {rows !== null && groups.some((g) => g.rows.length > 0) && (
          <div className='overflow-auto rounded border border-neutral-300 dark:border-neutral-700'>
            <table className='w-full border-collapse'>
              <thead className='sticky top-0 bg-neutral-100 dark:bg-neutral-800'>
                <tr className='text-left'>
                  <th className='w-8 p-1' />
                  <th className='p-1'>Variable</th>
                  <th className='p-1'>Initial value now</th>
                  <th className='p-1'>Live value (becomes the initial value)</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) =>
                  g.rows.length === 0
                    ? null
                    : [
                        <tr key={`h:${g.title}`}>
                          <td colSpan={4} className='bg-neutral-50 p-1 font-semibold dark:bg-neutral-800/60'>
                            {g.title} ({g.all.filter((r) => r.changed).length} of {g.all.length} differ)
                          </td>
                        </tr>,
                        ...g.rows.map((r) => (
                          <tr
                            key={r.name}
                            className={`border-t border-neutral-200 dark:border-neutral-800 ${r.changed ? '' : 'text-neutral-400'}`}
                          >
                            <td className='p-1 text-center'>
                              {r.changed ? (
                                <input
                                  type='checkbox'
                                  aria-label={`Take ${r.name}`}
                                  checked={ticked.has(r.name)}
                                  onChange={() => toggle(r.name)}
                                />
                              ) : (
                                <span title='The live value is already the initial value'>same</span>
                              )}
                            </td>
                            <td className='p-1 font-mono'>{r.name}</td>
                            <td className='max-w-[260px] truncate p-1 font-mono text-neutral-500' title={r.current}>
                              {r.current || '(none)'}
                            </td>
                            <td className='max-w-[300px] truncate p-1 font-mono' title={r.live ?? ''}>
                              {r.live}
                            </td>
                          </tr>
                        )),
                      ],
                )}
              </tbody>
            </table>
          </div>
        )}

        {(unreadable.length > 0 || skipped.length > 0) && (
          <details className='text-neutral-500'>
            <summary>Not taken: {unreadable.length + skipped.length}</summary>
            <ul className='ml-4 list-disc'>
              {unreadable.map((r) => (
                <li key={r.name}>{r.name}: its value cannot be stored exactly (a long string or not a number)</li>
              ))}
              {skipped.map((s) => (
                <li key={s.name}>
                  {s.name}: {s.why}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className='flex justify-end gap-2'>
          <button
            type='button'
            className='rounded-md border border-neutral-400 px-3 py-1 hover:border-brand'
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type='button'
            className='rounded-md bg-brand px-3 py-1 text-white hover:opacity-90 disabled:opacity-40'
            disabled={ticked.size === 0}
            onClick={apply}
          >
            Apply {ticked.size} {ticked.size === 1 ? 'value' : 'values'}
          </button>
        </div>
      </div>
    </div>
  )
}

export { LiveInitialDialog }
