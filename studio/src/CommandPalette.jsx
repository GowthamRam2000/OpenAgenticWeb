import { names } from './labels.js'
import React, { useState, useEffect, useRef } from 'react'
import { Search } from 'lucide-react'
import { Glyph } from './Icons'
export const platform = [
  'Overview',
  'Federation',
  'Drift',
  'Security',
  'Protocols',
]
// Story order for one app: the decision first, then the evidence behind it.
export { names }
export const tabs = [
  'Release',
  'Workflows',
  'Verification',
  'Outcomes',
  'Readiness',
  'Changes',
]
export default function CommandPalette({
  apps,
  choose,
  ask,
  onboard,
  replay,
  dialog,
}) {
  const [q, query] = useState(''),
    [index, highlight] = useState(0)
  const list = useRef()
  useEffect(() => {
    function key(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector(':modal')) dialog.current.showModal()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const entries = [
    ...platform.map((p) => [names[p], 'All apps', () => choose(p), p]),
    ...apps.flatMap((a) =>
      tabs.map((t) => [
        a.title + ' / ' + names[t],
        'Your apps',
        () =>
          a.href === location.origin + '/#'
            ? choose(t)
            : location.assign(a.href + t),
        t,
      ]),
    ),
    ['Page-change test', 'Actions', replay, 'Drift'],
    [
      'Setup kit',
      'Actions',
      () => location.assign('/api/pr-kit.zip'),
      'Changes',
    ],
    ['App questions', 'Actions', ask, 'application'],
    ['New app', 'Actions', onboard, 'Release'],
  ].filter(([name, group, , key]) =>
    q
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((term) =>
        // Page keys stay searchable, so earlier names still find a page.
        (group + ' ' + name + ' ' + (names[key] ? key : ''))
          .toLowerCase()
          .includes(term),
      ),
  )
  function run(i) {
    if (entries[i]) {
      dialog.current.close()
      entries[i][2]()
    }
  }
  useEffect(() => {
    list.current
      .querySelector('#cmd-' + index)
      ?.scrollIntoView({ block: 'nearest' })
  }, [index, q])
  return (
    <dialog
      className="palette"
      ref={dialog}
      aria-label="Commands"
      onClose={() => {
        query('')
        highlight(0)
      }}
      onKeyDown={(e) => {
        if (['ArrowDown', 'ArrowUp'].includes(e.key) && entries.length) {
          e.preventDefault()
          highlight(
            (index + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) %
              entries.length,
          )
        }
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
          e.preventDefault()
          run(index)
        }
      }}
    >
      <label>
        <Search size={18} />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="commands"
          aria-autocomplete="list"
          aria-activedescendant={entries.length ? 'cmd-' + index : undefined}
          aria-label="Search"
          placeholder="Kanboard tests"
          value={q}
          onChange={(e) => {
            query(e.target.value)
            highlight(0)
          }}
        />
        <kbd>Esc</kbd>
      </label>
      <div ref={list} id="commands" role="listbox" aria-label="Commands">
        {entries.map(([name, group, , icon], i) => (
          <React.Fragment key={name}>
            {entries[i - 1]?.[1] !== group && (
              <div className="category" role="presentation">
                {group}
              </div>
            )}
            <div
              role="option"
              id={'cmd-' + i}
              aria-label={group + ' · ' + name}
              aria-selected={i === index}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => highlight(i)}
              onClick={() => run(i)}
            >
              <Glyph name={icon} />
              {name}
            </div>
          </React.Fragment>
        ))}
      </div>
      {!entries.length && <p>No matches</p>}
    </dialog>
  )
}
