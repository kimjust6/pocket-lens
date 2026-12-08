/**
 * Decode raw HTTP response bodies (string, Uint8Array, or byte array) to UTF-8 text.
 * @param {string|Uint8Array|number[]|null|undefined} rawBody
 * @returns {string}
 */
function decodeHttpBody(rawBody) {
    if (rawBody == null) {
        return ''
    }

    if (typeof rawBody === 'string') {
        return rawBody
    }

    if (typeof TextDecoder !== 'undefined' && rawBody instanceof Uint8Array) {
        try {
            return new TextDecoder().decode(rawBody)
        } catch (_) {
            return String(rawBody)
        }
    }

    if (Array.isArray(rawBody)) {
        try {
            if (typeof TextDecoder !== 'undefined') {
                return new TextDecoder().decode(Uint8Array.from(rawBody))
            }
        } catch (_) {
            return rawBody.map((value) => String.fromCharCode(value)).join('')
        }
        return rawBody.map((value) => String.fromCharCode(value)).join('')
    }

    return String(rawBody)
}

/**
 * Validate that a URL is a public http(s) URL (blocks loopback, link-local, and private RFC1918/ULA hosts).
 * @param {string} rawUrl
 * @returns {boolean}
 */
function isSafeExternalUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return false
    const trimmed = rawUrl.trim()
    const match = trimmed.match(/^https?:\/\/([^/?#]+)/i)
    if (!match) return false
    const authority = match[1]
    if (authority.includes('@')) return false

    let host = authority
    if (host.startsWith('[')) {
        const endBracket = host.indexOf(']')
        if (endBracket === -1) return false
        host = host.slice(1, endBracket)
    } else {
        host = host.split(':')[0]
    }
    host = host.toLowerCase()
    if (
        !host ||
        host === 'localhost' ||
        host.endsWith('.localhost') ||
        host.endsWith('.local') ||
        host.endsWith('.internal')
    ) {
        return false
    }
    if (host === '::1' || host === '::' || /^(fc|fd|fe80)/i.test(host)) {
        return false
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
    if (ipv4) {
        const octets = ipv4.slice(1).map((n) => parseInt(n, 10))
        if (octets.some((n) => n < 0 || n > 255)) return false
        const [a, b] = octets
        if (a === 0 || a === 10 || a === 127) return false
        if (a === 169 && b === 254) return false
        if (a === 172 && b >= 16 && b <= 31) return false
        if (a === 192 && b === 168) return false
        if (a === 100 && b >= 64 && b <= 127) return false
    }
    return true
}

/**
 * Validate that a URL is a public http(s) URL (blocks loopback, link-local, and private RFC1918/ULA hosts).
 * @param {string} rawUrl
 * @returns {boolean}
 */
function isSafeExternalUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return false
    const trimmed = rawUrl.trim()
    const match = trimmed.match(/^https?:\/\/([^/?#]+)/i)
    if (!match) return false
    const authority = match[1]
    if (authority.includes('@')) return false

    let host = authority
    if (host.startsWith('[')) {
        const endBracket = host.indexOf(']')
        if (endBracket === -1) return false
        host = host.slice(1, endBracket)
    } else {
        host = host.split(':')[0]
    }
    host = host.toLowerCase()
    if (
        !host ||
        host === 'localhost' ||
        host.endsWith('.localhost') ||
        host.endsWith('.local') ||
        host.endsWith('.internal')
    ) {
        return false
    }
    if (host === '::1' || host === '::' || /^(fc|fd|fe80)/i.test(host)) {
        return false
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
    if (ipv4) {
        const octets = ipv4.slice(1).map((n) => parseInt(n, 10))
        if (octets.some((n) => n < 0 || n > 255)) return false
        const [a, b] = octets
        if (a === 0 || a === 10 || a === 127) return false
        if (a === 169 && b === 254) return false
        if (a === 172 && b >= 16 && b <= 31) return false
        if (a === 192 && b === 168) return false
        if (a === 100 && b >= 64 && b <= 127) return false
    }
    return true
}

/**
 * Sanitize a candidate download filename so it contains no path separators or control characters.
 * @param {string} rawName
 * @returns {string}
 */
function sanitizeDownloadFilename(rawName) {
    if (typeof rawName !== 'string') return ''
    const base = rawName.split(/[\\/]/).pop() || ''
    const clean = base
        .replace(/[\x00-\x1f\x7f"]/g, '')
        .replace(/^\.+/, '')
        .trim()
    if (!clean || clean === '.' || clean === '..') return ''
    return clean
}

/**
 * Extract an original filename from HTTP response headers (`Content-Disposition`) or a fallback URL.
 * @param {Object} headers
 * @param {string} [fallbackUrl]
 * @returns {string}
 */
function extractDownloadFilename(headers, fallbackUrl = '') {
    if (headers && typeof headers === 'object') {
        const key = Object.keys(headers).find(
            (k) => k.toLowerCase() === 'content-disposition'
        )
        const rawHeader = key ? headers[key] : ''
        const disposition = Array.isArray(rawHeader)
            ? String(rawHeader[0] || '')
            : String(rawHeader || '')

        const utf8Match = disposition.match(
            /filename\*=(?:UTF-8''|utf-8'')([^;\r\n]+)/i
        )
        if (utf8Match) {
            try {
                const decoded = decodeURIComponent(
                    utf8Match[1].trim().replace(/^["']|["']$/g, '')
                )
                const clean = sanitizeDownloadFilename(decoded)
                if (clean) return clean
            } catch (_) {}
        }

        const plainMatch = disposition.match(/filename="?([^";\r\n]+)"?/i)
        if (plainMatch) {
            const clean = sanitizeDownloadFilename(plainMatch[1])
            if (clean) return clean
        }
    }

    if (typeof fallbackUrl === 'string' && fallbackUrl) {
        const withoutQuery = fallbackUrl.split(/[?#]/)[0] || ''
        const segment = withoutQuery.split('/').pop() || ''
        if (/\.[a-z0-9]{2,5}$/i.test(segment)) {
            try {
                const clean = sanitizeDownloadFilename(
                    decodeURIComponent(segment)
                )
                if (clean) return clean
            } catch (_) {
                const clean = sanitizeDownloadFilename(segment)
                if (clean) return clean
            }
        }
    }

    return ''
}

module.exports = {
    decodeHttpBody,
    isSafeExternalUrl,
    sanitizeDownloadFilename,
    extractDownloadFilename,
}
