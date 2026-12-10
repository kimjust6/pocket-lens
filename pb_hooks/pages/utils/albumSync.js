const { POCKET_ALBUMS } = require('./constants.js')
const { getConfigValue } = require('./pocket.js')
const { getRecordString } = require('./format.js')
const { isSafeExternalUrl } = require('./http.js')
const { fetchAlbumImages, fetchAlbumMetadata } = require('./albumScraper.js')

/**
 * Parse a list of configured album URLs from JSON array or comma/semicolon/newline-separated string.
 * Filters out unsafe or duplicate URLs.
 * @param {string|string[]} raw
 * @returns {string[]}
 */
function parseSyncUrls(raw) {
    if (!raw) return []
    let items = []
    if (Array.isArray(raw)) {
        items = raw
    } else {
        const str = String(raw).trim()
        if (!str) return []
        if (str.startsWith('[')) {
            try {
                const parsed = JSON.parse(str)
                if (Array.isArray(parsed)) items = parsed
            } catch (_) {
                items = str.split(/[\r\n,;]+/)
            }
        } else {
            items = str.split(/[\r\n,;]+/)
        }
    }
    const seen = new Set()
    const result = []
    for (const entry of items) {
        const clean = String(entry || '').trim()
        if (clean && !seen.has(clean) && isSafeExternalUrl(clean)) {
            seen.add(clean)
            result.push(clean)
        }
    }
    return result
}

/**
 * Return true when a URL points to Google Photos shared album links.
 * @param {string} url
 * @returns {boolean}
 */
function isGooglePhotosUrl(url) {
    return /^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com)\//i.test(
        String(url || '').trim()
    )
}

/**
 * Sync existing displayed albums (refreshing image caches and filling missing metadata)
 * and create new album records for any URLs configured in ALBUM_SYNC_URLS.
 * @param {{
 *   syncUrls?: string|string[],
 *   httpSend?: Function,
 *   findAllAlbums?: Function,
 *   createAlbum?: Function,
 *   updateAlbum?: Function,
 * }} [deps]
 * @returns {{ refreshed: number, created: number, updated: number, skipped: number, errors: string[] }}
 */
function syncConfiguredAlbums(deps = {}) {
    const summary = {
        refreshed: 0,
        created: 0,
        updated: 0,
        skipped: 0,
        errors: [],
    }

    const findAllAlbums =
        deps.findAllAlbums ||
        (() =>
            typeof $app !== 'undefined' && $app?.findAllRecords
                ? $app.findAllRecords(POCKET_ALBUMS)
                : [])

    const createAlbum =
        deps.createAlbum ||
        ((fields) => {
            if (typeof $app === 'undefined' || typeof Record === 'undefined') {
                return null
            }
            const collection = $app.findCollectionByNameOrId(POCKET_ALBUMS)
            const record = new Record(collection)
            Object.keys(fields).forEach((k) => record.set(k, fields[k]))
            $app.save(record)
            return record
        })

    const updateAlbum =
        deps.updateAlbum ||
        ((record, fields) => {
            if (typeof $app === 'undefined' || !record) return null
            Object.keys(fields).forEach((k) => record.set(k, fields[k]))
            $app.save(record)
            return record
        })

    let existingRecords = []
    try {
        existingRecords = findAllAlbums() || []
    } catch (err) {
        summary.errors.push(`Failed to load albums: ${String(err)}`)
        return summary
    }

    const knownUrls = new Set()
    for (const record of existingRecords) {
        const googleUrl = getRecordString(record, 'googlePhotosUrl').trim()
        const immichUrl = getRecordString(record, 'immichUrl').trim()
        if (googleUrl) knownUrls.add(googleUrl)
        if (immichUrl) knownUrls.add(immichUrl)

        const isDisplayed =
            typeof record.getBool === 'function'
                ? record.getBool('isDisplayed')
                : Boolean(record.isDisplayed)
        if (!isDisplayed || (!googleUrl && !immichUrl)) continue

        try {
            const imgs = fetchAlbumImages(googleUrl, immichUrl, {
                forceRefresh: true,
                httpSend: deps.httpSend,
            })
            if (imgs.length > 0) {
                summary.refreshed += 1
            }

            const existingTitle = getRecordString(record, 'title').trim()
            const existingDesc = getRecordString(record, 'description').trim()
            if (!existingTitle || !existingDesc) {
                const targetUrl = googleUrl || immichUrl
                const meta = fetchAlbumMetadata(targetUrl, {
                    httpSend: deps.httpSend,
                })
                const patch = {}
                if (!existingTitle && meta.title) patch.title = meta.title
                if (!existingDesc && meta.description) {
                    patch.description = meta.description
                }
                if (Object.keys(patch).length > 0) {
                    updateAlbum(record, patch)
                    summary.updated += 1
                }
            }
        } catch (err) {
            summary.errors.push(
                `Refresh failed for ${googleUrl || immichUrl}: ${String(err)}`
            )
        }
    }

    const rawUrls =
        deps.syncUrls !== undefined
            ? deps.syncUrls
            : getConfigValue('ALBUM_SYNC_URLS', 'ALBUM_SYNC_URLS')
    const configuredUrls = parseSyncUrls(rawUrls)

    for (const url of configuredUrls) {
        if (knownUrls.has(url)) {
            summary.skipped += 1
            continue
        }
        try {
            const meta = fetchAlbumMetadata(url, { httpSend: deps.httpSend })
            const fields = {
                title: meta.title || 'Untitled Album',
                description: meta.description || '',
                isDisplayed: false,
                googlePhotosUrl: isGooglePhotosUrl(url) ? url : '',
                immichUrl: isGooglePhotosUrl(url) ? '' : url,
            }
            createAlbum(fields)
            knownUrls.add(url)
            summary.created += 1
        } catch (err) {
            summary.errors.push(`Create failed for ${url}: ${String(err)}`)
        }
    }

    return summary
}

module.exports = {
    parseSyncUrls,
    isGooglePhotosUrl,
    syncConfiguredAlbums,
}
