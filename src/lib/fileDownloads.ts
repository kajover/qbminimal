// Saves something made or loaded here as a file. Its address is kept for a moment, as a browser may
// read it only after the click.
export function saveFile(content: Blob, name: string) {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// qBittorrent serves completed torrent files itself through this endpoint, added in Web API
// 2.16.0 (qBittorrent 5.3); supportsFeature(…, 'fileDownload') says whether it's there.
const DOWNLOAD_ENDPOINT = 'api/v2/torrents/downloadFile'

// `fileIndex` is the file's `index` from torrents/files. The path stays relative
// so the link also works when qBittorrent is served from a sub-path.
export function getFileDownloadUrl(hash: string, fileIndex: number): string {
  const params = new URLSearchParams({ hash, file: String(fileIndex) })
  return `${DOWNLOAD_ENDPOINT}?${params}`
}
