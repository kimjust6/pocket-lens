/// <reference path="../pb_data/types.d.ts" />

// Middleware to set HTTP Cache-Control headers for images and static media, plus defensive security headers
routerUse((e) => {
    try {
        const header = e.response.header()
        header.set('X-Content-Type-Options', 'nosniff')
        header.set('X-Frame-Options', 'SAMEORIGIN')
        header.set('Referrer-Policy', 'strict-origin-when-cross-origin')

        const path = String(e?.request?.url?.path || e?.request?.url || '')
        if (
            path.startsWith('/api/files/') ||
            /\.(webp|png|jpg|jpeg|gif|svg|ico|woff2)$/i.test(path)
        ) {
            header.set('Cache-Control', 'public, max-age=31536000, immutable')
        }
    } catch (_) {}
    return e.next()
})

// Topic-specific RSS feed aliases and canonical sitemap redirects
routerAdd('GET', '/albums/rss.xml', (e) =>
    e.redirect(301, '/rss.xml?topic=albums')
)
routerAdd('GET', '/sitemap', (e) => e.redirect(301, '/sitemap.xml'))
routerAdd('GET', '/sitemap_index.xml', (e) =>
    e.redirect(301, '/sitemap-index.xml')
)

routerAdd('POST', '/api/album-download-token', (e) => {
    const body = e.requestInfo()?.body || {}
    const albumId = String(body.albumId || '').trim()
    const token = String(body.token || '').trim()
    if (!albumId) {
        return e.json(400, { error: 'Missing albumId' })
    }

    const { getPostById } = require(`${__hooks}/pages/utils/pocket.js`)
    const { verifyTurnstileToken, issueDownloadToken } = require(
        `${__hooks}/pages/utils/turnstile.js`
    )

    let post = null
    try {
        post = getPostById(false, albumId)
    } catch (_) {
        post = null
    }
    if (!post) {
        return e.json(404, { error: 'Album not found' })
    }

    const remoteIp = typeof e.realIP === 'function' ? e.realIP() : ''
    const verification = verifyTurnstileToken(token, remoteIp)
    if (!verification.success) {
        return e.json(403, {
            error: 'Turnstile verification failed',
            errorCodes: verification.errorCodes,
        })
    }

    const downloadToken = issueDownloadToken(albumId)
    return e.json(200, { ok: true, downloadToken })
})

routerAdd('GET', '/api/album-photo', (e) => {
    const query = e.requestInfo()?.query || {}
    const postId = String(query.id || '').trim()
    const idx = parseInt(query.index, 10)
    if (!postId || Number.isNaN(idx) || idx < 0) {
        return e.json(400, { error: 'Invalid album photo request' })
    }

    const { getTurnstileSecretKey, validateDownloadToken } = require(
        `${__hooks}/pages/utils/turnstile.js`
    )
    if (
        getTurnstileSecretKey() &&
        !validateDownloadToken(query.downloadToken, postId)
    ) {
        return e.json(403, { error: 'Turnstile verification required' })
    }

    const { getPostById } = require(`${__hooks}/pages/utils/pocket.js`)
    const { getRecordString } = require(`${__hooks}/pages/utils/format.js`)
    const { fetchAlbumImages } = require(
        `${__hooks}/pages/utils/albumScraper.js`
    )
    const { isSafeExternalUrl, extractDownloadFilename } = require(
        `${__hooks}/pages/utils/http.js`
    )
    const MAX_ALBUM_PHOTO_BYTES = 50 * 1024 * 1024
    let post = null
    try {
        post = getPostById(false, postId)
    } catch (err) {
        if (typeof $app !== 'undefined' && $app?.logger) {
            $app.logger().warn(
                'Failed to look up album for photo proxy',
                'id',
                postId,
                'error',
                err
            )
        }
        post = null
    }
    if (!post) {
        return e.json(404, { error: 'Album not found' })
    }

    const immichUrl = getRecordString(post, 'immichUrl')
    const googlePhotosUrl = getRecordString(post, 'googlePhotosUrl')
    const images =
        googlePhotosUrl || immichUrl
            ? fetchAlbumImages(googlePhotosUrl, immichUrl)
            : []
    const targetUrl = images[idx]?.downloadUrl || images[idx]?.fullUrl
    if (!targetUrl || !isSafeExternalUrl(targetUrl)) {
        return e.json(404, { error: 'Photo not found' })
    }

    let usedUrl = targetUrl
    let res = null
    try {
        res = $http.send({ url: targetUrl, method: 'GET', timeout: 30 })
    } catch (err) {
        if (typeof $app !== 'undefined' && $app?.logger) {
            $app.logger().warn(
                'Album photo fetch failed',
                'url',
                targetUrl,
                'error',
                err
            )
        }
        res = null
    }
    const fallbackUrl = images[idx]?.fullUrl
    if (
        (!res || res.statusCode < 200 || res.statusCode >= 400 || !res.body) &&
        fallbackUrl &&
        fallbackUrl !== targetUrl &&
        isSafeExternalUrl(fallbackUrl)
    ) {
        usedUrl = fallbackUrl
        try {
            res = $http.send({ url: fallbackUrl, method: 'GET', timeout: 30 })
        } catch (err) {
            if (typeof $app !== 'undefined' && $app?.logger) {
                $app.logger().warn(
                    'Album photo fallback fetch failed',
                    'url',
                    fallbackUrl,
                    'error',
                    err
                )
            }
            res = null
        }
    }
    if (!res || res.statusCode < 200 || res.statusCode >= 400 || !res.body) {
        return e.json(502, { error: 'Failed to fetch photo' })
    }
    if (res.body.length > MAX_ALBUM_PHOTO_BYTES) {
        return e.json(413, { error: 'Photo exceeds maximum allowed size' })
    }

    const contentType =
        res.headers?.['content-type']?.[0] ||
        res.headers?.['Content-Type']?.[0] ||
        'image/jpeg'
    const resolvedFilename = extractDownloadFilename(res.headers, usedUrl)
    if (resolvedFilename) {
        e.response
            .header()
            .set(
                'Content-Disposition',
                `attachment; filename="${resolvedFilename}"`
            )
    }
    e.response.header().set('Cache-Control', 'public, max-age=3600')
    return e.blob(200, contentType, res.body)
})

