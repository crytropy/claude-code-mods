import { expect, mock, test } from 'claude-code/testing'

const T0 = Date.parse('2026-10-16T10:00:00Z')
const MIN = 60_000

const band = (surface: 'terminal' | 'desktop', bodyColumns = 120) => ({
  plugin: 'windsock-terminal',
  surface,
  component: 'AbovePrompt' as const,
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
})

// The terminal's status line under the prompt: where the terminal draws the row.
const line = (columns = 120, text: string | null = null, maxRows = 5) => ({
  plugin: 'windsock-terminal',
  surface: 'terminal' as const,
  component: 'StatusLine' as const,
  props: { text, isManaged: false, isWorking: false, maxRows, columns },
})

// Where a surface draws the row: the terminal under the prompt, any other above it.
const side = (surface: 'terminal' | 'desktop', columns = 120) => (surface === 'terminal' ? line(columns) : band(surface, columns))

const step = async ($: any, agentId?: string) => {
  const stream = $.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1, ...(agentId ? { agentId } : {}) })
  for await (const _ of stream) {
  }
}

test('usage on the left, the cache countdown on the right: the time alone, yellow at 5 minutes with a toast, red at 1 minute, 00:00 once run out', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  mock.store(on)
  const toasts: string[] = []
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined } as any
  })
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'session-1' }) as any)
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200000, tokens: 60000, percent: 30 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 85, resetsAt: '2026-10-16T11:30:00Z' },
        { kind: 'seven_day', percentUsed: 12 },
      ],
    },
  }))
  on('ui.render', ($, e) => {
    // Stands for another plugin's band beneath this one.
    const { Text } = $.ui.resolve(e)
    return <Text>beneath</Text>
  })
  on('ui.invalidate', () => ({ value: undefined }) as any)
  on('ui.notify', () => ({ value: { isSent: false, reason: 'no-surface' } }) as any)
  on('turn.step', async function* (_$, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(side(surface))
    expect((await ui.find({ type: 'Text', text: /Cloudy/ }))?.text).toBe('☁ Cloudy 30%')
    expect(await ui.find({ type: 'Text', text: '  60k/200k' })).toBeDefined()
    // An account not yet verified still reports a five-hour window: Ultra leaves it out.
    expect(await ui.find({ type: 'Text', text: /5h/ })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /Week/ }))?.text).toBe('Week 12%')
    expect(await ui.find({ type: 'Text', text: /^\d\d:\d\d$/ })).toBeUndefined()
    // Above the prompt the band is shared: what is beneath keeps its row.
    if (surface !== 'terminal') expect(await ui.find({ type: 'Text', text: 'beneath' })).toBeDefined()
    await ui.unmount()
  }

  await step($)
  await clock.advance(10 * MIN)
  // A subagent's request does not refresh the countdown.
  await step($, 'agent-1')

  for (const surface of ['terminal', 'desktop'] as const) {
    const wide = await $.ui.mount(side(surface, 120))
    expect(await wide.find({ text: /快取/ })).toBeUndefined()
    expect((await wide.find({ type: 'Text', text: /Week/ }))?.text).toBe('Week 12%')
    expect((await wide.find({ type: 'Text', text: '50:00' }))?.props.color).toBe('subtle')
    const wideTree = JSON.stringify(await wide.drawn())
    expect(wideTree).toContain('space-between')
    expect(wideTree).not.toContain('flex-end')
    await wide.unmount()

    // Too narrow for one row: the countdown goes under the usage, to the right.
    const narrow = await $.ui.mount(side(surface, 40))
    const narrowTree = JSON.stringify(await narrow.drawn())
    await narrow.unmount()
    expect(narrowTree).toContain('50:00')
    expect(narrowTree).toContain('flex-end')
    expect(narrowTree).not.toContain('space-between')
  }

  // The terminal draws nothing of its own above the prompt: what is beneath draws the band.
  const above = await $.ui.mount(band('terminal'))
  const aboveTree = JSON.stringify(await above.drawn())
  expect(aboveTree).toContain('beneath')
  expect(aboveTree).not.toContain('Cloudy')
  expect(aboveTree).not.toContain('50:00')
  await above.unmount()

  // Too narrow, and the status line has one row to give: the usage alone.
  const oneRow = await $.ui.mount(line(40, null, 1))
  const oneRowTree = JSON.stringify(await oneRow.drawn())
  expect(oneRowTree).toContain('Week 12%')
  expect(oneRowTree).not.toContain('50:00')
  await oneRow.unmount()

  // No row to give: nothing of this plugin's.
  const noRow = await $.ui.mount(line(120, null, 0))
  expect(JSON.stringify(await noRow.drawn())).not.toContain('Week 12%')
  await noRow.unmount()

  // The person's own status line command keeps its row, under this one.
  const mine = await $.ui.mount(line(120, 'mine'))
  const mineTree = JSON.stringify(await mine.drawn())
  expect(mineTree.indexOf('Week 12%')).toBeGreaterThan(-1)
  expect(mineTree.indexOf('50:00')).toBeLessThan(mineTree.indexOf('beneath'))
  await mine.unmount()

  await clock.advance(45 * MIN + 1000)
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toContain('05:00')
  await clock.advance(30_000)
  expect(toasts.length).toBe(1)

  // Yellow in the last five minutes, the time alone: no note beside it.
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(side(surface))
    expect((await ui.find({ type: 'Text', text: '04:29' }))?.props.color).toBe('warning')
    expect(await ui.find({ text: /續命/ })).toBeUndefined()
    await ui.unmount()
  }

  // Red in the last minute.
  await clock.advance(4 * MIN)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(side(surface))
    expect((await ui.find({ type: 'Text', text: '00:29' }))?.props.color).toBe('error')
    await ui.unmount()
  }

  // Run out: it stays 00:00, red, and says nothing else.
  await clock.advance(1 * MIN)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(side(surface))
    expect((await ui.find({ type: 'Text', text: '00:00' }))?.props.color).toBe('error')
    expect(await ui.find({ text: /快取/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /Cloudy/ })).toBeDefined()
    await ui.unmount()
  }

  // The next main-loop request starts a fresh hour.
  await step($)
  const ui = await $.ui.mount(band('desktop'))
  expect(await ui.find({ type: 'Text', text: '60:00' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'beneath' })).toBeDefined()
  await ui.unmount()
})

