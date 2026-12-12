const { DEFAULT_BASE_URL, getPostTypeConfig } = require('./constants.js')

const MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
]

/**
 * Format a Date as `Mon DD, YYYY`, returning `""` for invalid dates.
 * @param {Date} date
 * @returns {string}
 */
function formatDateTime(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
        return ''
    }
    const month = MONTHS[date.getMonth()]
    const day = date.getDate().toString().padStart(2, '0')
    const year = date.getFullYear()
    return `${month} ${day}, ${year}`
}

/**
 * Safely read a string field from either a PocketBase Record or a plain JS object.
 * @param {Object|null|undefined} record
 * @param {string} field
 * @returns {string}
 */
function getRecordString(record, field) {
    if (!record) return ''
    if (typeof record.getString === 'function') {
        return record.getString(field) || ''
    }
    const val = record[field]
    return val == null ? '' : String(val)
}

/**
 * Resolve the canonical site base URL from PocketBase settings, optional override, or fallback constant.
 * @param {string} [overrideUrl]
 * @returns {string}
 */
function getBaseUrl(overrideUrl = '') {
    try {
        if (typeof $app !== 'undefined' && $app?.settings) {
            const meta = $app.settings()?.meta
            const appUrl = meta?.appURL || meta?.appUrl
            if (appUrl) {
                return appUrl.replace(/\/+$/, '')
            }
        }
    } catch (err) {
        if (typeof $app !== 'undefined' && $app?.logger) {
            $app.logger().error(
                'Error getting appURL from settings',
                'error',
                err
            )
        }
    }
    if (overrideUrl && typeof overrideUrl === 'string') {
        return overrideUrl.replace(/\/+$/, '')
    }
    return DEFAULT_BASE_URL
}

/**
 * Build the PocketBase file URL for a record's cover image, or `null`.
 * @param {Object} album
 * @returns {string|null}
 */
function getImageUrl(album) {
    if (!album) return null

    const coverImage = getRecordString(album, 'coverImage')
    const collectionId =
        album.collectionId ||
        getRecordString(album, 'collectionId') ||
        album.collection?.()?.id
    const id = album.id

    if (coverImage && collectionId && id) {
        return `${getBaseUrl()}/api/files/${collectionId}/${id}/${coverImage}`
    }
    return null
}

/**
 * Convert a post title to a URL-safe slug.
 * @param {string} title
 * @returns {string}
 */
function slugifyTitle(title) {
    if (!title) return ''
    return title
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase()
}

/**
 * Build the canonical relative URL path for an album.
 * @param {string} id
 * @param {string} title
 * @param {boolean} isClimbing
 * @returns {string}
 */
function getPostUrl(id, title, isClimbing) {
    const slug = slugifyTitle(title)
    const { routePrefix } = getPostTypeConfig(isClimbing)
    return `${routePrefix}/${encodeURIComponent(slug)}/${id}`
}

/**
 * Resolve the primary publish/log date string for a post record.
 * @param {Object} record
 * @param {boolean} isClimbing
 * @returns {string}
 */
function getPostDateRaw(record, isClimbing) {
    const { dateField } = getPostTypeConfig(isClimbing)
    return (
        getRecordString(record, dateField) || getRecordString(record, 'created')
    )
}

/**
 * Escape special XML characters for safe embedding outside CDATA.
 * @param {string} value
 * @returns {string}
 */
function escapeXml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
}

/**
 * Safely embed arbitrary text/HTML inside an XML CDATA section by splitting `]]>`.
 * @param {string} value
 * @returns {string}
 */
function escapeCdata(value) {
    return String(value ?? '').replace(/\]\]>/g, ']]]]><![CDATA[>')
}

/**
 * Clean HTML for card previews and meta descriptions.
 * @param {string} html
 * @returns {string}
 */
