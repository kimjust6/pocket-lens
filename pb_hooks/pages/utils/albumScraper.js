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
 * Decode common HTML entities in scraped meta tag text.
 * @param {string} str
 * @returns {string}
 */
function decodeHtmlEntities(str) {
    if (typeof str !== 'string' || !str) return ''
    return str
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .trim()
}

/**
 * Extract album title and description from an album HTML page's OpenGraph/title tags.
 * @param {string} html
 * @returns {{ title: string, description: string }}
 */
function extractAlbumMetadataFromHtml(html) {
    if (typeof html !== 'string' || !html) {
        return { title: '', description: '' }
    }
    const ogTitleMatch =
        html.match(
            /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
        ) ||
        html.match(
            /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i
        )
    const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i)
    const ogDescMatch =
        html.match(
            /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i
        ) ||
        html.match(
            /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i
        )

    let title = decodeHtmlEntities(
        (ogTitleMatch && ogTitleMatch[1]) ||
            (titleTagMatch && titleTagMatch[1]) ||
            ''
    )
    title = title.replace(/\s*[-–|]\s*Google Photos\s*$/i, '').trim()
    const description = decodeHtmlEntities(
        (ogDescMatch && ogDescMatch[1]) || ''
    )
    return { title, description }
}

/**
 * Fetch and cache all image URLs from a shared Google Photos or Immich album URL.
 * @param {string} googlePhotosUrl
 * @param {string} immichUrl
 * @param {{ httpSend?: Function, forceRefresh?: boolean }} [options]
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
    const forceRefresh = Boolean(
        typeof options === 'object' && options?.forceRefresh
    )

    const candidates = [googlePhotosUrl, immichUrl]
        .map((u) => String(u || '').trim())
        .filter((u) => isSafeExternalUrl(u))

    for (const url of candidates) {
        if (!forceRefresh) {
            const cached = albumImagesCache.get(url)
            if (cached) {
                if (cached.length > 0) return cached
                continue
            }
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

/**
 * Fetch metadata and warm the image cache for a single shared album URL.
 * @param {string} url
 * @param {{ httpSend?: Function }} [options]
 * @returns {{ title: string, description: string, images: Array }}
 */
function fetchAlbumMetadata(url, options = {}) {
    const cleanUrl = String(url || '').trim()
    const httpSend =
        options?.httpSend ||
        (typeof $http !== 'undefined' && $http?.send
            ? $http.send.bind($http)
            : null)
    if (!httpSend || !isSafeExternalUrl(cleanUrl)) {
        return { title: '', description: '', images: [] }
    }
    try {
        const res = httpSend({ url: cleanUrl, method: 'GET', timeout: 8 })
        if (res && res.statusCode >= 200 && res.statusCode < 400) {
            const html =
                typeof res.raw === 'string' && res.raw
                    ? res.raw
                    : decodeHttpBody(res.body)
            const meta = extractAlbumMetadataFromHtml(html)
            const images = extractAlbumImagesFromHtml(html)
            albumImagesCache.set(cleanUrl, images)
            return {
                title: meta.title,
                description: meta.description,
                images,
            }
        }
    } catch (err) {
        if (typeof $app !== 'undefined' && $app?.logger) {
            $app.logger().warn(
                'Failed to fetch album metadata',
                'url',
                cleanUrl,
                'error',
                err
            )
        }
    }
    return { title: '', description: '', images: [] }
}

module.exports = {
    buildAlbumImageUrls,
    extractAlbumImagesFromHtml,
    extractAlbumMetadataFromHtml,
    fetchAlbumImages,
    fetchAlbumMetadata,
}
