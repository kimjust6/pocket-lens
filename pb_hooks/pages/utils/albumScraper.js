const { decodeHttpBody, isSafeExternalUrl } = require('./http.js')
const { createTtlCache } = require('./pocket.js')

const ALBUM_IMAGES_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const albumImagesCache = createTtlCache(ALBUM_IMAGES_CACHE_TTL_MS)

/**
 * Build thumbnail, display, and original-resolution download URLs from an extracted album cover URL.
 * @param {string} coverUrl
 * @returns {{ thumbUrl: string|null, fullUrl: string|null, downloadUrl: string|null }}
 */
function buildAlbumImageUrls(coverUrl) {
    if (!coverUrl) return { thumbUrl: null, fullUrl: null, downloadUrl: null }
    if (
        /^https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]+/.test(
            coverUrl
        )
    ) {
        const base = coverUrl.split('=')[0]
        return {
            thumbUrl: `${base}=w400-no`,
            fullUrl: `${base}=w1080-no`,
            downloadUrl: `${base}=d`,
        }
    }
    return {
        thumbUrl: coverUrl,
        fullUrl: coverUrl,
        downloadUrl: coverUrl,
    }
}

/**
 * Extract all unique album image base URLs from a Google Photos or Immich album HTML page.
 * @param {string} html
 * @returns {Array<{ thumbUrl: string|null, fullUrl: string|null, downloadUrl: string|null }>}
 */
function extractAlbumImagesFromHtml(html) {
    if (typeof html !== 'string' || !html) return []
    const matches =
        html.match(
            /https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]+/g
        ) || []
    const seen = new Set()
    const images = []
    for (const url of matches) {
        if (!seen.has(url)) {
            seen.add(url)
            images.push(buildAlbumImageUrls(url))
        }
    }
    if (images.length > 0) return images

    const ogMatch =
        html.match(
            /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
        ) ||
        html.match(
            /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i
        )
    if (ogMatch && ogMatch[1]) {
        return [buildAlbumImageUrls(ogMatch[1].replace(/&amp;/g, '&'))]
    }
    return []
}

/**
 * Fetch and cache all image URLs from a shared Google Photos or Immich album URL.
 * @param {string} googlePhotosUrl
 * @param {string} immichUrl
 * @param {{ httpSend?: Function }} [options]
 * @returns {Array<{ thumbUrl: string|null, fullUrl: string|null, downloadUrl: string|null }>}
 */
function fetchAlbumImages(googlePhotosUrl, immichUrl, options = {}) {
    const httpSend =
        typeof options === 'function'
            ? options
            : options?.httpSend ||
              (typeof $http !== 'undefined' && $http?.send
                  ? $http.send.bind($http)
                  : null)
    if (!httpSend) return []

    const candidates = [googlePhotosUrl, immichUrl]
        .map((u) => String(u || '').trim())
        .filter((u) => isSafeExternalUrl(u))

    for (const url of candidates) {
        const cached = albumImagesCache.get(url)
        if (cached) {
            if (cached.length > 0) return cached
            continue
        }
        let images = []
        try {
            const res = httpSend({ url, method: 'GET', timeout: 5 })
            if (res && res.statusCode >= 200 && res.statusCode < 400) {
                const html =
                    typeof res.raw === 'string' && res.raw
                        ? res.raw
                        : decodeHttpBody(res.body)
                images = extractAlbumImagesFromHtml(html)
            }
        } catch (err) {
            if (typeof $app !== 'undefined' && $app?.logger) {
                $app.logger().warn(
                    'Failed to scrape album images',
                    'url',
                    url,
                    'error',
                    err
                )
            }
        }
        albumImagesCache.set(url, images)
        if (images.length > 0) return images
    }
    return []
}

module.exports = {
    buildAlbumImageUrls,
    extractAlbumImagesFromHtml,
    fetchAlbumImages,
}