function extractPreviewText(html) {
    if (!html || typeof html !== 'string') return ''

    let clean = html
    let prev = ''
    while (clean !== prev) {
        prev = clean
        clean = clean.replace(/^\s*<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/gi, '')
        clean = clean.replace(
            /^\s*(?:<p[^>]*>\s*)?(?:<strong[^>]*>[\s\S]*?<\/strong>|<b[^>]*>[\s\S]*?<\/b>)\s*:?\s*/gi,
            ''
        )
    }

    clean = clean.replace(/<[^>]*>/g, '')

    clean = clean
        .replace(/&nbsp;/gi, ' ')
        .replace(/&#160;/g, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/g, "'")
        .replace(/&[a-z0-9#]+;/gi, ' ')

    return clean.replace(/\s+/g, ' ').trim()
}

/**
 * Compute word count and formatted reading time from a post record's content fields.
 * @param {Object} record
 * @param {boolean} isClimbing
 * @returns {{ wordCount: number, readMinutes: number, readingTime: string }}
 */
function getReadingStats(record, isClimbing, precomputedLeadText = null) {
    const { contentFields } = getPostTypeConfig(isClimbing)
    let cleanFull = ''
    if (precomputedLeadText !== null) {
        const extraFields = contentFields.slice(1)
        const extraClean = extraFields.length
            ? extractPreviewText(
                  extraFields
                      .map((field) => getRecordString(record, field))
                      .join(' ')
              )
            : ''
        cleanFull = extraClean
            ? `${precomputedLeadText} ${extraClean}`
            : precomputedLeadText
    } else {
        const rawContent = contentFields
            .map((field) => getRecordString(record, field))
            .join(' ')
        cleanFull = extractPreviewText(rawContent)
    }
    const wordCount = cleanFull
        ? cleanFull.trim().split(/\s+/).filter(Boolean).length
        : 0
    const readMinutes = Math.max(1, Math.ceil(wordCount / 200))
    return {
        wordCount,
        readMinutes,
        readingTime: `${readMinutes} min read`,
    }
}

/**
 * Safely convert a date value to an ISO-8601 string, returning `null` if invalid.
 * @param {string|Date|number|null|undefined} rawDate
 * @returns {string|null}
 */
function safeToIsoString(rawDate) {
    if (!rawDate) return null
    const d = rawDate instanceof Date ? rawDate : new Date(rawDate)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/**
 * Strip dangerous tags, inline event handlers, and unsafe URI schemes from post HTML.
 * @param {string} html
 * @returns {string}
 */
function sanitizeHtml(html) {
    if (!html || typeof html !== 'string') return ''
    return html
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
        .replace(/<embed\b[^>]*>/gi, '')
        .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, '')
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
        .replace(/<math\b[^>]*>[\s\S]*?<\/math>/gi, '')
        .replace(
            /<iframe\b(?![^>]*\bsrc=["']https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/)[^>]*>[\s\S]*?<\/iframe>/gi,
            ''
        )
        .replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(
            /\b(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*'|[^\s>]*\b(?:javascript|vbscript|data):[^\s>]*)/gi,
            '$1="#"'
        )
}

/**
 * Sanitize inline SVG markup for social link icons, stripping scripts and unsafe tags/attributes.
 * @param {string} raw
 * @returns {string}
 */
function sanitizeSvg(raw) {
    if (!raw || typeof raw !== 'string') return ''
    const trimmed = raw.trim()
    const match = trimmed.match(/<svg\b[\s\S]*?<\/svg>/i)
    if (!match) return ''
    return match[0]
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
        .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
        .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
        .replace(/<embed\b[^>]*>/gi, '')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<use\b[^>]*\/?>/gi, '')
        .replace(/<image\b[^>]*\/?>/gi, '')
        .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(
            /\b(?:href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data):[^"]*"|'\s*(?:javascript|vbscript|data):[^']*'|[^\s>]*\b(?:javascript|vbscript|data):[^\s>]*)/gi,
            ''
        )
}

/**
 * Rewrite YouTube embeds to youtube-nocookie with responsive aspect-ratio styles.
 * @param {string} s
 * @returns {string}
 */
function toNoCookie(s) {
    if (!s || typeof s !== 'string') return ''
    return sanitizeHtml(s)
        .replace(
            /https?:\/\/(www\.)?youtube\.com\/embed\//g,
            'https://www.youtube-nocookie.com/embed/'
        )
        .replace(/<iframe([^>]*?)>/gi, (match, attrs) => {
            const isYT = /youtube(-nocookie)?\.com\/embed\//.test(match)
            if (!isYT) return match

            let cleanAttrs = attrs.replace(/\s+sandbox="[^"]*"/gi, '')
            cleanAttrs +=
                ' sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"'

            const wMatch = cleanAttrs.match(/\bwidth=["']?(\d+)/i)
            const hMatch = cleanAttrs.match(/\bheight=["']?(\d+)/i)
            const width = wMatch ? parseInt(wMatch[1], 10) : null
            const height = hMatch ? parseInt(hMatch[1], 10) : null

            let isVertical = false
            let aspectRatio = '16 / 9'
            if (width && height && height > width) {
                isVertical = true
                aspectRatio = `${width} / ${height}`
            } else if (width && height) {
                aspectRatio = `${width} / ${height}`
            }

            if (!/\btitle=/i.test(cleanAttrs)) {
                cleanAttrs = ' title="YouTube video player"' + cleanAttrs
            }
            if (!/\ballow=/i.test(cleanAttrs)) {
                cleanAttrs +=
                    ' allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"'
            }
            if (!/\ballowfullscreen\b/i.test(cleanAttrs)) {
                cleanAttrs += ' allowfullscreen'
            }
            if (!/\bloading=/i.test(cleanAttrs)) {
                cleanAttrs += ' loading="lazy"'
            }

            const styleMatch = cleanAttrs.match(/\bstyle=["']([^"']*)["']/i)
            let styleContent = styleMatch ? styleMatch[1].trim() : ''
            if (styleContent && !styleContent.endsWith(';')) styleContent += ';'

            styleContent = styleContent
                .replace(/(?:^|;)\s*display:[^;]+;?/gi, ';')
                .replace(/(?:^|;)\s*margin-left:[^;]+;?/gi, ';')
                .replace(/(?:^|;)\s*margin-right:[^;]+;?/gi, ';')
                .replace(/(?:^|;)\s*max-width:[^;]+;?/gi, ';')
                .replace(/(?:^|;)\s*width:[^;]+;?/gi, ';')
                .replace(/(?:^|;)\s*height:[^;]+;?/gi, ';')
                .replace(/(?:^|;)\s*aspect-ratio:[^;]+;?/gi, ';')
                .replace(/;+/g, ';')
                .trim()
            if (styleContent.startsWith(';'))
                styleContent = styleContent.slice(1).trim()

            const maxWidthVal = isVertical
                ? `min(100%, ${width || 400}px)`
                : '100%'
            const responsiveStyles = `max-width: ${maxWidthVal}; width: 100%; height: auto; aspect-ratio: ${aspectRatio}; display: block; margin-left: auto; margin-right: auto;`
            const finalStyle = styleContent
                ? `${styleContent} ${responsiveStyles}`
                : responsiveStyles

            if (styleMatch) {
                cleanAttrs = cleanAttrs.replace(
                    /\bstyle=["'][^"']*["']/i,
                    `style="${finalStyle}"`
                )
            } else {
                cleanAttrs += ` style="${finalStyle}"`
            }

            return `<iframe${cleanAttrs}>`
        })
}

/**
 * Extract raw tag/attribute strings from an album record.
 * @param {Object} record
 * @param {boolean} itemIsClimbing
 * @param {boolean} [includeLocation=false]
 * @returns {string[]}
 */
function extractPostTags(record) {
    if (!record) return []
    const rawTags = getRecordString(record, 'tags')
    if (!rawTags) return []
    return rawTags
        .split(';')
        .map((t) => t.trim())
        .filter(Boolean)
}

/**
 * Extract structured tag/attribute badges from an album record.
 * @param {Object} record
 * @returns {Array<{text: string, query: string}>}
 */
function extractPostBadges(record) {
    return extractPostTags(record).map((tag) => ({ text: tag, query: tag }))
}

/**
 * Resolve a thumbnail or full-size image URL for an album record.
 * @param {Object} record
 * @param {boolean} _unused
 * @param {string} thumbSpec
 * @returns {string|null}
 */
function resolvePostImage(record, _unused, thumbSpec) {
    const rawImg = getImageUrl(record)
    if (rawImg) {
        return `${rawImg}?thumb=${thumbSpec}`
    }
    return null
}

/**
 * Build a responsive `srcset` string from PocketBase's registered thumbnail widths.
 * @param {Object} record
 * @returns {string|null}
 */
function resolvePostImageSrcset(record) {
    const rawImg = getImageUrl(record)
    if (!rawImg) return null
    return `${rawImg}?thumb=350x0 350w, ${rawImg}?thumb=800x0 800w, ${rawImg}?thumb=1000x0 1000w`
}

/**
 * Normalize an `album` or `climbing_posts` record into a uniform domain object (LSP).
 * @param {Object} record
 * @param {boolean|string} [typeOrBool]
 * @returns {Object|null}
 */
function normalizePostRecord(record) {
    if (!record) return null
    const postType = 'albums'
    const isClimbing = false
    const title = record.getString('title') || ''
    const dateRaw = getPostDateRaw(record, false)
    const updatedRaw = record.getString('updated') || ''

    return {
        id: record.id,
        postType,
        isClimbing,
        title,
        slug: slugifyTitle(title),
        dateRaw,
        updatedRaw,
        leadContent: record.getString('description') || '',
        secondaryContent: record.getString('content') || '',
        description: record.getString('description') || '',
        content: record.getString('content') || '',
        coverImageAlt: record.getString('coverImageAlt') || title || null,
        location: isClimbing ? record.getString('location') || null : null,
        rawRecord: record,
    }
}

module.exports = {
    formatDateTime,
    safeToIsoString,
    sanitizeHtml,
    sanitizeSvg,
    getRecordString,
    getBaseUrl,
    getImageUrl,
    slugifyTitle,
    getPostUrl,
    getPostDateRaw,
    escapeXml,
    escapeCdata,
    extractPreviewText,
    getReadingStats,
    toNoCookie,
    extractPostTags,
    extractPostBadges,
    resolvePostImage,
    resolvePostImageSrcset,
    normalizePostRecord,
}
