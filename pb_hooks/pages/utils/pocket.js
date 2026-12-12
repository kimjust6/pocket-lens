const {
    POCKET_ALBUMS,
    POCKET_DIARIES,
    POCKET_NAVBAR_LINKS,
    POCKET_FOOTER_LINKS,
    POCKET_SOCIAL_LINKS,
    POCKET_PAGES,
    POCKET_SITE_SETTINGS,
    POCKET_COLLECTION_ADMIN_SETTINGS,
    AUTHOR_SHORT_NAME,
    DEFAULT_SITE_SETTINGS,
    STATIC_PAGES,
    getPostTypeConfig,
} = require('./constants')
const { decodeHttpBody } = require('./http')
const { sanitizeHtml, sanitizeSvg } = require('./format')

/**
 * Create a lightweight bounded in-memory TTL cache keyed by string.
 * @param {number} [ttlMs=60000]
 * @param {number} [maxSize=200]
 */
function createTtlCache(ttlMs = 60 * 1000, maxSize = 200) {
    const store = new Map()
    return {
        get(key) {
            const entry = store.get(key)
            if (!entry) return undefined
            if (Date.now() - entry.ts < ttlMs) {
                return entry.value
            }
            store.delete(key)
            return undefined
        },
        set(key, value) {
            if (store.has(key)) {
                store.delete(key)
            }
            store.set(key, { value, ts: Date.now() })
            while (store.size > maxSize) {
                const oldestKey = store.keys().next().value
                store.delete(oldestKey)
            }
        },
    }
}

const adminSettingCache = createTtlCache(60 * 1000)

/**
 * Read a setting value from PocketBase `admin_settings` by key (with 60s in-memory TTL cache).
 * @param {string} key
 * @returns {string|null}
 */
function getAdminSetting(key) {
    if (!key || typeof $app === 'undefined') {
        return null
    }
    const cached = adminSettingCache.get(key)
    if (cached !== undefined) {
        return cached
    }

    const record = new Record()
    try {
        $app.recordQuery(POCKET_COLLECTION_ADMIN_SETTINGS)
            .andWhere($dbx.hashExp({ key }))
            .limit(1)
            .one(record)
    } catch (err) {
        $app.logger().error('Error querying admin settings:', 'error', err)
        return null
    }
    const val = record.get('value') ?? null
    adminSettingCache.set(key, val)
    return val
}

/**
 * Create or update a setting value in PocketBase `admin_settings` and refresh the cache.
 * @param {string} key
 * @param {string} value
 * @param {string} [category='sync']
 * @returns {boolean}
 */
function setAdminSetting(key, value, category = 'sync') {
    if (!key || typeof $app === 'undefined') {
        return false
    }
    const cleanKey = String(key).trim()
    const cleanVal = String(value ?? '')
    let record = null
    try {
        record = $app.findFirstRecordByData(
            POCKET_COLLECTION_ADMIN_SETTINGS,
            'key',
            cleanKey
        )
    } catch (_) {
        record = null
    }
    if (!record && typeof Record !== 'undefined') {
        const col = $app.findCollectionByNameOrId(
            POCKET_COLLECTION_ADMIN_SETTINGS
        )
        record = new Record(col)
        record.set('key', cleanKey)
    }
    if (!record) return false
    if (category) {
        record.set('category', String(category))
    }
    record.set('value', cleanVal)
    $app.save(record)
    adminSettingCache.set(cleanKey, cleanVal)
    return true
}

let dotEnvCache = null

/**
 * Parse `.env` once in PocketBase runtime so config values work even when
 * `pocketbase serve` is started without a shell wrapper sourcing `.env`.
 * @returns {Record<string, string>}
 */
function readPocketBaseDotEnv() {
    if (dotEnvCache !== null) return dotEnvCache
    dotEnvCache = {}
    if (typeof $os === 'undefined' || typeof $os.readFile !== 'function') {
        return dotEnvCache
    }
    const candidates = []
    if (typeof __hooks === 'string' && __hooks) {
        candidates.push(`${__hooks}/../.env`)
    }
    candidates.push('.env')
    for (const filePath of candidates) {
        try {
            const raw = decodeHttpBody($os.readFile(filePath))
            if (!raw) continue
            for (const line of raw.split(/\r?\n/)) {
                const trimmed = line.trim()
                if (!trimmed || trimmed.startsWith('#')) continue
                const eqIdx = trimmed.indexOf('=')
                if (eqIdx <= 0) continue
                const key = trimmed.slice(0, eqIdx).trim()
                let val = trimmed.slice(eqIdx + 1).trim()
                if (
                    (val.startsWith('"') && val.endsWith('"')) ||
                    (val.startsWith("'") && val.endsWith("'"))
                ) {
                    val = val.slice(1, -1)
                }
                if (key && !(key in dotEnvCache)) {
                    dotEnvCache[key] = val
                }
            }
            break
        } catch (_) {}
    }
    return dotEnvCache
}