test('Week keeps the last figure across sessions until a measurement brings a new one', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  // What an earlier session left in the store.
  const store: Record<string, any> = {
    lastLimits: { weekly: 12, weeklyResetsAt: '2026-10-20T00:00:00Z' },
  }
  on('store.get', (_$, e: any) => ({ value: store[e.key] }) as any)
  on('store.set', (_$, e: any) => {
    store[e.key] = e.value
    return { value: undefined } as any
  })
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'session-2' }) as any)
  // A new session before its first response: no rate limits yet.
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>beneath</Text>
  })
  on('ui.invalidate', () => ({ value: undefined }) as any)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  let ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /Context/ }))?.text).toBe('Context --')
  expect((await ui.find({ type: 'Text', text: /Week/ }))?.text).toBe('Week 12%')
  await ui.unmount()

  // A measurement without rate limits leaves them alone.
  await $.session.measure({ context: { window: 200000, tokens: 20000, percent: 10 }, rateLimits: [], changed: ['context'] })
  ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /Clear/ }))?.text).toBe('☀ Clear 10%')
  expect((await ui.find({ type: 'Text', text: /Week/ }))?.text).toBe('Week 12%')
  await ui.unmount()

  await $.session.measure({
    context: { window: 200000, tokens: 20000, percent: 10 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 47, resetsAt: '2026-10-16T11:30:00Z' },
      { kind: 'seven_day', percentUsed: 13, resetsAt: '2026-10-16T11:30:00Z' },
    ],
    changed: ['rateLimits'],
  })
  ui = await $.ui.mount(band('desktop'))
  expect(await ui.find({ type: 'Text', text: /5h/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /Week/ }))?.text).toBe('Week 13%')
  await ui.unmount()
  expect(store.lastLimits).toEqual({ weekly: 13, weeklyResetsAt: '2026-10-16T11:30:00Z' })

  // Past the weekly reset the kept figure no longer holds.
  await clock.advance(90 * MIN)
  ui = await $.ui.mount(band('desktop'))
  expect((await ui.find({ type: 'Text', text: /Week/ }))?.text).toBe('Week --')
  await ui.unmount()
})