routerAdd(
    'GET',
    '/api/google-oauth/status',
    (e) => {
        const { getConfigValue } = require(`${__hooks}/pages/utils/pocket.js`)
        const syncUrls = getConfigValue('ALBUM_SYNC_URLS', 'ALBUM_SYNC_URLS')
        const syncEnabled =
            String(
                getConfigValue('ALBUM_SYNC_ENABLED', 'ALBUM_SYNC_ENABLED') ||
                    'true'
            ).toLowerCase() !== 'false'
        return e.json(200, {
            ok: true,
            syncUrls: syncUrls || '',
            syncEnabled,
        })
    },
    $apis.requireSuperuserAuth()
)

routerAdd(
    'POST',
    '/api/google-oauth/config',
    (e) => {
        const { setAdminSetting } = require(`${__hooks}/pages/utils/pocket.js`)
        const body = e.requestInfo()?.body || {}
        if (typeof body.syncUrls === 'string') {
            setAdminSetting('ALBUM_SYNC_URLS', body.syncUrls.trim(), 'sync')
        }
        if (typeof body.syncEnabled === 'boolean') {
            setAdminSetting(
                'ALBUM_SYNC_ENABLED',
                body.syncEnabled ? 'true' : 'false',
                'sync'
            )
        }
        return e.json(200, { ok: true })
    },
    $apis.requireSuperuserAuth()
)

routerAdd(
    'POST',
    '/api/sync-albums',
    (e) => {
        const { syncConfiguredAlbums } = require(
            `${__hooks}/pages/utils/albumSync.js`
        )
        const summary = syncConfiguredAlbums()
        return e.json(200, Object.assign({ ok: true }, summary))
    },
    $apis.requireSuperuserAuth()
)

cronAdd('sync-google-albums', '0 */4 * * *', () => {
    const { getConfigValue } = require(`${__hooks}/pages/utils/pocket.js`)
    const enabled = getConfigValue('ALBUM_SYNC_ENABLED', 'ALBUM_SYNC_ENABLED')
    if (String(enabled).toLowerCase() === 'false') {
        return
    }
    const { syncConfiguredAlbums } = require(
        `${__hooks}/pages/utils/albumSync.js`
    )
    const summary = syncConfiguredAlbums()
    if (typeof $app !== 'undefined' && $app?.logger) {
        $app.logger().info(
            'Scheduled album sync completed',
            'refreshed',
            summary.refreshed,
            'created',
            summary.created,
            'updated',
            summary.updated,
            'skipped',
            summary.skipped,
            'errors',
            summary.errors.length
        )
    }
})

const DEV_RELOAD_BOOT_ID =
    Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)

function getFileMtimeMs(filePath) {
    try {
        const info = $os.stat(filePath)
        if (info && typeof info.modTime === 'function') {
            return Number(info.modTime().unixMilli()) || 0
        }
    } catch (_) {}
    return 0
}

routerAdd('GET', '/__dev/reload', (e) => {
    const { isDevEnv } = require(`${__hooks}/pages/utils/pocket.js`)
    if (!isDevEnv()) {
        return e.json(404, { error: 'Not found' })
    }

    const header = e.response.header()
    header.set('Content-Type', 'text/event-stream')
    header.set('Cache-Control', 'no-cache, no-transform')
    header.set('Connection', 'keep-alive')
    header.set('X-Accel-Buffering', 'no')

    const cssPath = `${__hooks}/pages/app.css`
    const jsPath = `${__hooks}/../pb_public/js/app.bundle.min.js`
    let lastCssMtime = getFileMtimeMs(cssPath)
    let lastJsMtime = getFileMtimeMs(jsPath)

    try {
        e.response.write(`event: hello\ndata: ${DEV_RELOAD_BOOT_ID}\n\n`)
        e.flush()
    } catch (_) {
        return
    }

    for (let tick = 0; tick < 600; tick++) {
        sleep(300)
        try {
            if (e.request?.context()?.err()) break

            const nextCssMtime = getFileMtimeMs(cssPath)
            if (nextCssMtime && nextCssMtime !== lastCssMtime) {
                lastCssMtime = nextCssMtime
                e.response.write(`event: css\ndata: ${nextCssMtime}\n\n`)
                e.flush()
            }

            const nextJsMtime = getFileMtimeMs(jsPath)
            if (nextJsMtime && nextJsMtime !== lastJsMtime) {
                lastJsMtime = nextJsMtime
                e.response.write(`event: reload\ndata: ${nextJsMtime}\n\n`)
                e.flush()
            }

            if (tick % 50 === 49) {
                e.response.write(': ping\n\n')
                e.flush()
            }
        } catch (_) {
            break
        }
    }
})