/**
 * Resolve a configuration value from environment variables (or `.env` in PocketBase), falling back to `admin_settings`.
 * @param {string} envVarName
 * @param {string} [adminSettingKey]
 * @returns {string}
 */
function getConfigValue(envVarName, adminSettingKey = '') {
    try {
        if (
            envVarName &&
            typeof process !== 'undefined' &&
            process?.env?.[envVarName]
        ) {
            const trimmed = String(process.env[envVarName]).trim()
            if (trimmed) return trimmed
        }
    } catch (_) {}

    try {
        if (
            envVarName &&
            typeof $os !== 'undefined' &&
            typeof $os.getenv === 'function'
        ) {
            const osVal = String($os.getenv(envVarName) || '').trim()
            if (osVal) return osVal
        }
    } catch (_) {}

    try {
        if (envVarName && typeof $os !== 'undefined') {
            const dotEnvVal = String(
                readPocketBaseDotEnv()[envVarName] || ''
            ).trim()
            if (dotEnvVal) return dotEnvVal
        }
    } catch (_) {}

    if (adminSettingKey) {
        try {
            const dbVal = getAdminSetting(adminSettingKey)
            if (dbVal) return String(dbVal).trim()
        } catch (_) {}
    }

    return ''
}

/**
 * Resolve the application environment ('dev' or 'prod') from APP_ENV, defaulting to 'prod'.
 * @returns {'dev' | 'prod'}
 */
function getAppEnv() {
    const raw = getConfigValue('APP_ENV').toLowerCase()
    return raw === 'dev' || raw === 'development' ? 'dev' : 'prod'
}

/**
 * Return true when APP_ENV is configured for development.
 * @returns {boolean}
 */
function isDevEnv() {
    return getAppEnv() === 'dev'
}

/**
 * Shared paginated query helper that enforces `isDisplayed = true` and `page >= 1`.
 * @param {Object} opts
 * @returns {Object} Paginated result with `items`, `totalItems`, `totalPages`, `page`
 */
const getPaginatedRecords = ({
    collection,
    tableName,
    sort,
    page = 1,
    perPage = 6,
    filterClauses = [],
    filterParams = {},
    sqlConditions = [],
}) => {
    const safePage = Math.max(1, parseInt(page, 10) || 1)
    const safePerPage = Math.max(1, parseInt(perPage, 10) || 6)
    const offset = (safePage - 1) * safePerPage

    const filter = ['isDisplayed = true', ...filterClauses].join(' && ')
    const records = $app.findRecordsByFilter(
        collection,
        filter,
        sort,
        safePerPage,
        offset,
        filterParams
    )

    const countResult = arrayOf(new DynamicModel({ total: 0 }))
    const queryBuilder = $app
        .db()
        .select('COUNT(*) as total')
        .from(tableName)
        .where($dbx.exp('isDisplayed = 1'))

    sqlConditions.forEach(({ expr, params }) => {
        queryBuilder.andWhere($dbx.exp(expr, params))
    })

    queryBuilder.all(countResult)
    const totalItems = countResult[0]?.total || 0
    const totalPages = Math.ceil(totalItems / safePerPage)

    return {
        items: records || [],
        totalItems,
        totalPages,
        page: safePage,
    }
}

const getPostById = (postTypeOrBool, id) => {
    const { collection } = getPostTypeConfig(postTypeOrBool)
    return $app.findFirstRecordByFilter(
        collection,
        'id = {:id} && isDisplayed = true',
        { id }
    )
}

const getPostsByTitlePrefix = (postTypeOrBool, titlePrefix) => {
    const { collection, sort } = getPostTypeConfig(postTypeOrBool)
    return (
        $app.findRecordsByFilter(
            collection,
            'title ~ {:titlePrefix} && isDisplayed = true',
            sort,
            0,
            0,
            { titlePrefix }
        ) || []
    )
}

const getAllPosts = (postTypeOrBool, sortOverride = '') => {
    const { collection, sort } = getPostTypeConfig(postTypeOrBool)
    return (
        $app.findRecordsByFilter(
            collection,
            'isDisplayed = true',
            sortOverride || sort,
            0,
            0
        ) || []
    )
}