test('context reads as Token Weather: the last turn growth, no trend when narrow', async ($, on) => {
  mock.clock(on, { now: T0 })
  mock.store(on)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'session-3' }) as any)
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>beneath</Text>
  })
  on('ui.invalidate', () => ({ value: undefined }) as any)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const measure = (tokens: number, changed: ('context' | 'rateLimits')[] = ['context']) =>
    $.session.measure({ context: { window: 200000, tokens, percent: (tokens / 200000) * 100 }, rateLimits: [], changed })

  await measure(20000)
  await measure(80000)
  // A measurement for the limits alone adds no reading.
  await measure(80000, ['rateLimits'])
  await measure(160000)

  let ui = await $.ui.mount(line(120))
  expect((await ui.find({ type: 'Text', text: /Storm/ }))?.text).toBe('☇ Storm 80%')
  expect(await ui.find({ type: 'Text', text: '  160k/200k' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /[▁▄█]/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '  ▲ +80k' })).toBeDefined()
  await ui.unmount()

  ui = await $.ui.mount(line(36))
  expect(await ui.find({ type: 'Text', text: /Storm/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /▲/ })).toBeUndefined()
  await ui.unmount()

  await measure(190000)
  ui = await $.ui.mount(line(120))
  expect((await ui.find({ type: 'Text', text: /Compact soon/ }))?.text).toBe('↯ Compact soon 95%')
  await ui.unmount()
})

test('Fable weekly comes before Week, read from the usage endpoint at most every five minutes', async ($, on) => {
  const clock = mock.clock(on, { now: T0 })
  const store: Record<string, any> = {}
  on('store.get', (_$, e: any) => ({ value: store[e.key] }) as any)
  on('store.set', (_$, e: any) => {
    store[e.key] = e.value
    return { value: undefined } as any
  })
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'session-4' }) as any)
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 1000000, tokens: 540200, percent: 54 }, rateLimits: [{ kind: 'seven_day', percentUsed: 47 }] },
  }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('session.authorize', () => ({ value: { handle: 'h', kind: 'bearer' } }) as any)
  let fable = 23
  const fetched: { url: string; init: any }[] = []
  on('http.fetch', (_$, e: any) => {
    fetched.push(e)
    const text = JSON.stringify({ limits: [{ kind: 'weekly_scoped', scope: { model: { display_name: 'Fable' } }, percent: fable, resets_at: '2026-10-20T00:00:00Z' }] })
    return { value: { status: 200, ok: true, headers: {}, text } } as any
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>beneath</Text>
  })
  on('ui.invalidate', () => ({ value: undefined }) as any)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(fetched.length).toBe(1)
  expect(fetched[0].url).toBe('https://api.anthropic.com/api/oauth/usage')
  expect(fetched[0].init.auth).toBe('h')

  let ui = await $.ui.mount(line(120))
  expect((await ui.find({ type: 'Text', text: /Fable/ }))?.text).toBe('Fable 23%')
  const texts = JSON.stringify(await ui.drawn())
  expect(texts.indexOf('Fable 23%')).toBeLessThan(texts.indexOf('Week 47%'))
  await ui.unmount()
  expect(store.lastLimits.fable).toBe(23)

  // A measurement within five minutes does not ask again.
  fable = 30
  const measure = () =>
    $.session.measure({ context: { window: 1000000, tokens: 540200, percent: 54 }, rateLimits: [{ kind: 'seven_day', percentUsed: 47 }], changed: ['rateLimits'] })
  await measure()
  expect(fetched.length).toBe(1)
  ui = await $.ui.mount(line(120))
  expect((await ui.find({ type: 'Text', text: /Fable/ }))?.text).toBe('Fable 23%')
  await ui.unmount()

  await clock.advance(5 * MIN)
  await measure()
  expect(fetched.length).toBe(2)
  ui = await $.ui.mount(line(120))
  expect((await ui.find({ type: 'Text', text: /Fable/ }))?.text).toBe('Fable 30%')
  await ui.unmount()
})

