import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const site = (surface: 'terminal' | 'desktop', columns: number) => ({
  plugin: 'quick-reply',
  surface,
  component: 'SessionMode' as const,
  props: { modes: ['focus'] },
  viewport: { columns, rows: 40 },
})

/** The engine beneath: its own mode label, and what was submitted. */
function world(on: On, drop?: string) {
  const sent: any[] = []
  const toasts: string[] = []
  on('ui.render', { component: 'SessionMode' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{e.props.modes.join(' & ')}</Text>
  })
  on('prompt.submit', (_$, e) => {
    sent.push(e)
    return (drop === undefined ? { text: e.text } : { drop }) as any
  })
  on('ui.toast', (_$, e) => {
    toasts.push(e.text)
    return { value: undefined } as any
  })
  return { sent, toasts }
}

for (const text of ['LGTM', 'TLDR']) {
  test(`pressing ${text} sends it once, as the person's words`, async ($, on) => {
    const { sent, toasts } = world(on)
    const ui = await $.ui.mount(site('terminal', 135))
    await ui.press({ key: text })
    expect(sent.map(e => e.text)).toEqual([text])
    expect(sent[0].origin.asUser).toBe(true)
    expect(toasts).toEqual([])
  })
}

test('the engine keeps its own mode label beside the buttons', async ($, on) => {
  world(on)
  const ui = await $.ui.mount(site('terminal', 135))
  expect(await ui.find({ type: 'Text', text: 'focus' })).toBeDefined()
  expect(await ui.find({ key: 'LGTM' })).toBeDefined()
  expect(await ui.find({ key: 'TLDR' })).toBeDefined()
})

test('no buttons in a narrow terminal or off the terminal', async ($, on) => {
  world(on)
  for (const at of [site('terminal', 80), site('desktop', 135)]) {
    const ui = await $.ui.mount(at)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'focus' })).toBeDefined()
    await ui.unmount()
  }
})

test('a refused reply says so', async ($, on) => {
  const { toasts } = world(on, 'blocked')
  const ui = await $.ui.mount(site('terminal', 135))
  await ui.press({ key: 'LGTM' })
  expect(toasts).toEqual(['「LGTM」沒有送出：blocked'])
})