/**
 * Build matching PocketBase filter clauses and SQL COUNT conditions from a single field list,
 * preventing pagination counts from drifting out of sync with record queries.
 * @param {string[]} fields
 * @param {string} query
 * @returns {{ filterClause: string|null, filterParams: Object, sqlCondition: Object|null }}
 */
const buildSearchFilter = (fields, query) => {
    const words = String(query || '')
        .trim()
        .slice(0, 100)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 10)
    if (words.length === 0) {
        return { filterClause: null, filterParams: {}, sqlCondition: null }
    }

    const escapeLike = (str) => String(str).replace(/[\\%_]/g, '\\$&')
    const filterParams = {}
    const sqlParams = {}
    const pbWordClauses = []
    const sqlWordClauses = []

    words.forEach((word, i) => {
        const key = words.length > 1 ? `qw_${i}` : 'query'
        filterParams[key] = word
        sqlParams[key] = `%${escapeLike(word)}%`
        pbWordClauses.push(
            `(${fields.map((f) => `${f} ~ {:${key}}`).join(' || ')})`
        )
        sqlWordClauses.push(
            `(${fields.map((f) => `${f} LIKE {:${key}} ESCAPE '\\'`).join(' OR ')})`
        )
    })

    return {
        filterClause:
            pbWordClauses.length > 1
                ? `(${pbWordClauses.join(' && ')})`
                : pbWordClauses[0],
        filterParams,
        sqlCondition: {
            expr:
                sqlWordClauses.length > 1
                    ? `(${sqlWordClauses.join(' AND ')})`
                    : sqlWordClauses[0],
            params: sqlParams,
        },
    }
}

/**
 * Shared paginated post query by postType (`'albums'`), enforcing `isDisplayed = true`.
 */
function getPostsByType(
    postType,
    page = 1,
    perPage = 6,
    query = '',
    extraFilters = []
) {
    const cfg = getPostTypeConfig(postType)
    const filterClauses = []
    let filterParams = {}
    const sqlConditions = []

    if (query) {
        const search = buildSearchFilter(cfg.searchFields, query)
        if (search.filterClause) {
            filterClauses.push(search.filterClause)
            filterParams = Object.assign(filterParams, search.filterParams)
            sqlConditions.push(search.sqlCondition)
        }
    }

    extraFilters.forEach(({ pbClause, sqlExpr, params }) => {
        filterClauses.push(pbClause)
        Object.assign(filterParams, params)
        sqlConditions.push({ expr: sqlExpr, params })
    })

    return getPaginatedRecords({
        collection: cfg.collection,
        tableName: cfg.tableName,
        sort:
            postType === 'albums'
                ? resolveAlbumSort(getSiteSettings().album_sort)
                : cfg.sort,
        page,
        perPage,
        filterClauses,
        filterParams,
        sqlConditions,
    })
}

/**
 * Get a paginated list of albums using server-side $app
 * @param {number} page - Page number (1-indexed)
 * @param {number} perPage - Items per page
 * @param {string} query - Optional search query
 * @returns {object} Object with items array (Record objects) and pagination info
 */
const getAlbums = (page = 1, perPage = 6, query = '') =>
    getPostsByType('albums', page, perPage, query)

/**
 * Fetch only the most recently updated non-deleted album date (LIMIT 1) for sitemap-index.
 * @returns {string|null}
 */
function getLatestAlbumUpdateDate() {
    try {
        const rows = $app.findRecordsByFilter(
            POCKET_ALBUMS,
            'isDisplayed = true',
            '-updated,-created',
            1,
            0
        )
        if (rows && rows.length > 0) {
            return (
                rows[0].getString('updated') ||
                rows[0].getString('created') ||
                null
            )
        }
    } catch (err) {
        if (typeof $app !== 'undefined' && $app?.logger) {
            $app.logger().warn(
                'Error querying latest album update date',
                'error',
                err
            )
        }
    }
    return null
}

/**
 * Fetch lightweight post projections for sitemap.xml (omitting large HTML content fields).
 * @param {boolean} isClimbing
 * @returns {Array<Object>}
 */