test('no Fable window: no Fable group', async ($, on) => {
  mock.clock(on, { now: T0 })
  mock.store(on)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'session-5' }) as any)
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [{ kind: 'seven_day', percentUsed: 12 }] } }))
  on('session.authorize', () => ({ value: null }) as any)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>beneath</Text>
  })
  on('ui.invalidate', () => ({ value: undefined }) as any)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(line(120))
  expect(await ui.find({ type: 'Text', text: /Fable/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /Week/ }))?.text).toBe('Week 12%')
  await ui.unmount()
})

test('a compaction drops the context at once: the local estimate, else the size it recorded; a skipped one leaves it', async ($, on) => {
  mock.clock(on, { now: T0 })
  mock.store(on)
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'session-12' }) as any)
  // The engine has no fill for the new window till its next response: only the local estimate.
  let estimate: number | null = 60000
  on('session.usage', (_$, e: any) => {
    if (e?.breakdown !== undefined && estimate === null) throw new Error('no estimate')
    const breakdown = e?.breakdown !== undefined ? { breakdown: { totalTokens: estimate } } : {}
    return { value: { startedAt: 0, context: { window: 200000, ...breakdown }, rateLimits: [] } } as any
  })
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  // Stands for core's compaction: the transcript it runs over, and the summary it leaves.
  const talk = [{ role: 'user' as const, text: 'plan the fix', toolUses: [] }]
  const summary = [{ role: 'user' as const, text: 'summary: the fix is planned', toolUses: [] }]
  let compaction: object = { messages: summary, tokensBefore: 160000, tokensAfter: 12000 }
  on('session.compact', () => compaction as any)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>beneath</Text>
  })
  on('ui.invalidate', () => ({ value: undefined }) as any)
  const weather = async () => {
    const ui = await $.ui.mount(line(120))
    const tree = JSON.stringify(await ui.drawn())
    const head = (await ui.find({ type: 'Text', text: /%$/ }))?.text
    await ui.unmount()
    return { head, tree }
  }

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.measure({ context: { window: 200000, tokens: 20000, percent: 10 }, rateLimits: [], changed: ['context'] })
  await $.session.measure({ context: { window: 200000, tokens: 160000, percent: 80 }, rateLimits: [], changed: ['context'] })
  expect((await weather()).head).toBe('☇ Storm 80%')

  // Compacted: the estimate of the whole window, before any response.
  await $.session.compact({ trigger: 'manual', instructions: 'keep the plan', messages: talk })
  let w = await weather()
  expect(w.head).toBe('☁ Cloudy 30%')
  expect(w.tree).toContain('  60k/200k')
  expect(w.tree).toContain('  ▼ 100k')

  // Skipped by a hook: the conversation is as it was, and so is the band.
  compaction = { skip: 'off' }
  estimate = 5000
  await $.session.compact({ trigger: 'manual', messages: talk })
  expect((await weather()).head).toBe('☁ Cloudy 30%')

  // No estimate: the conversation's size as the compaction recorded it.
  compaction = { messages: summary, tokensBefore: 60000, tokensAfter: 12000 }
  estimate = null
  await $.session.compact({ trigger: 'manual', messages: talk })
  w = await weather()
  expect(w.head).toBe('☀ Clear 6%')
  expect(w.tree).toContain('  12k/200k')

  // The next response's measurement puts the engine's own figure in its place.
  await $.session.measure({ context: { window: 200000, tokens: 40000, percent: 20 }, rateLimits: [], changed: ['context'] })
  w = await weather()
  expect(w.head).toBe('☀ Clear 20%')
  expect(w.tree).toContain('  ▲ +28k')
})
