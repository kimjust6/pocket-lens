const {
    IMAGE_SIZES,
    POST_TYPE_CONFIG,
    STATIC_PAGES,
    DEFAULT_SITE_SETTINGS,
} = require('./constants.js')
const { getLatestBlogUpdateDate, getSitemapPosts } = require('./pocket.js')
const { getBaseUrl, slugifyTitle, getPostUrl } = require('./format.js')
const { getTurnstileSiteKey } = require('./turnstile.js')
const { applyStaticPageMetadata, buildJsonLdGraph } = require('./seo.js')
const {
    prepareBlogSingleViewData,
    serializeSinglePostPayload,
    getLensAlbumsPayload,
} = require('./viewModels.js')

/**
 * Shared route controller for `/blog/posts/[title]/[id]` and `/climbing/[title]/[id]`.
 */
function handleSinglePostRoute(
    isClimbing,
    params = {},
    data = {},
    req = null,
    api = {},
    redirectFn = null
) {
    if (!params.id && (params.title === 'rss.xml' || params.title === 'rss')) {
        if (typeof redirectFn === 'function') {
            redirectFn(`/rss.xml?topic=${isClimbing ? 'climbing' : 'blog'}`, {
                status: 301,
            })
            return {
                isClimbing: !!isClimbing,
                isListView: false,
                isLegacyPost: true,
                isCanonicalPost: false,
                redirected: true,
                singleBlogView: null,
            }
        }
    }

    const isListView = !params.id && (!params.title || params.title === 'index')
    const isLegacyPost =
        !params.id && Boolean(params.title) && params.title !== 'index'
    const isCanonicalPost = Boolean(params.id)

    let viewForRedirect = null
    let singleBlogView = null
    let redirected = false

    if (isLegacyPost) {
        viewForRedirect = prepareBlogSingleViewData(
            null,
            !!isClimbing,
            params,
            data,
            req
        )
        if (
            viewForRedirect &&
            viewForRedirect.rawBlog &&
            typeof redirectFn === 'function'
        ) {
            const rawBlog = viewForRedirect.rawBlog
            redirectFn(
                getPostUrl(rawBlog.id, rawBlog.getString('title'), isClimbing),
                { status: 301 }
            )
            redirected = true
        }
    } else if (isCanonicalPost) {
        singleBlogView = prepareBlogSingleViewData(
            null,
            !!isClimbing,
            params,
            data,
            req
        )
    }

    if (
        !isListView &&
        ((isCanonicalPost && singleBlogView == null) ||
            (!isCanonicalPost && !viewForRedirect))
    ) {
        api.status = 404
        applyStaticPageMetadata(data?.metadata, 'notfound')
        data.initialRouteData = serializeSinglePostPayload(null, !!isClimbing)
    } else if (isCanonicalPost && singleBlogView) {
        data.initialRouteData = serializeSinglePostPayload(
            singleBlogView,
            !!isClimbing
        )
    }

    return {
        isClimbing: !!isClimbing,
        isListView,
        isLegacyPost,
        isCanonicalPost,
        redirected,
        singleBlogView,
    }
}

/**
 * Fetch lightweight records and base URL for XML sitemap generation.
 */
function getSitemapData() {
    let blogposts = []
    try {
        blogposts = getSitemapPosts(false) || []
    } catch (err) {
        console.error('Error fetching album posts for sitemap:', err)
    }
    return {
        blogposts,
        baseUrl: getBaseUrl(),
        slugifyTitle,
    }
}

/**
 * Lightweight data loader for sitemap-index.xml (LIMIT 1 instead of loading all posts).
 */
function getSitemapIndexData() {
    return {
        latestUpdateRaw: getLatestBlogUpdateDate(),
        baseUrl: getBaseUrl(),
    }
}

/**
 * Resolve LCP image preload metadata from an initial route payload.
 * @param {Object|null} initRoute
 * @returns {{ href: string, srcset: string|null, sizes: string|null }|null}
 */
function getLcpPreload(initRoute) {
    if (!initRoute) return null
    if (initRoute.type === 'lens-gallery' && initRoute.items?.[0]?.fullUrl) {
        return {
            href: initRoute.items[0].fullUrl,
            srcset: null,
            sizes: null,
        }
    }
    if (initRoute.type === 'post-detail' && initRoute.post?.imageUrl) {
        const srcset = initRoute.post.imageSrcset || null
        return {
            href: initRoute.post.imageUrl,
            srcset,
            sizes: srcset ? IMAGE_SIZES.detail : null,
        }
    }
    if (initRoute.type === 'posts-list') {
        if (initRoute.heroPost?.heroImageUrl) {
            const srcset = initRoute.heroPost.imageSrcset || null
            return {
                href: initRoute.heroPost.heroImageUrl,
                srcset,
                sizes: srcset ? IMAGE_SIZES.hero : null,
            }
        }
        if (!initRoute.isHomepage && initRoute.gridPosts?.[0]?.gridImageUrl) {
            const srcset = initRoute.gridPosts[0].imageSrcset || null
            return {
                href: initRoute.gridPosts[0].gridImageUrl,
                srcset,
                sizes: srcset ? IMAGE_SIZES.grid : null,
            }
        }
    }
    return null
}

/**
 * Assemble structured data, LCP preload, and serialized appConfig for `+layout.ejs`.
 * @param {Object} [data]
 * @returns {{ jsonLd: Object|null, lcpPreload: Object|null, appConfig: Object }}
 */
function buildLayoutContext(data = {}) {
    const pickSectionMeta = (cfg) => ({
        heading: cfg.heading,
        subheading: cfg.subheading,
        searchPlaceholder: cfg.searchPlaceholder,
        searchLabel: cfg.searchLabel,
    })
    return {
        jsonLd: buildJsonLdGraph(data),
        lcpPreload: getLcpPreload(data?.initialRouteData),
        appConfig: {
            siteName: data.siteName,
            navbarTitle: data.navbarTitle || DEFAULT_SITE_SETTINGS.navbar_title,
            navbarSubtitle:
                data.navbarSubtitle || DEFAULT_SITE_SETTINGS.navbar_subtitle,
            footerText: data.footerText || '',
            currentYear: new Date().getFullYear(),
            navigation: data.navigation || [],
            socials: data.socials || [],
            sections: {
                blog: pickSectionMeta(POST_TYPE_CONFIG.blog),
            },
            staticPages: Object.values(STATIC_PAGES),
            turnstileSiteKey: getTurnstileSiteKey(),
            lensItems:
                data?.initialRouteData?.type === 'lens-gallery'
                    ? []
                    : getLensAlbumsPayload(),
        },
    }
}

module.exports = {
    handleSinglePostRoute,
    getSitemapData,
    getSitemapIndexData,
    getLcpPreload,
    buildLayoutContext,
}
