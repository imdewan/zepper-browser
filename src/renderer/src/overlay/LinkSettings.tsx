import { useState } from 'react'
import { LINK_MATCH_LABELS, type LinkMatch, type LinkRoute, type LinkTarget, type Settings } from '@shared/settings'
import { zepper } from '../bridge'
import { IconLink, IconMinus } from '../icons'
import { cx, isMac } from '../util'
import { Row, useSettingsSearch } from './SettingsSearch'

interface SpaceChoice {
  id: string
  name: string
  icon: string
}

/** What each way of matching looks for, as an example. */
const PLACEHOLDERS: Record<LinkMatch, string> = {
  contains: 'meet.google.com',
  startsWith: 'github.com/your-team',
  is: 'example.com/page',
  domain: 'figma.com',
  regex: '^https://.*\\.notion\\.so/'
}

const set = (patch: Partial<Settings>): void => zepper.send({ type: 'settings.update', patch })

/**
 * Settings › Links: Air Traffic Control, as in Arc. Links from other apps go where a route says (one of
 * your spaces, or a Little Window), the first route that matches taking a link; everything else goes
 * where you choose. Arc's routes come along when you import from it.
 */
export function LinkSettings({
  settings,
  spaces,
  defaultBrowser,
  littleShortcut
}: {
  settings: Settings
  /** Your spaces (the main window's). */
  spaces: SpaceChoice[]
  defaultBrowser: boolean
  /** New Little Window's shortcut, as you've set it. */
  littleShortcut: string
}): React.JSX.Element {
  const routes = settings.linkRoutes ?? []
  const { finds } = useSettingsSearch()
  const save = (next: LinkRoute[]): void => set({ linkRoutes: next })
  const add = (): void =>
    save([...routes, { id: crypto.randomUUID(), match: 'contains', text: '', to: spaces[0] ? `space:${spaces[0].id}` : 'little' }])
  const routesHint =
    'Links you open from other apps that match a route open where it says: one of your spaces, or a Little Window. The first route that matches takes a link.'
  return (
    <>
      {!defaultBrowser && (
        <Row
          label="Zepper isn’t your default browser"
          hint="Routes are for links you open in other apps, which go to your default browser."
        >
          <button className="panel-button" onClick={() => zepper.send({ type: 'app.makeDefaultBrowser' })}>
            Make Default
          </button>
        </Row>
      )}
      {finds('Routes', routesHint, 'air traffic control new route', ...routes.map((r) => r.text)) && (
        <div className="settings-row settings-row-stacked">
          <div className="routes-head">
            <div className="settings-row-text">
              <div className="settings-row-label">Routes</div>
              <div className="settings-row-hint">{routesHint}</div>
            </div>
            <button className="panel-button" onClick={add}>
              New Route
            </button>
          </div>
          {routes.length > 0 && (
            <div className="route-list">
              {routes.map((route) => (
                <RouteRow
                  key={route.id}
                  route={route}
                  spaces={spaces}
                  onChange={(next) => save(routes.map((r) => (r.id === route.id ? next : r)))}
                  onRemove={() => save(routes.filter((r) => r.id !== route.id))}
                />
              ))}
            </div>
          )}
        </div>
      )}
      <Row label="Everything else opens in" hint="Links from other apps that no route takes." keywords="default other links">
        <TargetSelect value={settings.otherLinksTo ?? 'window'} spaces={spaces} onChange={(otherLinksTo) => set({ otherLinksTo })} />
      </Row>
      <Row
        label="Little Window"
        hint={`A small window for one page, as Arc’s Little Arc. Its “Open in” button moves the page, still running, into your main window. ${littleShortcut}`}
        keywords="little arc new"
      >
        <button className="panel-button" onClick={() => zepper.send({ type: 'little.open' })}>
          Open Little Window
        </button>
      </Row>
      {isMac && (
        <Row
          label="Routes from Arc"
          hint="Arc’s Air Traffic Control, to your spaces of the same names. Importing Arc’s tabs (General › Import from another browser) brings them too."
          keywords="import air traffic control"
        >
          <button className="panel-button" onClick={() => zepper.send({ type: 'links.importArc' })}>
            Import from Arc
          </button>
        </Row>
      )}
    </>
  )
}

/** A route: what it matches (saved when you leave the field or press Return), and where those links open. */
function RouteRow({
  route,
  spaces,
  onChange,
  onRemove
}: {
  route: LinkRoute
  spaces: SpaceChoice[]
  onChange: (route: LinkRoute) => void
  onRemove: () => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(route.text)
  const commit = (): void => {
    if (draft.trim() !== route.text) onChange({ ...route, text: draft.trim() })
  }
  const badPattern = route.match === 'regex' && !!draft.trim() && !compiles(draft.trim())
  return (
    <div className="route">
      <div className="route-line">
        <span className="route-label">
          <IconLink size={12} /> URL
        </span>
        <select value={route.match} onChange={(e) => onChange({ ...route, match: e.target.value as LinkMatch })}>
          {(Object.entries(LINK_MATCH_LABELS) as [LinkMatch, string][]).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          className={cx('settings-input', 'route-text', badPattern && 'invalid')}
          value={draft}
          placeholder={PLACEHOLDERS[route.match]}
          spellCheck={false}
          aria-label="Text to match"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <button className="route-remove" title="Remove route" onClick={onRemove}>
          <IconMinus size={11} />
        </button>
      </div>
      <div className="route-line">
        <span className="route-label route-to">↳ Open in</span>
        <TargetSelect value={route.to} spaces={spaces} onChange={(to) => onChange({ ...route, to })} />
      </div>
      {badPattern && <div className="route-problem">Not a pattern Zepper can read (it’s a JavaScript regular expression).</div>}
    </div>
  )
}

function compiles(pattern: string): boolean {
  try {
    new RegExp(pattern)
    return true
  } catch {
    return false
  }
}

/** One of your spaces, a Little Window, or the window you're using. */
function TargetSelect({
  value,
  spaces,
  onChange
}: {
  value: LinkTarget
  spaces: SpaceChoice[]
  onChange: (target: LinkTarget) => void
}): React.JSX.Element {
  const known = value === 'window' || value === 'little' || spaces.some((s) => `space:${s.id}` === value)
  return (
    <select className="route-target" value={value} onChange={(e) => onChange(e.target.value as LinkTarget)}>
      {spaces.map((space) => (
        <option key={space.id} value={`space:${space.id}`}>
          {space.icon} {space.name}
        </option>
      ))}
      <option value="little">Little Window</option>
      <option value="window">The window you’re using</option>
      {!known && <option value={value}>A space that’s gone</option>}
    </select>
  )
}
