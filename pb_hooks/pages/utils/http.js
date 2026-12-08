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

module.exports = {
    decodeHttpBody,
    isSafeExternalUrl,
}
