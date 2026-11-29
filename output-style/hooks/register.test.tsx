import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const PLUGIN = 'output-style'
const SURFACES = ['terminal', 'desktop'] as const
const HINT = { isDraft: false, isWorking: false, hint: '? for shortcuts' }
const START = { cwd: '/project', surface: 'terminal', isInteractive: true } as const
const RUN = {
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

/** The engine beneath the plugin: what a session answers at start, and a bare file system. */
function world(on: On, outputStyle?: string) {
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('settings.read', () => ({ value: outputStyle === undefined ? {} : { outputStyle } }))
  on('session.root', () => ({ value: '/project' }))
  on('fs.exists', () => ({ value: false }))
  mock.env(on, {})
}

test('no status line is pinned: the name shows only on the hint line', async ($, on) => {
  world(on, 'ELI5')
  const pinned: (string | undefined)[] = []
  on('ui.status', (_$, e) => {
    pinned.push(e.text)
    return { value: undefined }
  })
  on('prompt.compose', () => ({ sections: [] }))
  await $.session.start(START)
  await $.prompt.compose({
    model: 'claude-fable-5-1',
    promptModel: 'claude-fable-5-1',
    surfaces: ['terminal'],
    tools: [],
    traits: [],
    outputStyle: { name: 'Learning', isKeepingCodingInstructions: true },
  })
  expect(pinned).toEqual([])
})

/** The engine's own line beneath the plugin: the hint, the tail dim after it. */
function engineLine(on: On) {
  on('ui.render', { component: 'PromptHint' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return (
      <Text>
        {e.props.hint} <Text dimColor>{e.props.tail ?? 'no tail'}</Text>
      </Text>
    )
  })
}

test('off the terminal the hint line shows the current style on the right', async ($, on) => {
  world(on, 'ELI5')
  engineLine(on)
  await $.session.start(START)

  const ui = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'desktop',
    component: 'PromptHint',
    props: HINT,
    viewport: { columns: 100, rows: 40 },
  })
  expect(await ui.find({ text: /ELI5/ })).toBeDefined()
  expect(await ui.find({ text: '? for shortcuts' })).toBeDefined()
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('space-between')
  expect(drawn).not.toContain('no tail')
  await ui.unmount()
})

test('on the terminal the engine keeps its own line, the style a tail after it, however wide', async ($, on) => {
  world(on, 'ELI5')
  engineLine(on)
  await $.session.start(START)

  for (const columns of [10, 105]) {
    const ui = await $.ui.mount({
      plugin: PLUGIN,
      surface: 'terminal',
      component: 'PromptHint',
      props: HINT,
      viewport: { columns, rows: 24 },
    })
    const drawn = JSON.stringify(await ui.drawn())
    expect(drawn).toContain('ELI5')
    expect(drawn).not.toContain('no tail')
    // No tree of its own as wide as the screen: that wrapped beside the mode pill.
    expect(drawn).not.toContain('space-between')
    await ui.unmount()
  }
})

test('a narrow line off the terminal falls back to a tail on the engine hint', async ($, on) => {
  world(on, 'ELI5')
  engineLine(on)
  await $.session.start(START)

  const ui = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'desktop',
    component: 'PromptHint',
    props: HINT,
    viewport: { columns: 6, rows: 24 },
  })
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn).toContain('ELI5')
  expect(drawn).not.toContain('space-between')
  await ui.unmount()
})

test('prompt.compose keeps the shown style in step with the engine', async ($, on) => {
  engineLine(on)
  on('prompt.compose', () => ({ sections: [] }))
  await $.prompt.compose({
    model: 'claude-fable-5-1',
    promptModel: 'claude-fable-5-1',
    surfaces: ['terminal'],
    tools: [],
    traits: [],
    outputStyle: { name: 'Learning', isKeepingCodingInstructions: true },
  })

  const ui = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'terminal',
    component: 'PromptHint',
    props: HINT,
    viewport: { columns: 80, rows: 24 },
  })
  expect(await ui.find({ text: /Learning/ })).toBeDefined()
  await ui.unmount()
})

test('/style with no name lists the built-in styles and marks the current one', async ($, on) => {
  world(on, 'Learning')
  await $.session.start(START)

  const { text } = await $.command.run({ command: 'style', args: '', ...RUN })
  expect(text).toContain('  default')
  expect(text).toContain('  Explanatory')
  expect(text).toContain('* Learning')
})

test('/style with an unknown name refuses', async ($, on) => {
  world(on)
  await $.session.start(START)

  const { text } = await $.command.run({ command: 'style', args: 'nope', ...RUN })
  expect(text).toContain('Unknown style "nope"')
})
