const {
    POCKET_BLOGPOSTS,
    POCKET_CLIMBING_POSTS,
    POCKET_NAVBAR_LINKS,
    POCKET_SITE_SETTINGS,
    POCKET_COLLECTION_ADMIN_SETTINGS,
    SITE_NAME,
    SITE_DESCRIPTION,
    DEFAULT_BASE_URL,
    AUTHOR_NAME,
    AUTHOR_SHORT_NAME,
    AUTHOR_URL,
    TWITTER_HANDLE,
    GA_MEASUREMENT_ID,
    getPostTypeConfig,
} = require('./constants')

const ADMIN_SETTING_TTL_MS = 60 * 1000
const adminSettingCache = new Map()

/**
 * Read a setting value from PocketBase `admin_settings` by key (with 60s in-memory TTL cache).
 * @param {string} key
 * @returns {string|null}
 */
function getAdminSetting(key) {
    if (!key || typeof $app === 'undefined') {
        return null
    }
    const now = Date.now()
    const cached = adminSettingCache.get(key)
    if (cached && now - cached.ts < ADMIN_SETTING_TTL_MS) {
        return cached.value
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
    adminSettingCache.set(key, { value: val, ts: now })
    return val
}

/**
 * Resolve a configuration value from environment variables first, falling back to `admin_settings`.
 * @param {string} envVarName
 * @param {string} [adminSettingKey]
 * @returns {string}
 */
function getConfigValue(envVarName, adminSettingKey = '') {
    try {
        if (envVarName && typeof process !== 'undefined' && process?.env?.[envVarName]) {
            const trimmed = String(process.env[envVarName]).trim()
            if (trimmed) return trimmed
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
    const queryBuilder = $app.db()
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
        "id = {:id} && isDisplayed = true",
        { id }
    )
}

const getPostsByTitlePrefix = (postTypeOrBool, titlePrefix) => {
    const { collection, sort } = getPostTypeConfig(postTypeOrBool)
    return $app.findRecordsByFilter(
        collection,
        "title ~ {:titlePrefix} && isDisplayed = true",
        sort,
        0,
        0,
        { titlePrefix }
    ) || []
}

const getAllPosts = (postTypeOrBool, sortOverride = '') => {
    const { collection, sort } = getPostTypeConfig(postTypeOrBool)
    return $app.findRecordsByFilter(
        collection,
        "isDisplayed = true",
        sortOverride || sort,
        0,
        0
    ) || []
}

/**
 * Build matching PocketBase filter clauses and SQL COUNT conditions from a single field list,
 * preventing pagination counts from drifting out of sync with record queries.
 * @param {string[]} fields
 * @param {string} query
 * @returns {{ filterClause: string|null, filterParams: Object, sqlCondition: Object|null }}
 */
const buildSearchFilter = (fields, query) => {
    const words = String(query || '').trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 10)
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
        pbWordClauses.push(`(${fields.map((f) => `${f} ~ {:${key}}`).join(' || ')})`)
        sqlWordClauses.push(`(${fields.map((f) => `${f} LIKE {:${key}} ESCAPE '\\'`).join(' OR ')})`)
    })

    return {
        filterClause: pbWordClauses.length > 1 ? `(${pbWordClauses.join(' && ')})` : pbWordClauses[0],
        filterParams,
        sqlCondition: {
            expr: sqlWordClauses.length > 1 ? `(${sqlWordClauses.join(' AND ')})` : sqlWordClauses[0],
            params: sqlParams,
        },
    }
}

/**
 * Shared paginated post query by postType (`'blog' | 'climbing'`), enforcing `isDisplayed = true`.
 */
function getPostsByType(postType, page = 1, perPage = 6, query = '', extraFilters = []) {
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
        sort: postType === 'blog' ? resolveAlbumSort(getSiteSettings().album_sort) : cfg.sort,
        page,
        perPage,
        filterClauses,
        filterParams,
        sqlConditions,
    })
}