function getSitemapPosts() {
    const cfg = getPostTypeConfig()
    const col = $app.findCollectionByNameOrId(cfg.collection)
    const collectionId = col?.id || cfg.tableName
    const modelShape = {
        id: '',
        title: '',
        coverImage: '',
        coverImageAlt: '',
        updated: '',
        created: '',
    }

    const rows = arrayOf(new DynamicModel(modelShape))
    const selectCols = [
        'id',
        'title',
        'coverImage',
        'coverImageAlt',
        'updated',
        'created',
    ]
    const orderExpr = 'updated DESC, created DESC'

    $app.db()
        .select(...selectCols)
        .from(cfg.tableName)
        .where($dbx.exp('isDisplayed = 1'))
        .orderBy(orderExpr)
        .all(rows)

    return (rows || []).map((r) => ({
        id: r.id,
        collectionId,
        getString(key) {
            return r[key] != null ? String(r[key]) : ''
        },
    }))
}

/**
 * Fetch lightweight diary projections for sitemap.xml.
 * @returns {Array<Object>}
 */
function getSitemapDiaries() {
    if (typeof $app === 'undefined') return []
    try {
        const col = $app.findCollectionByNameOrId(POCKET_DIARIES)
        const collectionId = col?.id || POCKET_DIARIES
        const rows = arrayOf(
            new DynamicModel({
                id: '',
                title: '',
                coverImage: '',
                coverImageAlt: '',
                updated: '',
                created: '',
            })
        )
        $app.db()
            .select(
                'id',
                'title',
                'coverImage',
                'coverImageAlt',
                'updated',
                'created'
            )
            .from(POCKET_DIARIES)
            .where($dbx.exp('isDisplayed = 1'))
            .orderBy('updated DESC, created DESC')
            .all(rows)

        return (rows || []).map((r) => ({
            id: r.id,
            collectionId,
            getString(key) {
                return r[key] != null ? String(r[key]) : ''
            },
        }))
    } catch (_) {
        return []
    }
}

/**
 * Compute left/right adjacent post labels matching the active sort order.
 * @param {string} [sortOrder]
 * @returns {{ leftLabel: string, rightLabel: string }}
 */
function getAdjacentLabels(sortOrder) {
    const noun = 'Post'
    const key = String(sortOrder || 'newest')
        .trim()
        .toLowerCase()
    if (key === 'oldest') {
        return { leftLabel: `Older ${noun}`, rightLabel: `Newer ${noun}` }
    }
    if (!key || key === 'newest' || key === 'recent') {
        return { leftLabel: `Newer ${noun}`, rightLabel: `Older ${noun}` }
    }
    return { leftLabel: `Previous ${noun}`, rightLabel: `Next ${noun}` }
}

const adjacentPostsCache = createTtlCache(60 * 1000, 10)

function sortOrderToSql(sortOrder) {
    const pbSort = resolveAlbumSort(sortOrder)
    return pbSort
        .split(',')
        .map((part) => {
            const trimmed = part.trim()
            if (trimmed.startsWith('-')) return `${trimmed.slice(1)} DESC`
            if (trimmed.startsWith('+')) return `${trimmed.slice(1)} ASC`
            return `${trimmed} ASC`
        })
        .join(', ')
}

function getAdjacentPosts(currentRecord, isClimbing = false, options = {}) {
    if (!currentRecord)
        return {
            prev: null,
            next: null,
            leftLabel: 'Newer Post',
            rightLabel: 'Older Post',
        }
    const sortOrder =
        options.sortOrder !== undefined
            ? options.sortOrder
            : getSiteSettings().album_sort
    const labels = getAdjacentLabels(sortOrder, isClimbing)

    if (Array.isArray(options.records)) {
        const idx = options.records.findIndex(
            (r) => r && r.id === currentRecord.id
        )
        if (idx === -1) return { prev: null, next: null, ...labels }
        return {
            next: idx > 0 ? options.records[idx - 1] : null,
            prev:
                idx < options.records.length - 1
                    ? options.records[idx + 1]
                    : null,
            ...labels,
        }
    }

    if (typeof $app === 'undefined') {
        return { prev: null, next: null, ...labels }
    }

    const cacheKey = String(sortOrder || 'newest')
        .trim()
        .toLowerCase()

    try {
        let rows = !options.bypassCache
            ? adjacentPostsCache.get(cacheKey)
            : null
        if (!rows) {
            const raw = arrayOf(
                new DynamicModel({
                    id: '',
                    title: '',
                    manualPublishDate: '',
                    created: '',
                })
            )
            $app.db()
                .select('id', 'title', 'manualPublishDate', 'created')
                .from(POCKET_ALBUMS)
                .where(
                    $dbx.exp(
                        "isDisplayed = 1 AND (immichUrl != '' OR googlePhotosUrl != '')"
                    )
                )
                .orderBy(sortOrderToSql(sortOrder))
                .all(raw)
            rows = (raw || []).map((r) => ({
                id: r.id,
                getString(key) {
                    return r[key] != null ? String(r[key]) : ''
                },
            }))
            if (!options.bypassCache) {
                adjacentPostsCache.set(cacheKey, rows)
            }
        }
        const idx = rows.findIndex((r) => r && r.id === currentRecord.id)
        if (idx === -1) return { prev: null, next: null, ...labels }
        return {
            next: idx > 0 ? rows[idx - 1] : null,
            prev: idx < rows.length - 1 ? rows[idx + 1] : null,
            ...labels,
        }
    } catch (err) {
        if (typeof $app !== 'undefined' && $app?.logger) {
            $app.logger().warn('Error querying adjacent posts', 'error', err)
        }
        return { prev: null, next: null, ...labels }
    }
}

