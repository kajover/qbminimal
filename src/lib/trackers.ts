// qBittorrent 5.1 and newer percent-decode each URL in torrents/removeTrackers and the web
// seed requests, and 5.0 doesn't for trackers. Escaping only these two characters leaves ordinary
// URLs readable by both. It reads them as Latin-1 first, so letters such as ü or 日 are escaped too.
export function encodeUrls(urls: string[]): string {
  return urls.map(url => url.replace(/[%|]|\P{ASCII}+/gu, encodeURIComponent)).join('|')
}

// A web seed as qBittorrent knows it: its list shows a space where the address has %20, and it
// finds nothing by that, without saying so.
export const listedSeed = (url: string): string => url.replace(/ /g, '%20')
