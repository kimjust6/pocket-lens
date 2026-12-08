const { POCKET_ALBUMS } = require('./constants.js')
const { getConfigValue, createTtlCache } = require('./pocket.js')
const { getRecordString } = require('./format.js')
const { decodeHttpBody, isSafeExternalUrl } = require('./http.js')
const { fetchAlbumImages, fetchAlbumMetadata } = require('./albumScraper.js')

const GOOGLE_OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_ALBUMS_API_URL = 'https://photoslibrary.googleapis.com/v1/albums'
const GOOGLE_SHARED_ALBUMS_API_URL =
    'https://photoslibrary.googleapis.com/v1/sharedAlbums'
const GOOGLE_PHOTOS_SCOPES = {
    readonly: 'https://www.googleapis.com/auth/photoslibrary.readonly',
    appcreated:
        'https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata',
}
const oauthStateCache = createTtlCache(10 * 60 * 1000, 100)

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
 * Parse a JSON response body from PocketBase `$http.send` or a mocked response.
 * @param {Object} res
 * @returns {Object}
 */
function parseHttpJson(res) {
    if (!res) return {}
    if (res.json && typeof res.json === 'object') return res.json
    const raw =
        typeof res.raw === 'string' && res.raw
            ? res.raw
            : decodeHttpBody(res.body)
    return raw ? JSON.parse(raw) : {}
}

/**
 * Exchange a Google OAuth2 refresh token for an access token.
 * @param {{ clientId: string, clientSecret: string, refreshToken: string, httpSend?: Function }} opts
 * @returns {string}
 */
