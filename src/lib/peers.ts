// qBittorrent only accepts an IP address here, not a host name.
const PEER_ADDRESS = /^(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:.]+\]):\d{1,5}$/i

// Of several peers it skips those with a number too large, without a word.
const isPeer = (entry: string) => PEER_ADDRESS.test(entry)
  && (entry.startsWith('[') || entry.split(':')[0].split('.').every(part => Number(part) <= 255))
  && Number(entry.slice(entry.lastIndexOf(':') + 1)) >= 1 && Number(entry.slice(entry.lastIndexOf(':') + 1)) <= 65535

export function parsePeerAddresses(text: string): { valid: string[]; invalid: string[] } {
  const entries = text.split(/[\s,|]+/).filter(Boolean)
  return {
    valid: entries.filter(isPeer),
    invalid: entries.filter(entry => !isPeer(entry)),
  }
}