const ALBUM_SORT_MAP = {
    newest: '-manualPublishDate,-created',
    recent: '-manualPublishDate,-created',
    oldest: '+manualPublishDate,+created',
    title_asc: '+title,-manualPublishDate,-created',
    az: '+title,-manualPublishDate,-created',
    title_desc: '-title,-manualPublishDate,-created',
    za: '-title,-manualPublishDate,-created',
    sort_order: '+sortOrder,-manualPublishDate,-created',
    sortorder: '+sortOrder,-manualPublishDate,-created',
    custom: '+sortOrder,-manualPublishDate,-created',
    manual: '+sortOrder,-manualPublishDate,-created',
    sort_order_desc: '-sortOrder,-manualPublishDate,-created',
}

/**
 * Map a `site_settings.album_sort` value to a PocketBase sort expression.
 * Defaults to most recent first (`-manualPublishDate,-created`).
 * @param {string} [sortOrder]
 * @returns {string}
 */
function resolveAlbumSort(sortOrder) {
    const key = String(sortOrder || '')
        .trim()
        .toLowerCase()
    return ALBUM_SORT_MAP[key] || ALBUM_SORT_MAP.newest
}

/**
 * Fetch non-deleted albums that have an Immich or Google Photos album URL.
 * @param {number} [limit=50]
 * @param {{ sort?: string, sortOrder?: string }} [options]
 * @returns {Array<Object>}
 */
function getLensAlbumPosts(limit = 50, options = {}) {
    if (typeof $app === 'undefined') return []
    const safeLimit = Math.max(1, parseInt(limit, 10) || 50)
    const sortExpr =
        options.sort ||
        resolveAlbumSort(options.sortOrder || getSiteSettings().album_sort)
    try {
        return (
            $app.findRecordsByFilter(
                POCKET_ALBUMS,
                'isDisplayed = true && (immichUrl != "" || googlePhotosUrl != "")',
                sortExpr,
                safeLimit,
                0
            ) || []
        )
    } catch (err) {
        try {
            $app.logger().warn('Error querying Lens album posts', 'error', err)
        } catch (_) {}
        return []
    }
}

const navbarLinksCache = createTtlCache(60 * 1000)
const footerLinksCache = createTtlCache(60 * 1000)
const socialLinksCache = createTtlCache(60 * 1000)

/**
 * Validate that a navbar/footer link URL is a safe relative path or http(s) URL.
 * @param {string} url
 * @returns {boolean}
 */
function isSafeNavUrl(url) {
    if (typeof url !== 'string' || !url) return false
    if (url.startsWith('/') && !url.startsWith('//')) return true
    return /^https?:\/\//i.test(url)
}

/**
 * Shared loader for displayed link collections (`navbar_links`, `footer_links`).
 * @param {string} collectionName
 * @param {Object} cache
 * @param {Object} [options]
 * @returns {Array<{ name: string, url: string, target: '_blank' | '_self' }>}
 */
