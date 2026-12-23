// Web API versions that added features this app uses. qBittorrent 5.2.3 reports 2.15.1, 5.3.1 2.16.2.
const API_FEATURES = {
  // torrents/addWebSeeds, editWebSeed and removeWebSeeds (qBittorrent 5.1)
  editWebSeeds: [2, 11, 3],
  // torrents/add's forced, ignored before (qBittorrent 5.1)
  addForced: [2, 11, 3],
  // app/cookies and app/setCookies (qBittorrent 5.1)
  cookies: [2, 11, 3],
  // rss/setFeedRefreshInterval (qBittorrent 5.2)
  feedInterval: [2, 15, 1],
  // Before it, saving a category without a change counts as failed (qBittorrent 5.2)
  unchangedCategory: [2, 15, 1],
  // app/rotateAPIKey and app/deleteAPIKey (qBittorrent 5.2)
  apiKey: [2, 14, 1],
  // torrents/setComment (qBittorrent 5.2); older versions only show a torrent's comment
  setComment: [2, 12, 1],
  // clientdata/load and clientdata/store (qBittorrent 5.2)
  clientData: [2, 13, 1],
  // torrents/add's downloader: a search plugin fetches it, with a folder and category (qBittorrent 5.2)
  searchDownloader: [2, 13, 1],
  // torrents/parseMetadata and torrents/fetchMetadata (qBittorrent 5.2)
  metadata: [2, 15, 0],
  // Deleting a category gives its torrents the one above it, rather than none (qBittorrent 5.2)
  categoryParent: [2, 15, 1],
  // app/getFreeSpaceAtPath
  freeSpaceAtPath: [2, 15, 2],
  // shareLimitsMode on torrents and in torrents/setShareLimits
  shareLimitsMode: [2, 15, 3],
  // torrents/downloadFile, and torrentcreator/addTask's ignoreDotfiles (qBittorrent 5.3)
  fileDownload: [2, 16, 0],
  creatorIgnoreDotfiles: [2, 16, 0],
  // transfer/pauseSession and transfer/resumeSession
  sessionPause: [2, 16, 2],
  // torrents/cancelFetchMetadata (after qBittorrent 5.3.1)
  cancelMetadata: [2, 17, 0],
  // Seeding limits per category (qBittorrent 5.3.1)
  categoryShareLimits: [2, 16, 2],
} as const

export type ApiFeature = keyof typeof API_FEATURES

export function isApiAtLeast(webApiVersion: string | undefined, minimum: readonly number[]): boolean {
  if (!webApiVersion) return false
  const version = webApiVersion.trim().split('.').map(Number)
  if (version.length === 0 || version.some(Number.isNaN)) return false
  for (let i = 0; i < minimum.length; i++) {
    const part = version[i] ?? 0
    if (part !== minimum[i]) return part > minimum[i]
  }
  return true
}

export function supportsFeature(webApiVersion: string | undefined, feature: ApiFeature): boolean {
  return isApiAtLeast(webApiVersion, API_FEATURES[feature])
}
