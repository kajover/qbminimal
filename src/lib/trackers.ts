import { isApiAtLeast } from './apiVersion'

// qBittorrent 5.1 and newer percent-decode each URL in torrents/removeTrackers and the web
// seed requests, and 5.0 doesn't for trackers. Escaping only these two characters leaves ordinary
// URLs readable by both. It reads them as Latin-1 first, so letters such as ü or 日 are escaped too.
export function encodeUrls(urls: string[]): string {
  return urls.map(url => url.replace(/[%|]|\P{ASCII}+/gu, encodeURIComponent)).join('|')
}

// A link as torrents/fetchMetadata and saveMetadata take it. qBittorrent before 5.3.1 percent-decodes
// it once more, which changes a link with %26 or %20 in it, and then doesn't know the link when it's
// added with chosen files. 5.3.0 and 5.3.1 have the same Web API version, so this goes by qBittorrent's own.
export function metadataLink(link: string, qbittorrentVersion: string | undefined): string {
  const version = /\d+\.\d+\.\d+/.exec(qbittorrentVersion ?? '')?.[0]
  return isApiAtLeast(version, [5, 3, 1]) ? link : encodeUrls([link])
}

// A web seed as qBittorrent knows it: its list shows a space where the address has %20, and it
// finds nothing by that, without saying so.
export const listedSeed = (url: string): string => url.replace(/ /g, '%20')
