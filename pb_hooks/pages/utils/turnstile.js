const { getConfigValue, createTtlCache, isDevEnv } = require('./pocket.js')
const { decodeHttpBody } = require('./http.js')

const TURNSTILE_VERIFY_URL =
    'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const DOWNLOAD_TOKEN_TTL_MS = 10 * 60 * 1000
const DEV_TEST_SITE_KEY = '1x00000000000000000000AA'
const DEV_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA'
const downloadAuthCache = createTtlCache(DOWNLOAD_TOKEN_TTL_MS, 500)

/**
 * Resolve the public Cloudflare Turnstile site key from env or admin_settings.
 * Falls back to Cloudflare's official visible test key when APP_ENV=dev.
 * @returns {string}
 */
function getTurnstileSiteKey() {
    const configured = getConfigValue(
        'TURNSTILE_SITE_KEY',
        'TURNSTILE_SITE_KEY'
    )
    if (configured) return configured
    return isDevEnv() ? DEV_TEST_SITE_KEY : ''
}

/**
 * Resolve the private Cloudflare Turnstile secret key from env or admin_settings.
 * Falls back to Cloudflare's official test secret key when APP_ENV=dev.
 * @returns {string}
 */
function getTurnstileSecretKey() {
    const configured = getConfigValue(
        'TURNSTILE_SECRET_KEY',
        'SECRET_TURNSTILE_KEY'
    )
    if (configured) return configured
    return isDevEnv() ? DEV_TEST_SECRET_KEY : ''
}

/**
 * Verify a Cloudflare Turnstile response token via the siteverify API.
 * @param {string} token
 * @param {string} [remoteIp]
 * @param {{ secret?: string, httpSend?: Function }} [deps]
 * @returns {{ success: boolean, errorCodes: string[] }}
 */
function verifyTurnstileToken(token, remoteIp = '', deps = {}) {
    const secret =
        deps.secret !== undefined ? deps.secret : getTurnstileSecretKey()
    if (!secret) {
        return { success: true, errorCodes: [] }
    }
    const cleanToken = String(token || '').trim()
    if (!cleanToken) {
        return { success: false, errorCodes: ['missing-input-response'] }
    }

    const httpSend =
        deps.httpSend ||
        (typeof $http !== 'undefined' && $http?.send
            ? $http.send.bind($http)
            : null)
    if (!httpSend) {
        return { success: false, errorCodes: ['http-unavailable'] }
    }

    const body = {
        secret,
        response: cleanToken,
    }
    if (remoteIp) {
        body.remoteip = String(remoteIp)
    }

    try {
        const res = httpSend({
            url: TURNSTILE_VERIFY_URL,
            method: 'POST',
            body: JSON.stringify(body),
            timeout: 10,
            headers: {
                'Content-Type': 'application/json',
            },
        })
        if (!res || res.statusCode < 200 || res.statusCode >= 400) {
            return { success: false, errorCodes: ['siteverify-http-error'] }
        }
        const parsed =
            res.json && typeof res.json === 'object'
                ? res.json
                : JSON.parse(
                      typeof res.raw === 'string' && res.raw
                          ? res.raw
                          : decodeHttpBody(res.body) || '{}'
                  )
        return {
            success: !!parsed.success,
            errorCodes: Array.isArray(parsed['error-codes'])
                ? parsed['error-codes']
                : [],
        }
    } catch (err) {
        if (typeof $app !== 'undefined' && $app?.logger) {
            $app.logger().warn('Turnstile verification failed', 'error', err)
        }
        return { success: false, errorCodes: ['siteverify-exception'] }
    }
}

/**
 * Generate a random download authorization token scoped to a single album.
 * @param {string} albumId
 * @param {{ randomToken?: Function, cache?: Object }} [deps]
 * @returns {string}
 */
function issueDownloadToken(albumId, deps = {}) {
    const cache = deps.cache || downloadAuthCache
    let token = ''
    if (typeof deps.randomToken === 'function') {
        token = deps.randomToken()
    } else if (
        typeof $security !== 'undefined' &&
        typeof $security.randomString === 'function'
    ) {
        token = $security.randomString(32)
    } else {
        token =
            Math.random().toString(36).slice(2) +
            Math.random().toString(36).slice(2)
    }
    cache.set(token, { albumId: String(albumId) })
    return token
}

/**
 * Validate a download authorization token for the requested album.
 * @param {string} token
 * @param {string} albumId
 * @param {{ cache?: Object }} [deps]
 * @returns {boolean}
 */
function validateDownloadToken(token, albumId, deps = {}) {
    if (!token || !albumId) return false
    const cache = deps.cache || downloadAuthCache
    const entry = cache.get(String(token))
    return !!entry && entry.albumId === String(albumId)
}

module.exports = {
    getTurnstileSiteKey,
    getTurnstileSecretKey,
    verifyTurnstileToken,
    issueDownloadToken,
    validateDownloadToken,
}