function fetchCollectionLinks(collectionName, cache, options = {}) {
    const findRecords = options.findRecords
    if (!findRecords && typeof $app === 'undefined') return []

    if (!options.bypassCache && !findRecords) {
        const cached = cache.get('links')
        if (cached !== undefined) return cached
    }

    try {
        const records =
            (findRecords
                ? findRecords()
                : $app.findRecordsByFilter(
                      collectionName,
                      'isDisplayed = true',
                      'sortOrder,created',
                      50,
                      0
                  )) || []
        const items = records
            .map((r) => {
                const name = String(
                    typeof r.getString === 'function'
                        ? r.getString('text')
                        : r.text || ''
                ).trim()
                const url = String(
                    typeof r.getString === 'function'
                        ? r.getString('link')
                        : r.link || ''
                ).trim()
                const rawTarget = String(
                    typeof r.getString === 'function'
                        ? r.getString('target')
                        : r.target || ''
                ).trim()
                const target =
                    rawTarget === '_blank' || rawTarget === '_self'
                        ? rawTarget
                        : url.startsWith('/')
                          ? '_self'
                          : '_blank'
                const rawSvg = String(
                    typeof r.getString === 'function'
                        ? r.getString('svg')
                        : r.svg || ''
                ).trim()
                const svg =
                    sanitizeSvg(rawSvg) || (isSafeNavUrl(rawSvg) ? rawSvg : '')
                return svg ? { name, url, target, svg } : { name, url, target }
            })
            .filter((item) => item.name && isSafeNavUrl(item.url))
        if (!findRecords) {
            cache.set('links', items)
        }
        return items
    } catch (err) {
        try {
            $app.logger().warn(`Error querying ${collectionName}`, 'error', err)
        } catch (_) {}
        return []
    }
}

/**
 * Fetch displayed navbar links from `navbar_links` sorted by `sortOrder,created` (with 60s TTL cache).
 * @param {Object} [options]
 * @returns {Array<{ name: string, url: string, target: '_blank' | '_self' }>}
 */
function getNavbarLinks(options = {}) {
    return fetchCollectionLinks(POCKET_NAVBAR_LINKS, navbarLinksCache, options)
}

/**
 * Fetch displayed footer links from `footer_links` sorted by `sortOrder,created` (with 60s TTL cache).
 * @param {Object} [options]
 * @returns {Array<{ name: string, url: string, target: '_blank' | '_self' }>}
 */
function getFooterLinks(options = {}) {
    return fetchCollectionLinks(POCKET_FOOTER_LINKS, footerLinksCache, options)
}

/**
 * Fetch displayed social links from `social_links` sorted by `sortOrder,created` (with 60s TTL cache).
 * @param {Object} [options]
 * @returns {Array<{ name: string, url: string, target: '_blank' | '_self' }>}
 */
function getSocialLinks(options = {}) {
    return fetchCollectionLinks(POCKET_SOCIAL_LINKS, socialLinksCache, options)
}

const siteSettingsCache = createTtlCache(60 * 1000)

/**
 * Fetch site, title, subtitle, and SEO metadata settings from `site_settings` (with 60s TTL cache).
 * @param {Object} [options]
 * @returns {Object}
 */
function getSiteSettings(options = {}) {
    const findRecords = options.findRecords
    const applyDynamicDefaults = (settings) => {
        if (!settings.footer_text) {
            const shortName = settings.author_short_name || AUTHOR_SHORT_NAME
            settings.footer_text = `© ${new Date().getFullYear()} ${shortName}. All rights reserved.`
        }
        return settings
    }

    if (!findRecords && typeof $app === 'undefined') {
        return applyDynamicDefaults(Object.assign({}, DEFAULT_SITE_SETTINGS))
    }

    if (!options.bypassCache && !findRecords) {
        const cached = siteSettingsCache.get('settings')
        if (cached !== undefined) return cached
    }

    const merged = Object.assign({}, DEFAULT_SITE_SETTINGS)
    try {
        const records =
            (findRecords
                ? findRecords()
                : $app.findRecordsByFilter(
                      POCKET_SITE_SETTINGS,
                      'name != ""',
                      'created',
                      100,
                      0
                  )) || []
        records.forEach((r) => {
            const name = String(
                typeof r.getString === 'function'
                    ? r.getString('name')
                    : r.name || ''
            ).trim()
            const value = String(
                typeof r.getString === 'function'
                    ? r.getString('value')
                    : (r.value ?? '')
            ).trim()
            if (name && value) {
                merged[name] = value
            }
        })
        if (!findRecords) {
            siteSettingsCache.set('settings', applyDynamicDefaults(merged))
        }
    } catch (err) {
        try {
            $app.logger().warn('Error querying site_settings', 'error', err)
        } catch (_) {}
    }
    return applyDynamicDefaults(merged)
}

const pagesCache = createTtlCache(60 * 1000)

function readRecordStr(record, field) {
    if (!record) return ''
    if (typeof record.getString === 'function') {
        return String(record.getString(field) || '').trim()
    }
    return String(record[field] || '').trim()
}

function cloneStaticPageFallback(key, def) {
    return {
        path: def?.path || `/${key}`,
        name: def?.name || key,
        slug: key,
        heading: def?.heading || '',
        description: def?.description || '',
        content: '',
        coverImageUrl: '',
        coverImageAlt: '',
        sections: Array.isArray(def?.sections) ? def.sections : [],
    }
}

