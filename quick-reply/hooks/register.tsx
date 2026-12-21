import type { EngineInterface, Register } from 'claude-code'

/** The buttons, left to right: each sends its own label. */
const REPLIES = ['LGTM', 'TLDR'] as const

/** Below this many columns the hint line needs the whole row: no buttons. */
const MIN_COLUMNS = 110

// `consent` makes it the person's own turn: an LGTM has to count as their approval.
async function send($: EngineInterface, text: string): Promise<void> {
  const result = await $.prompt.submit({ text, asUser: true, consent: `按了「${text}」按鈕` })
  if (result.drop !== undefined) $.ui.toast(`「${text}」沒有送出：${result.drop}`)
}

export const register: Register = on => {
  // The right end of the hint line. The status line above it takes no Button.
  on('ui.render', { component: 'SessionMode' }, ($, e, next) => {
    const columns = e.viewport?.columns
    if (e.surface !== 'terminal' || (columns !== undefined && columns < MIN_COLUMNS)) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    // In the flow, the buttons would wrap to a row of their own under a wide status line. So the
    // outer box always wraps to under the hint line but is zero rows tall, and the buttons are
    // placed one row up from it, on the hint line. The engine refuses its own node (`next(e)`) in
    // a box with a height or a position, so the mode labels are drawn here.
    const modes = e.props.modes.join(' & ')
    return (
      <Box width="100%" height={0}>
        <Box position="absolute" bottom={0} right={0} flexDirection="row" gap={1}>
          {modes === '' ? null : <Text dimColor>{modes}</Text>}
          {REPLIES.map(text => (
            <Button key={text} label={text} dimColor onPress={() => send($, text)} />
          ))}
        </Box>
      </Box>
    )
  })
}