/**
 * Get a paginated list of blog posts using server-side $app
 * @param {number} page - Page number (1-indexed)
 * @param {number} perPage - Items per page
 * @param {string} query - Optional search query
 * @returns {object} Object with items array (Record objects) and pagination info
 */
const getBlogPosts = (page = 1, perPage = 6, query = '') =>
    getPostsByType('blog', page, perPage, query)

/**
 * Fetch only the most recently updated non-deleted blog post date (LIMIT 1) for sitemap-index.
 * @returns {string|null}
 */
function getLatestBlogUpdateDate() {
    try {
        const rows = $app.findRecordsByFilter(
            POCKET_BLOGPOSTS,
            "isDisplayed = true",
            "-updated,-created",
            1,
            0
        )
        if (rows && rows.length > 0) {
            return rows[0].getString("updated") || rows[0].getString("created") || null
        }
    } catch (_) {}
    return null
}

/**
 * Fetch lightweight post projections for sitemap.xml (omitting large HTML content fields).
 * @param {boolean} isClimbing
 * @returns {Array<Object>}
 */
function getSitemapPosts(isClimbing = false) {
    const cfg = getPostTypeConfig(isClimbing)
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
    if (isClimbing) modelShape.date = ''

    const rows = arrayOf(new DynamicModel(modelShape))
    const selectCols = isClimbing
        ? ['id', 'title', 'coverImage', 'coverImageAlt', 'date', 'updated', 'created']
        : ['id', 'title', 'coverImage', 'coverImageAlt', 'updated', 'created']
    const orderExpr = isClimbing ? 'date DESC, created DESC' : 'updated DESC, created DESC'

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
 * Helper to determine if a record object is from climbing_posts
 * @param {Record} record
 * @returns {boolean}
 */
function isClimbingRecord(record) {
    if (!record) return false
    if (record.collectionName === 'climbing_posts' || record.collection?.name === 'climbing_posts') return true
    if (typeof record.getString === 'function' && !!record.getString('climbType')) return true
    return false
}

/**
 * Get combined blog posts and climbing logs sorted chronologically for the homepage
 * @param {number} page
 * @param {number} perPage
 * @param {string} query
 * @returns {object} Object with items array and pagination metadata
 */
function calcHomepageTotalPages(totalItems, perPage) {
    return totalItems <= 7 ? 1 : 1 + Math.ceil((totalItems - 7) / perPage)
}

function getCombinedHomepagePosts(page = 1, perPage = 6, query = '') {
    const safePage = Math.max(1, parseInt(page, 10) || 1)
    const safePerPage = Math.max(1, parseInt(perPage, 10) || 6)
    const offset = safePage === 1 ? 0 : 7 + (safePage - 2) * safePerPage
    const limit = safePage === 1 ? 7 : safePerPage

    if (!String(query || '').trim()) {
        try {
            const unionSql = `
                SELECT id, 'albums' AS col, COALESCE(NULLIF(manualPublishDate, ''), created) AS sortDate
                FROM albums WHERE isDisplayed = 1
                UNION ALL
                SELECT id, 'climbing_posts' AS col, COALESCE(NULLIF(date, ''), created) AS sortDate
                FROM climbing_posts WHERE isDeleted = 0
            `
            const countRows = arrayOf(new DynamicModel({ total: 0 }))
            $app.db().newQuery(`SELECT COUNT(*) AS total FROM (${unionSql})`).all(countRows)
            const totalItems = countRows[0]?.total || 0

            const pageRows = arrayOf(new DynamicModel({ id: '', col: '', sortDate: '' }))
            $app.db()
                .newQuery(`${unionSql} ORDER BY sortDate DESC LIMIT {:limit} OFFSET {:offset}`)
                .bind({ limit, offset })
                .all(pageRows)

            const blogIds = pageRows.filter((r) => r.col === 'albums').map((r) => r.id)
            const climbIds = pageRows.filter((r) => r.col === 'climbing_posts').map((r) => r.id)

            const recordMap = new Map()
            if (blogIds.length > 0) {
                ($app.findRecordsByIds(POCKET_BLOGPOSTS, blogIds) || []).forEach((r) => recordMap.set(`albums:${r.id}`, r))
            }
            if (climbIds.length > 0) {
                ($app.findRecordsByIds(POCKET_CLIMBING_POSTS, climbIds) || []).forEach((r) => recordMap.set(`climbing_posts:${r.id}`, r))
            }

            const items = pageRows.map((r) => recordMap.get(`${r.col}:${r.id}`)).filter(Boolean)
            const totalPages = calcHomepageTotalPages(totalItems, safePerPage)
            return { items, totalItems, totalPages, page: safePage }
        } catch (_) {
            return getBlogPosts(safePage, safePerPage, query)
        }
    }

    const neededOffset = safePage === 1 ? 7 : 7 + (safePage - 1) * safePerPage
    const fetchLimit = Math.max(60, neededOffset + safePerPage * 2)

    const devPostsResult = getBlogPosts(1, fetchLimit, query)
    const climbingPostsResult = getClimbingLogs(1, fetchLimit, query)

    const allItems = [...(devPostsResult?.items || []), ...(climbingPostsResult?.items || [])]

    allItems.sort((a, b) => {
        const aIsClimb = isClimbingRecord(a)
        const bIsClimb = isClimbingRecord(b)
        const aDate = new Date(aIsClimb ? (a.getString('date') || a.getString('created')) : (a.getString('manualPublishDate') || a.getString('created')))
        const bDate = new Date(bIsClimb ? (b.getString('date') || b.getString('created')) : (b.getString('manualPublishDate') || b.getString('created')))
        return bDate - aDate
    })

    const totalItems = (devPostsResult?.totalItems || 0) + (climbingPostsResult?.totalItems || 0)
    const items = allItems.slice(offset, offset + limit)
    const totalPages = calcHomepageTotalPages(totalItems, safePerPage)

    return {
        items,
        totalItems,
        totalPages,
        page: safePage,
    }
}

/**
 * Get a paginated list of climbing logs using server-side $app
 * @param {number} page - Page number (1-indexed)
 * @param {number} perPage - Items per page
 * @param {string} query - Optional search query
 * @param {string} climbType - Optional climb type filter
 * @returns {object} Object with items array (Record objects) and pagination info
 */
function getClimbingLogs(page = 1, perPage = 6, query = '', climbType = '') {
    const extraFilters = climbType
        ? [{ pbClause: 'climbType = {:climbType}', sqlExpr: 'climbType = {:climbType}', params: { climbType } }]
        : []
    return getPostsByType('climbing', page, perPage, query, extraFilters)
}

/**
 * Compute left/right adjacent post labels matching the active sort order.
 * @param {string} [sortOrder]
 * @param {boolean} [isClimbing=false]
 * @returns {{ leftLabel: string, rightLabel: string }}
 */
function getAdjacentLabels(sortOrder, isClimbing = false) {
    const noun = isClimbing ? 'Log' : 'Post';
    const key = String(sortOrder || 'newest').trim().toLowerCase();
    if (key === 'oldest') {
        return { leftLabel: `Older ${noun}`, rightLabel: `Newer ${noun}` };
    }
    if (!key || key === 'newest' || key === 'recent') {
        return { leftLabel: `Newer ${noun}`, rightLabel: `Older ${noun}` };
    }
    return { leftLabel: `Previous ${noun}`, rightLabel: `Next ${noun}` };
}

function getAdjacentPosts(currentRecord, isClimbing = false, options = {}) {
    if (!currentRecord) return { prev: null, next: null, leftLabel: 'Newer Post', rightLabel: 'Older Post' };
    const sortOrder = options.sortOrder !== undefined ? options.sortOrder : getSiteSettings().album_sort;
    const labels = getAdjacentLabels(sortOrder, isClimbing);

    if (Array.isArray(options.records)) {
        const idx = options.records.findIndex((r) => r && r.id === currentRecord.id);
        if (idx === -1) return { prev: null, next: null, ...labels };
        return {
            next: idx > 0 ? options.records[idx - 1] : null,
            prev: idx < options.records.length - 1 ? options.records[idx + 1] : null,
            ...labels,
        };
    }

    if (typeof $app === 'undefined') {
        return { prev: null, next: null, ...labels };
    }

    const collection = isClimbing ? POCKET_CLIMBING_POSTS : POCKET_BLOGPOSTS;
    const sortExpr = isClimbing ? '-date,-created' : resolveAlbumSort(sortOrder);
    const filter = isClimbing
        ? 'isDisplayed = true'
        : 'isDisplayed = true && (immichUrl != "" || googlePhotosUrl != "")';

    try {
        const rows = $app.findRecordsByFilter(collection, filter, sortExpr, 0, 0) || [];
        const idx = rows.findIndex((r) => r && r.id === currentRecord.id);
        if (idx === -1) return { prev: null, next: null, ...labels };
        return {
            next: idx > 0 ? rows[idx - 1] : null,
            prev: idx < rows.length - 1 ? rows[idx + 1] : null,
            ...labels,
        };
    } catch (_) {
        return { prev: null, next: null, ...labels };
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
};

/**
 * Map a `site_settings.album_sort` value to a PocketBase sort expression.
 * Defaults to most recent first (`-manualPublishDate,-created`).
 * @param {string} [sortOrder]
 * @returns {string}
 */
function resolveAlbumSort(sortOrder) {
    const key = String(sortOrder || '').trim().toLowerCase();
    return ALBUM_SORT_MAP[key] || ALBUM_SORT_MAP.newest;
}

/**
 * Fetch non-deleted blog posts that have an Immich or Google Photos album URL.
 * @param {number} [limit=50]
 * @param {{ sort?: string, sortOrder?: string }} [options]
 * @returns {Array<Object>}
 */
function getLensAlbumPosts(limit = 50, options = {}) {
    if (typeof $app === 'undefined') return [];
    const safeLimit = Math.max(1, parseInt(limit, 10) || 50);
    const sortExpr = options.sort || resolveAlbumSort(options.sortOrder || getSiteSettings().album_sort);
    try {
        return $app.findRecordsByFilter(
            POCKET_BLOGPOSTS,
            'isDisplayed = true && (immichUrl != "" || googlePhotosUrl != "")',
            sortExpr,
            safeLimit,
            0
        ) || [];
    } catch (err) {
        try {
            $app.logger().warn('Error querying Lens album posts', 'error', err);
        } catch (_) {}
        return [];
    }
}

const NAVBAR_LINKS_TTL_MS = 60 * 1000;
let navbarLinksCache = { items: null, ts: 0 };

/**
 * Validate that a navbar link URL is a safe relative path or http(s) URL.
 * @param {string} url
 * @returns {boolean}
 */
function isSafeNavUrl(url) {
    if (typeof url !== 'string' || !url) return false;
    if (url.startsWith('/') && !url.startsWith('//')) return true;
    return /^https?:\/\//i.test(url);
}

/**
 * Fetch displayed navbar links from `navbar_links` sorted by `sortOrder,created` (with 60s TTL cache).
 * @param {Object} [options]
 * @returns {Array<{ name: string, url: string }>}
 */
function getNavbarLinks(options = {}) {
    const findRecords = options.findRecords;
    if (!findRecords && typeof $app === 'undefined') return [];

    const now = Date.now();
    if (!options.bypassCache && !findRecords && navbarLinksCache.items && now - navbarLinksCache.ts < NAVBAR_LINKS_TTL_MS) {
        return navbarLinksCache.items;
    }

    try {
        const records = (findRecords
            ? findRecords()
            : $app.findRecordsByFilter(
                POCKET_NAVBAR_LINKS,
                'isDisplayed = true',
                'sortOrder,created',
                50,
                0
            )) || [];
        const items = records
            .map((r) => ({
                name: String(typeof r.getString === 'function' ? r.getString('text') : (r.text || '')).trim(),
                url: String(typeof r.getString === 'function' ? r.getString('link') : (r.link || '')).trim(),
            }))
            .filter((item) => item.name && isSafeNavUrl(item.url));
        if (!findRecords) {
            navbarLinksCache = { items, ts: now };
        }
        return items;
    } catch (err) {
        try {
            $app.logger().warn('Error querying navbar_links', 'error', err);
        } catch (_) {}
        return [];
    }
}

const SITE_SETTINGS_TTL_MS = 60 * 1000;
let siteSettingsCache = { data: null, ts: 0 };

const DEFAULT_SITE_SETTINGS = {
    site_title: SITE_NAME,
    navbar_title: "Through Frank's Frame",
    navbar_subtitle: "Visual Stories",
    site_description: SITE_DESCRIPTION,
    author_name: AUTHOR_NAME,
    author_short_name: AUTHOR_SHORT_NAME,
    author_url: AUTHOR_URL,
    twitter_handle: TWITTER_HANDLE,
    base_url: DEFAULT_BASE_URL,
    og_image: "/og-image.png",
    og_locale: "en_CA",
    ga_measurement_id: GA_MEASUREMENT_ID,
    album_sort: "newest",
    footer_text: "",
};

/**
 * Fetch site, title, subtitle, and SEO metadata settings from `site_settings` (with 60s TTL cache).
 * @param {Object} [options]
 * @returns {Object}
 */
function getSiteSettings(options = {}) {
    const findRecords = options.findRecords;
    const applyDynamicDefaults = (settings) => {
        if (!settings.footer_text) {
            const shortName = settings.author_short_name || AUTHOR_SHORT_NAME;
            settings.footer_text = `© ${new Date().getFullYear()} ${shortName}. All rights reserved.`;
        }
        return settings;
    };

    if (!findRecords && typeof $app === 'undefined') {
        return applyDynamicDefaults(Object.assign({}, DEFAULT_SITE_SETTINGS));
    }

    const now = Date.now();
    if (!options.bypassCache && !findRecords && siteSettingsCache.data && now - siteSettingsCache.ts < SITE_SETTINGS_TTL_MS) {
        return siteSettingsCache.data;
    }

    const merged = Object.assign({}, DEFAULT_SITE_SETTINGS);
    try {
        const records = (findRecords
            ? findRecords()
            : $app.findRecordsByFilter(
                POCKET_SITE_SETTINGS,
                'name != ""',
                'created',
                100,
                0
            )) || [];
        records.forEach((r) => {
            const name = String(typeof r.getString === 'function' ? r.getString('name') : (r.name || '')).trim();
            const value = String(typeof r.getString === 'function' ? r.getString('value') : (r.value ?? '')).trim();
            if (name && value) {
                merged[name] = value;
            }
        });
        if (!findRecords) {
            siteSettingsCache = { data: merged, ts: now };
        }
    } catch (err) {
        try {
            $app.logger().warn('Error querying site_settings', 'error', err);
        } catch (_) {}
    }
    return applyDynamicDefaults(merged);
}

module.exports = {
    getPostById,
    getPostsByTitlePrefix,
    getAllPosts,
    getBlogPosts,
    getLatestBlogUpdateDate,
    getSitemapPosts,
    POCKET_BLOGPOSTS,
    getClimbingLogs,
    POCKET_CLIMBING_POSTS,
    isClimbingRecord,
    buildSearchFilter,
    getCombinedHomepagePosts,
    getAdjacentPosts,
    getAdjacentLabels,
    getLensAlbumPosts,
    resolveAlbumSort,
    getNavbarLinks,
    getSiteSettings,
    getAdminSetting,
    getConfigValue,
}