function normalizePageRecord(record, fallback) {
    const slug = readRecordStr(record, 'slug').toLowerCase()
    const base = fallback || cloneStaticPageFallback(slug, null)
    const title = readRecordStr(record, 'title') || base.heading || ''
    const description =
        readRecordStr(record, 'description') || base.description || ''
    const rawContent = readRecordStr(record, 'content')
    const content = rawContent ? sanitizeHtml(rawContent) : ''
    const coverImage = readRecordStr(record, 'coverImage')
    const coverImageAlt = readRecordStr(record, 'coverImageAlt') || title
    const id = readRecordStr(record, 'id')
    const collectionId = readRecordStr(record, 'collectionId') || POCKET_PAGES
    const coverImageUrl =
        coverImage && id
            ? `/api/files/${encodeURIComponent(collectionId)}/${encodeURIComponent(id)}/${encodeURIComponent(coverImage)}`
            : ''

    const updated =
        readRecordStr(record, 'updated') || readRecordStr(record, 'created')

    return {
        path: base.path || `/${slug}`,
        name: base.name || slug,
        slug: slug || base.name,
        heading: title,
        description,
        content,
        coverImageUrl,
        coverImageAlt,
        updated,
        sections: base.sections || [],
    }
}

/**
 * Fetch displayed `pages` records keyed by slug, merged with `STATIC_PAGES` defaults (60s TTL cache).
 * @param {Object} [options]
 * @returns {Object}
 */
function getStaticPagesMap(options = {}) {
    const findRecords = options.findRecords
    if (!findRecords && !options.bypassCache) {
        const cached = pagesCache.get('all')
        if (cached !== undefined) return cached
    }

    const merged = {}
    Object.keys(STATIC_PAGES).forEach((key) => {
        merged[key] = cloneStaticPageFallback(key, STATIC_PAGES[key])
    })

    if (!findRecords && typeof $app === 'undefined') {
        return merged
    }

    try {
        const records =
            (findRecords
                ? findRecords()
                : $app.findRecordsByFilter(
                      POCKET_PAGES,
                      'isDisplayed = true',
                      'slug,created',
                      100,
                      0
                  )) || []
        records.forEach((rec) => {
            const slug = readRecordStr(rec, 'slug').toLowerCase()
            if (!slug || !/^[a-z0-9-]+$/.test(slug)) return
            merged[slug] = normalizePageRecord(rec, STATIC_PAGES[slug])
        })
        if (!findRecords) {
            pagesCache.set('all', merged)
        }
    } catch (err) {
        try {
            $app.logger().warn('Error querying pages', 'error', err)
        } catch (_) {}
    }
    return merged
}

/**
 * Resolve a single page by slug from `pages`, falling back to `STATIC_PAGES`.
 * @param {string} slug
 * @param {Object} [options]
 * @returns {Object}
 */
function getPageBySlug(slug, options = {}) {
    const key = String(slug || '')
        .trim()
        .toLowerCase()
    if (!key) {
        return cloneStaticPageFallback('', null)
    }
    const pages = getStaticPagesMap(options)
    return pages[key] || cloneStaticPageFallback(key, null)
}

const diariesCache = createTtlCache(60 * 1000, 30)

/**
 * Fetch displayed diary posts from `diaries`, ordered by `-manualPublishDate,-created`.
 * @param {Object} [options]
 * @returns {Array<Object>}
 */
function getDiaries(options = {}) {
    const findRecords = options.findRecords
    if (!findRecords && typeof $app === 'undefined') return []

    const query = String(options.query || '').trim()
    const limit = Math.max(1, Math.min(200, Number(options.limit) || 100))
    const offset = Math.max(0, Number(options.offset) || 0)
    const cacheKey = `${query.toLowerCase()}:${limit}:${offset}`

    if (!findRecords && !options.bypassCache) {
        const cached = diariesCache.get(cacheKey)
        if (cached) return cached
    }

    try {
        if (findRecords) {
            const all = findRecords() || []
            const displayed = all.filter((r) => {
                const val =
                    typeof r.getBool === 'function'
                        ? r.getBool('isDisplayed')
                        : r.isDisplayed
                return val === true
            })
            if (!query) return displayed.slice(offset, offset + limit)
            const q = query.toLowerCase()
            return displayed
                .filter((r) => {
                    const fields = ['title', 'tags', 'description', 'content']
                    return fields.some((f) =>
                        readRecordStr(r, f).toLowerCase().includes(q)
                    )
                })
                .slice(offset, offset + limit)
        }

        let filter = 'isDisplayed = true'
        const params = {}
        if (query) {
            const built = buildSearchFilter(
                ['title', 'tags', 'description', 'content'],
                query
            )
            if (built.filterClause) {
                filter = `${filter} && (${built.filterClause})`
                Object.assign(params, built.filterParams)
            }
        }
        const records =
            $app.findRecordsByFilter(
                POCKET_DIARIES,
                filter,
                '-manualPublishDate,-created',
                limit,
                offset,
                params
            ) || []
        if (!options.bypassCache) {
            diariesCache.set(cacheKey, records)
        }
        return records
    } catch (err) {
        try {
            $app.logger().warn('Error querying diaries', 'error', err)
        } catch (_) {}
        return []
    }
}

