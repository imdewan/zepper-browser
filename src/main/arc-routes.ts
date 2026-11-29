import type { LinkMatch } from '@shared/settings'

/**
 * Arc's Air Traffic Control routes (StorableLinkRouting.json, beside its sidebar file), for Zepper's
 * (Settings › Links). Arc writes each of its Swift enums as an object with one key, the case, holding
 * its values ({"contains": {}}, {"_0": …, "_1": …}). Its format isn't published: this reads the shapes
 * Arc is known to write, and leaves out what it can't follow.
 */

/** Where an Arc route sends links: one of Arc's spaces (by its id), a Little Arc, or the space you were in. */
export type ArcDestination = { kind: 'little' } | { kind: 'space'; arcSpaceId: string } | { kind: 'recent' }

export interface ArcRoutes {
  routes: { match: LinkMatch; text: string; to: ArcDestination }[]
  /** Where links no route takes go. */
  otherwise: ArcDestination | null
  /** Routes Zepper can't follow: by the app a link comes from, with several conditions, or with nothing to match. */
  skipped: number
}

/** How Arc names the ways a route matches an address. */
const MATCHES: Record<string, LinkMatch> = {
  contains: 'contains',
  isEqualTo: 'is',
  exact: 'is',
  equals: 'is',
  matches: 'is',
  startsWith: 'startsWith',
  hasPrefix: 'startsWith',
  domain: 'domain',
  hostname: 'domain',
  host: 'domain',
  regex: 'regex'
}

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value)

/** A Swift enum's case and its values: {"contains": {}} → ["contains", {}]. */
function enumCase(value: unknown): [string, Json] | null {
  if (!isObject(value)) return null
  const keys = Object.keys(value)
  if (keys.length !== 1) return null
  const body = value[keys[0]]
  return [keys[0], isObject(body) ? body : {}]
}

function destination(value: unknown): ArcDestination | null {
  const outer = enumCase(value)
  if (!outer) return null
  const [kind, payload] = outer
  if (/little/i.test(kind)) return { kind: 'little' }
  if (kind !== 'space') return null
  const inner = payload._0
  if (typeof inner === 'string') return { kind: 'space', arcSpaceId: inner }
  const which = enumCase(inner)
  if (!which || which[0] === 'mostRecent') return { kind: 'recent' }
  const [name, body] = which
  if (name === 'specific' || name === 'space') {
    return typeof body._0 === 'string' ? { kind: 'space', arcSpaceId: body._0 } : { kind: 'recent' }
  }
  // Some write the space's id as the case itself.
  return { kind: 'space', arcSpaceId: name }
}

export function parseArcRouting(json: unknown): ArcRoutes {
  const root = isObject(json) ? json : {}
  const rules = Array.isArray(root.rules) ? root.rules.filter(isObject) : []
  const routes: ArcRoutes['routes'] = []
  let skipped = 0
  for (const rule of rules) {
    const to = destination(rule.destination)
    const conditions = (Array.isArray(rule.sourceComponents) ? rule.sourceComponents : []).map((c) =>
      enumCase(isObject(c) ? c.componentType : null)
    )
    // Only routes that pick links by their address alone: Zepper isn't told which app a link comes from.
    const url = conditions.length === 1 && conditions[0]?.[0] === 'urlMatch' ? conditions[0][1] : null
    const match = url ? MATCHES[enumCase(url._0)?.[0] ?? ''] : undefined
    const text = typeof url?._1 === 'string' ? url._1.trim() : ''
    if (!to || !match || !text) {
      skipped++
      continue
    }
    routes.push({ match, text, to })
  }
  return { routes, otherwise: destination(root.defaultDestination), skipped }
}
