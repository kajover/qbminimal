// A link from a feed or a search plugin, only when it leads to a website or a torrent. Anything else,
// such as part of an address or a script, would open nothing or a page of qBittorrent's.
export const webLink = (url: string | undefined) => (url && /^(https?:\/\/|magnet:)/i.test(url.trim()) ? url.trim() : undefined)