/**
 * Fetch a single displayed diary post by ID from `diaries`.
 * @param {string} id
 * @param {Object} [options]
 * @returns {Object|null}
 */
function getDiaryById(id, options = {}) {
    const cleanId = String(id || '').trim()
    if (!cleanId) return null
    const findById = options.findById
    if (!findById && typeof $app === 'undefined') return null

    try {
        if (findById) {
            const rec = findById(cleanId)
            if (!rec) return null
            const displayed =
                typeof rec.getBool === 'function'
                    ? rec.getBool('isDisplayed')
                    : rec.isDisplayed
            return displayed === true ? rec : null
        }
        const records =
            $app.findRecordsByFilter(
                POCKET_DIARIES,
                'id = {:id} && isDisplayed = true',
                '',
                1,
                0,
                { id: cleanId }
            ) || []
        return records[0] || null
    } catch (_) {
        return null
    }
}

const adjacentDiariesCache = createTtlCache(60 * 1000, 10)

/**
 * Resolve adjacent (newer/older) diary posts relative to `id`.
 * @param {string} id
 * @param {Object} [options]
 * @returns {{ prevPost: Object|null, nextPost: Object|null }}
 */
function getAdjacentDiaries(id, options = {}) {
    const cleanId = String(id || '').trim()
    if (!cleanId) return { prevPost: null, nextPost: null }

    let list
    if (options.findRecords || typeof $app === 'undefined') {
        list = getDiaries(options)
    } else {
        list = !options.bypassCache ? adjacentDiariesCache.get('all') : null
        if (!list) {
            try {
                const raw = arrayOf(
                    new DynamicModel({
                        id: '',
                        title: '',
                    })
                )
                $app.db()
                    .select('id', 'title')
                    .from(POCKET_DIARIES)
                    .where($dbx.exp('isDisplayed = 1'))
                    .orderBy('manualPublishDate DESC, created DESC')
                    .all(raw)
                list = (raw || []).map((r) => ({
                    id: r.id,
                    title: r.title || '',
                }))
                if (!options.bypassCache) {
                    adjacentDiariesCache.set('all', list)
                }
            } catch (_) {
                list = getDiaries(options)
            }
        }
    }

    const idx = list.findIndex((r) => readRecordStr(r, 'id') === cleanId)
    if (idx === -1) return { prevPost: null, nextPost: null }
    const formatAdj = (rec) => {
        if (!rec) return null
        const recId = readRecordStr(rec, 'id')
        const title = readRecordStr(rec, 'title')
        return {
            id: recId,
            title,
            link: `/diary/${encodeURIComponent(
                title
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '') || 'entry'
            )}/${encodeURIComponent(recId)}`,
        }
    }
    return {
        nextPost: idx > 0 ? formatAdj(list[idx - 1]) : null,
        prevPost: idx < list.length - 1 ? formatAdj(list[idx + 1]) : null,
    }
}

module.exports = {
    createTtlCache,
    getPostById,
    getPostsByTitlePrefix,
    getAllPosts,
    getAlbums,
    getLatestAlbumUpdateDate,
    getSitemapPosts,
    getSitemapDiaries,
    POCKET_ALBUMS,
    POCKET_DIARIES,
    POCKET_PAGES,
    buildSearchFilter,
    getAdjacentPosts,
    getAdjacentLabels,
    getLensAlbumPosts,
    resolveAlbumSort,
    getNavbarLinks,
    getFooterLinks,
    getSocialLinks,
    getSiteSettings,
    getStaticPagesMap,
    getPageBySlug,
    getDiaries,
    getDiaryById,
    getAdjacentDiaries,
    getAdminSetting,
    setAdminSetting,
    getConfigValue,
    getAppEnv,
    isDevEnv,
}