function fetchGoogleAccessToken({
    clientId,
    clientSecret,
    refreshToken,
    httpSend,
}) {
    const send =
        httpSend ||
        (typeof $http !== 'undefined' && $http?.send
            ? $http.send.bind($http)
            : null)
    if (!send || !clientId || !clientSecret || !refreshToken) return ''
    const body =
        `client_id=${encodeURIComponent(clientId)}` +
        `&client_secret=${encodeURIComponent(clientSecret)}` +
        `&refresh_token=${encodeURIComponent(refreshToken)}` +
        `&grant_type=refresh_token`
    const res = send({
        url: GOOGLE_TOKEN_URL,
        method: 'POST',
        body,
        timeout: 10,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    if (!res || res.statusCode < 200 || res.statusCode >= 400) {
        throw new Error(
            `Google OAuth token exchange failed (HTTP ${res?.statusCode || 'unknown'})`
        )
    }
    const parsed = parseHttpJson(res)
    if (!parsed.access_token) {
        throw new Error('Google OAuth response missing access_token')
    }
    return String(parsed.access_token)
}

/**
 * Create and store a single-use CSRF state token for the Google OAuth flow.
 * @param {{ redirectUri: string, scope?: string }} payload
 * @param {{ randomToken?: Function, cache?: Object }} [deps]
 * @returns {string}
 */
function createGoogleOAuthState(payload, deps = {}) {
    const cache = deps.cache || oauthStateCache
    let state = ''
    if (typeof deps.randomToken === 'function') {
        state = deps.randomToken()
    } else if (
        typeof $security !== 'undefined' &&
        typeof $security.randomString === 'function'
    ) {
        state = $security.randomString(32)
    } else {
        state =
            Math.random().toString(36).slice(2) +
            Math.random().toString(36).slice(2)
    }
    cache.set(state, {
        redirectUri: String(payload?.redirectUri || ''),
        scope: String(payload?.scope || GOOGLE_PHOTOS_SCOPES.readonly),
    })
    return state
}

/**
 * Validate and consume a single-use Google OAuth state token.
 * @param {string} state
 * @param {{ cache?: Object }} [deps]
 * @returns {{ redirectUri: string, scope: string }|null}
 */
function consumeGoogleOAuthState(state, deps = {}) {
    const clean = String(state || '').trim()
    if (!clean) return null
    const cache = deps.cache || oauthStateCache
    const entry = cache.get(clean)
    if (!entry) return null
    cache.set(clean, null)
    return entry
}

/**
 * Build the Google OAuth2 authorization URL with offline refresh-token access.
 * @param {{ clientId: string, redirectUri: string, state: string, scope?: string }} opts
 * @returns {string}
 */
function buildGoogleAuthUrl({
    clientId,
    redirectUri,
    state,
    scope = GOOGLE_PHOTOS_SCOPES.readonly,
}) {
    const params = [
        `client_id=${encodeURIComponent(clientId)}`,
        `redirect_uri=${encodeURIComponent(redirectUri)}`,
        'response_type=code',
        `scope=${encodeURIComponent(scope)}`,
        'access_type=offline',
        'prompt=consent',
        `state=${encodeURIComponent(state)}`,
    ]
    return `${GOOGLE_OAUTH_AUTH_URL}?${params.join('&')}`
}

/**
 * Exchange an OAuth2 authorization code for access and refresh tokens.
 * @param {{ code: string, clientId: string, clientSecret: string, redirectUri: string, httpSend?: Function }} opts
 * @returns {{ accessToken: string, refreshToken: string }}
 */
function exchangeGoogleAuthCode({
    code,
    clientId,
    clientSecret,
    redirectUri,
    httpSend,
}) {
    const send =
        httpSend ||
        (typeof $http !== 'undefined' && $http?.send
            ? $http.send.bind($http)
            : null)
    if (!send || !code || !clientId || !clientSecret || !redirectUri) {
        throw new Error('Missing required OAuth code exchange parameters')
    }
    const body =
        `code=${encodeURIComponent(code)}` +
        `&client_id=${encodeURIComponent(clientId)}` +
        `&client_secret=${encodeURIComponent(clientSecret)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        '&grant_type=authorization_code'
    const res = send({
        url: GOOGLE_TOKEN_URL,
        method: 'POST',
        body,
        timeout: 10,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    if (!res || res.statusCode < 200 || res.statusCode >= 400) {
        throw new Error(
            `Google OAuth code exchange failed (HTTP ${res?.statusCode || 'unknown'})`
        )
    }
    const parsed = parseHttpJson(res)
    return {
        accessToken: String(parsed.access_token || ''),
        refreshToken: String(parsed.refresh_token || ''),
    }
}

/**
 * List albums from a Google Photos account using an OAuth2 access token.
 * @param {{ accessToken: string, httpSend?: Function, maxPages?: number }} opts
 * @returns {Array<{ id: string, title: string, url: string }>}
 */
function listGoogleAccountAlbums({ accessToken, httpSend, maxPages = 20 }) {
    const send =
        httpSend ||
        (typeof $http !== 'undefined' && $http?.send
            ? $http.send.bind($http)
            : null)
    if (!send || !accessToken) return []

    const endpoints = [
        { baseUrl: GOOGLE_SHARED_ALBUMS_API_URL, key: 'sharedAlbums' },
        { baseUrl: GOOGLE_ALBUMS_API_URL, key: 'albums' },
    ]
    const seenIds = new Set()
    const seenUrls = new Set()
    const collected = []

    for (const { baseUrl, key } of endpoints) {
        let pageToken = ''
        for (let page = 0; page < maxPages; page++) {
            const url = pageToken
                ? `${baseUrl}?pageSize=50&pageToken=${encodeURIComponent(pageToken)}`
                : `${baseUrl}?pageSize=50`
            const res = send({
                url,
                method: 'GET',
                timeout: 10,
                headers: { Authorization: `Bearer ${accessToken}` },
            })
            if (!res || res.statusCode < 200 || res.statusCode >= 400) {
                throw new Error(
                    `Google Photos ${key} request failed (HTTP ${res?.statusCode || 'unknown'})`
                )
            }
            const parsed = parseHttpJson(res)
            const list = Array.isArray(parsed[key]) ? parsed[key] : []
            for (const album of list) {
                const albumId = String(album?.id || '').trim()
                const albumUrl = String(
                    album?.shareInfo?.shareableUrl || album?.productUrl || ''
                ).trim()
                if (!albumUrl || !isSafeExternalUrl(albumUrl)) continue
                if (albumId && seenIds.has(albumId)) continue
                if (seenUrls.has(albumUrl)) continue
                if (albumId) seenIds.add(albumId)
                seenUrls.add(albumUrl)
                collected.push({
                    id: albumId,
                    title: String(album?.title || '').trim(),
                    url: albumUrl,
                })
            }
            pageToken = String(parsed.nextPageToken || '').trim()
            if (!pageToken) break
        }
    }
    return collected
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

    const clientId =
        deps.googleClientId !== undefined
            ? deps.googleClientId
            : getConfigValue('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_ID')
    const clientSecret =
        deps.googleClientSecret !== undefined
            ? deps.googleClientSecret
            : getConfigValue('GOOGLE_CLIENT_SECRET', 'GOOGLE_CLIENT_SECRET')
    const refreshToken =
        deps.googleRefreshToken !== undefined
            ? deps.googleRefreshToken
            : getConfigValue('GOOGLE_REFRESH_TOKEN', 'GOOGLE_REFRESH_TOKEN')

    if (clientId && clientSecret && refreshToken) {
        try {
            const accessToken = fetchGoogleAccessToken({
                clientId,
                clientSecret,
                refreshToken,
                httpSend: deps.httpSend,
            })
            const accountAlbums = listGoogleAccountAlbums({
                accessToken,
                httpSend: deps.httpSend,
            })
            for (const album of accountAlbums) {
                if (knownUrls.has(album.url)) {
                    summary.skipped += 1
                    continue
                }
                try {
                    createAlbum({
                        title: album.title || 'Untitled Album',
                        description: '',
                        isDisplayed: false,
                        googlePhotosUrl: album.url,
                        immichUrl: '',
                    })
                    knownUrls.add(album.url)
                    summary.created += 1
                } catch (err) {
                    summary.errors.push(
                        `Create failed for Google album ${album.url}: ${String(err)}`
                    )
                }
            }
        } catch (err) {
            summary.errors.push(`Google account sync failed: ${String(err)}`)
        }
    }

    return summary
}

module.exports = {
    GOOGLE_PHOTOS_SCOPES,
    parseSyncUrls,
    isGooglePhotosUrl,
    fetchGoogleAccessToken,
    createGoogleOAuthState,
    consumeGoogleOAuthState,
    buildGoogleAuthUrl,
    exchangeGoogleAuthCode,
    listGoogleAccountAlbums,
    syncConfiguredAlbums,
}
