const {
    SITE_NAME,
    SITE_DESCRIPTION,
    AUTHOR_NAME,
    AUTHOR_URL,
    TWITTER_HANDLE,
    GA_MEASUREMENT_ID,
    SITE_NAVIGATION,
    SITE_SOCIALS,
    DEFAULT_SOCIAL_LINKS,
    DEFAULT_SITE_SETTINGS,
} = require('./utils/constants.js')
const {
    getBaseUrl,
    getNavbarLinks,
    getFooterLinks,
    getSocialLinks,
    getSiteSettings,
} = require('./utils/albums.js')

/** @type {import('pocketpages').MiddlewareLoaderFunc} */
module.exports = function (api) {
    let cookieValue = 'dark'
    try {
        // api.request.cookies is a function in the JS bridge
        const cookiesMap = api.request.cookies()

        if (cookiesMap && cookiesMap.theme) {
            cookieValue = cookiesMap.theme.value || cookiesMap.theme
        }
    } catch (e) {
        if (typeof $app !== 'undefined' && $app.logger) {
            $app.logger().warn('Error reading cookies', 'error', e)
        }
    }

    let pathname = '/'
    try {
        if (api.request?.url?.pathname) {
            pathname = api.request.url.pathname
        }
    } catch (_) {}

    try {
        if (api.response?.header) {
            api.response.header(
                'Cache-Control',
                'no-cache, private, must-revalidate'
            )
            api.response.header('Vary', 'Cookie')
            api.response.header(
                'Permissions-Policy',
                'camera=(), microphone=(), geolocation=()'
            )
            api.response.header(
                'Content-Security-Policy',
                [
                    "default-src 'self'",
                    "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com https://*.youtube.com https://youtube.com https://*.ytimg.com https://www.googletagmanager.com https://www.google.com https://cdnjs.cloudflare.com",
                    "frame-src 'self' https://challenges.cloudflare.com https://*.youtube.com https://youtube.com https://*.youtube-nocookie.com",
                    "frame-ancestors 'self'",
                    "img-src 'self' data: blob: https:",
                    "connect-src 'self' https://challenges.cloudflare.com https://cloudflareinsights.com https://static.cloudflareinsights.com https://*.youtube.com https://youtubei.googleapis.com https://yt3.ggpht.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
                    "media-src 'self' blob: https://*.youtube.com https://*.googlevideo.com",
                    "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com",
                    "font-src 'self' data:",
                    "worker-src 'self' blob:",
                ].join('; ')
            )
        }
    } catch (_) {}

    const site = getSiteSettings()
    const resolvedSiteName = site.site_title || SITE_NAME
    const resolvedSiteDesc = site.site_description || SITE_DESCRIPTION
    const resolvedAuthorName = site.author_name || AUTHOR_NAME
    const resolvedAuthorUrl = site.author_url || AUTHOR_URL
    const resolvedTwitter = site.twitter_handle || TWITTER_HANDLE
    const resolvedGaId = site.ga_measurement_id || GA_MEASUREMENT_ID
    const resolvedLocale = site.og_locale || 'en_CA'
    const baseUrl = getBaseUrl(site.base_url)
    const pageUrl = pathname === '/' ? `${baseUrl}/` : `${baseUrl}${pathname}`
    const ogImgSetting = site.og_image || '/og-image.png'
    const defaultOgImage = /^https?:\/\//i.test(ogImgSetting)
        ? ogImgSetting
        : `${baseUrl}${ogImgSetting.startsWith('/') ? '' : '/'}${ogImgSetting}`
    const defaultOgImageMime = defaultOgImage.toLowerCase().includes('.webp')
        ? 'image/webp'
        : defaultOgImage.toLowerCase().includes('.jpg') ||
            defaultOgImage.toLowerCase().includes('.jpeg')
          ? 'image/jpeg'
          : 'image/png'

    return {
        currentPath: pathname,
        baseUrl,
        siteName: resolvedSiteName,
        navbarTitle: site.navbar_title || DEFAULT_SITE_SETTINGS.navbar_title,
        navbarSubtitle:
            site.navbar_subtitle || DEFAULT_SITE_SETTINGS.navbar_subtitle,
        footerText: site.footer_text || '',
        homeSocialsTitle:
            site.home_socials_title || DEFAULT_SITE_SETTINGS.home_socials_title,
        homeSocialsName:
            site.home_socials_name || DEFAULT_SITE_SETTINGS.home_socials_name,
        homeSocialsBio:
            site.home_socials_bio || DEFAULT_SITE_SETTINGS.home_socials_bio,
        siteDescription: resolvedSiteDesc,
        authorName: resolvedAuthorName,
        authorUrl: resolvedAuthorUrl,
        twitterHandle: resolvedTwitter,
        ogLocale: resolvedLocale,
        ogImage: defaultOgImage,
        gaMeasurementId: resolvedGaId,
        metadata: [
            // Basic metadata
            { name: 'title', content: resolvedSiteName },
            { name: 'description', content: resolvedSiteDesc },
            { name: 'url', content: pageUrl },
            {
                name: 'robots',
                content:
                    'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
            },

            // Open Graph metadata
            { name: 'og:title', content: resolvedSiteName },
            { name: 'og:type', content: 'website' },
            { name: 'og:url', content: pageUrl },
            { name: 'og:image', content: defaultOgImage },
            { name: 'og:image:secure_url', content: defaultOgImage },
            { name: 'og:image:type', content: defaultOgImageMime },
            { name: 'og:image:alt', content: `${resolvedSiteName} Cover` },
            { name: 'og:image:width', content: '1200' },
            { name: 'og:image:height', content: '630' },
            { name: 'og:description', content: resolvedSiteDesc },
            { name: 'og:site_name', content: resolvedSiteName },
            { name: 'og:locale', content: resolvedLocale },

            // Author details
            { name: 'author', content: resolvedAuthorName },
            { name: 'article:author', content: resolvedAuthorUrl },
            { name: 'article:author:name', content: resolvedAuthorName },
            { name: 'article:publisher', content: `${resolvedAuthorUrl}/` },

            // Twitter Card metadata
            { name: 'twitter:card', content: 'summary_large_image' },
            { name: 'twitter:site', content: resolvedTwitter },
            { name: 'twitter:creator', content: resolvedTwitter },
            { name: 'twitter:title', content: resolvedSiteName },
            { name: 'twitter:description', content: resolvedSiteDesc },
            { name: 'twitter:image', content: defaultOgImage },
            { name: 'twitter:url', content: pageUrl },
        ],
        theme: cookieValue,
        navigation: SITE_NAVIGATION,
        socials: typeof $app !== 'undefined' ? getNavbarLinks() : SITE_SOCIALS,
        footerLinks: typeof $app !== 'undefined' ? getFooterLinks() : [],
        socialLinks:
            typeof $app !== 'undefined'
                ? getSocialLinks()
                : DEFAULT_SOCIAL_LINKS,
    }
}
