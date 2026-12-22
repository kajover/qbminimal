// qBittorrent 5.1 and newer percent-decode each URL in torrents/removeTrackers and the web
// seed requests, and 5.0 doesn't for trackers. Escaping only these two characters leaves ordinary
// URLs readable by both.
export function encodeUrls(urls: string[]): string {
  return urls.map(url => url.replace(/%/g, '%25').replace(/\|/g, '%7C')).join('|')
}
