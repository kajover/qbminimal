// qBittorrent writes most log messages as a sentence followed by quoted details, such as
// 'Detected external IP. IP: "203.0.113.7"'. These split them apart for the entry's window.

export interface LogField {
  key: string
  value: string
}

export interface ParsedLogMessage {
  // The sentence before the details, or '' when the message is only a detail.
  summary: string
  fields: LogField[]
}

// A detail's name, in any language.
const NAME = '\\p{L}[\\p{L}\\p{M}\\p{N}_ /()-]{0,40}?'
// qBittorrent writes values as they are, so the backslash of a folder such as "D:\" can sit right
// before the closing quote: only one with more text after it belongs to a quote inside the value.
const CLOSED = '[.,;]?(?:\\s|$)'
const QUOTED = `"((?:[^"\\\\]|\\\\(?!")|\\\\"(?!${CLOSED})|\\\\(?="${CLOSED}))*)"`
// A detail starts the message, or follows the end of a sentence or of the detail before. Its value is
// quoted, or, but for the first in the message, plain and up to the next detail.
const DETAIL = new RegExp(`(?:^|(?<=[.,;"]\\s))(${NAME}):\\s*${QUOTED}|(?<=[.,;"]\\s)(${NAME}):\\s+(\\S.*?)(?=[.,;]?\\s+${NAME}:\\s|\\.?$)`, 'gsu')
const HAS_QUOTED = new RegExp(`(?:^|(?<=[.,;"]\\s))${NAME}:\\s*"`, 'u')
// A short label and a value with nothing quoted, as in 'UPnP / NAT-PMP support: ON'.
const PLAIN = /^([A-Za-z][^:."]{0,40}):\s+(\S.*)$/

export function parseLogMessage(message: string): ParsedLogMessage {
  const text = message.trim()
  if (HAS_QUOTED.test(text)) {
    const fields: LogField[] = []
    // Whatever isn't a detail stays in the sentence, so no part of a message goes missing.
    const rest: string[] = []
    let at = 0
    for (const match of text.matchAll(DETAIL)) {
      rest.push(text.slice(at, match.index))
      at = match.index + match[0].length
      fields.push({ key: (match[1] ?? match[3]).trim(), value: (match[2] ?? match[4]).replace(/\\"/g, '"') })
    }
    rest.push(text.slice(at))
    const summary = rest.map((part, i) => (i ? part.replace(/^[.,;\s]+/, '') : part).trim()).filter(Boolean).join(' ')
    if (fields.length) return { summary, fields }
  }
  const plain = PLAIN.exec(text)
  if (plain) return { summary: '', fields: [{ key: plain[1].trim(), value: plain[2].trim() }] }
  return { summary: text, fields: [] }
}

export type JsonTokenKind = 'key' | 'string' | 'number' | 'literal' | 'plain'

export interface JsonToken {
  text: string
  kind: JsonTokenKind
}

const TOKENS = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g

// JSON text cut into pieces to colour: keys, strings, numbers, and true, false and null.
export function jsonTokens(json: string): JsonToken[] {
  const tokens: JsonToken[] = []
  let at = 0
  for (const match of json.matchAll(TOKENS)) {
    if (match.index > at) tokens.push({ text: json.slice(at, match.index), kind: 'plain' })
    if (match[1] !== undefined) {
      tokens.push({ text: match[1], kind: match[2] ? 'key' : 'string' })
      if (match[2]) tokens.push({ text: match[2], kind: 'plain' })
    } else tokens.push({ text: match[0], kind: /^[-\d]/.test(match[0]) ? 'number' : 'literal' })
    at = match.index + match[0].length
  }
  if (at < json.length) tokens.push({ text: json.slice(at), kind: 'plain' })
  return tokens
}
