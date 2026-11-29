import type { Snapshot, Tab } from '@shared/types'
import { zepper } from '../bridge'
import { Favicon } from '../Favicon'
import { IconChevronDown, IconCopy } from '../icons'
import { hostOf, isLinux, rectOf } from '../util'
import { WindowButtons } from './WindowButtons'

/**
 * A Little Window's bar, as Arc's Little Arc has it: the page you're on (click it to go somewhere
 * else), a copy button, and "Open in" your space, which moves the page into your main window, still
 * running. The chevron beside it picks another space.
 */
export function LittleBar({ snapshot, tab }: { snapshot: Snapshot; tab: Tab | null }): React.JSX.Element {
  const space = snapshot.spaces.find((s) => s.id === snapshot.activeSpaceId)
  const host = tab ? hostOf(tab.url) : ''
  const windowButtons = isLinux && !snapshot.systemTitleBar && !snapshot.fullScreenWindow
  return (
    <div className="little-bar drag">
      <button
        className="little-page"
        title={tab ? `${tab.url}\nClick to go somewhere else` : 'Search or enter an address'}
        onClick={() => zepper.send({ type: 'ui.openPalette', mode: 'current' })}
      >
        {tab && <Favicon src={tab.favicon} size={14} />}
        <span className="little-title">{tab ? tab.title || host || tab.url : 'Search or enter an address'}</span>
        {tab && host && tab.title && <span className="little-host">{host}</span>}
      </button>
      {tab && (
        <>
          <button className="little-button" title="Copy Link" onClick={() => zepper.send({ type: 'ui.copyUrl' })}>
            <IconCopy size={13} />
          </button>
          <span className="little-open">
            <button
              className="little-open-main"
              title={`Move this page to ${space?.name ?? 'your window'}, in your main window`}
              onClick={() => zepper.send({ type: 'little.openInWindow' })}
            >
              {space?.icon && <span className="little-open-icon">{space.icon}</span>}
              Open in {space?.name ?? 'Zepper'}
            </button>
            {snapshot.routeSpaces.length > 1 && (
              <button
                className="little-open-more"
                title="Open in another space"
                onClick={(e) => zepper.send({ type: 'little.spaceMenu', anchor: rectOf(e.currentTarget) })}
              >
                <IconChevronDown size={11} />
              </button>
            )}
          </span>
        </>
      )}
      {windowButtons && <WindowButtons maximized={snapshot.maximizedWindow} />}
    </div>
  )
}
