const {
    IMAGE_SIZES,
    POST_TYPE_CONFIG,
    DEFAULT_SITE_SETTINGS,
} = require('./constants.js')
const {
    getLatestAlbumUpdateDate,
    getSitemapPosts,
    getSitemapDiaries,
    getStaticPagesMap,
    getSiteSettings,
} = require('./pocket.js')
const { getBaseUrl, slugifyTitle, getPostUrl } = require('./format.js')
const { getTurnstileSiteKey } = require('./turnstile.js')
const { applyStaticPageMetadata, buildJsonLdGraph } = require('./seo.js')
const {
    prepareAlbumSingleViewData,
    serializeSinglePostPayload,
    getLensAlbumsPayload,
} = require('./viewModels.js')

/**
 * Shared route controller for `/albums/[title]/[id]`.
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
            redirectFn('/rss.xml?topic=albums', {
                status: 301,
            })
            return {
                isClimbing: !!isClimbing,
                isListView: false,
                isLegacyPost: true,
                isCanonicalPost: false,
                redirected: true,
                singleAlbumView: null,
            }
        }
    }

    const isListView = !params.id && (!params.title || params.title === 'index')
    const isLegacyPost =
        !params.id && Boolean(params.title) && params.title !== 'index'
    const isCanonicalPost = Boolean(params.id)

    let viewForRedirect = null
    let singleAlbumView = null
    let redirected = false

    if (isLegacyPost) {
        viewForRedirect = prepareAlbumSingleViewData(
            null,
            !!isClimbing,
            params,
            data,
            req
        )
        if (
            viewForRedirect &&
            viewForRedirect.rawAlbum &&
            typeof redirectFn === 'function'
        ) {
            const rawAlbum = viewForRedirect.rawAlbum
            redirectFn(
                getPostUrl(
                    rawAlbum.id,
                    rawAlbum.getString('title'),
                    isClimbing
                ),
                { status: 301 }
            )
            redirected = true
        }
    } else if (isCanonicalPost) {
        singleAlbumView = prepareAlbumSingleViewData(
            null,
            !!isClimbing,
            params,
            data,
            req
        )
    }

    if (
        !isListView &&
        ((isCanonicalPost && singleAlbumView == null) ||
            (!isCanonicalPost && !viewForRedirect))
    ) {
        api.status = 404
        applyStaticPageMetadata(data?.metadata, 'notfound')
        data.initialRouteData = serializeSinglePostPayload(null, !!isClimbing)
    } else if (isCanonicalPost && singleAlbumView) {
        data.initialRouteData = serializeSinglePostPayload(
            singleAlbumView,
            !!isClimbing
        )
    }

    return {
        isClimbing: !!isClimbing,
        isListView,
        isLegacyPost,
        isCanonicalPost,
        redirected,
        singleAlbumView,
    }
}

/**
 * Fetch lightweight records and base URL for XML sitemap generation.
 */
function getSitemapData() {
    let albums = []
    let diaries = []
    try {
        albums = getSitemapPosts(false) || []
    } catch (err) {
        console.error('Error fetching album posts for sitemap:', err)
    }
    try {
        diaries = getSitemapDiaries() || []
    } catch (err) {
        console.error('Error fetching diary posts for sitemap:', err)
    }
    const site = getSiteSettings()
    return {
        albums,
        diaries,
        staticPages: getStaticPagesMap(),
        baseUrl: getBaseUrl(site.base_url),
        slugifyTitle,
    }
}

/**
 * Lightweight data loader for sitemap-index.xml (LIMIT 1 instead of loading all posts).
 */
function getSitemapIndexData() {
    const site = getSiteSettings()
    return {
        latestUpdateRaw: getLatestAlbumUpdateDate(),
        baseUrl: getBaseUrl(site.base_url),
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
    if (initRoute.type === 'diary-detail' && initRoute.entry?.coverImageUrl) {
        return {
            href: initRoute.entry.coverImageUrl,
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
            siteDescription: data.siteDescription || '',
            authorName: data.authorName || DEFAULT_SITE_SETTINGS.author_name,
            navbarTitle: data.navbarTitle || DEFAULT_SITE_SETTINGS.navbar_title,
            navbarSubtitle:
                data.navbarSubtitle || DEFAULT_SITE_SETTINGS.navbar_subtitle,
            footerText: data.footerText || '',
            currentYear: new Date().getFullYear(),
            navigation: data.navigation || [],
            socials: data.socials || [],
            footerLinks: data.footerLinks || [],
            socialLinks: data.socialLinks || [],
            homeSocialsTitle:
                data.homeSocialsTitle ||
                DEFAULT_SITE_SETTINGS.home_socials_title,
            homeSocialsName:
                data.homeSocialsName || DEFAULT_SITE_SETTINGS.home_socials_name,
            homeSocialsBio:
                data.homeSocialsBio || DEFAULT_SITE_SETTINGS.home_socials_bio,
            sections: {
                albums: pickSectionMeta(POST_TYPE_CONFIG.albums),
            },
            staticPages: Object.values(getStaticPagesMap()),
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
