const { SITE_NAME, AUTHOR_NAME, STATIC_PAGES } = require('./constants.js')
const {
    getRecordString,
    getBaseUrl,
    getImageUrl,
    getPostUrl,
    getPostDateRaw,
    toNoCookie,
    extractPreviewText,
    extractPostTags,
    escapeXml,
    escapeCdata,
    safeToIsoString,
} = require('./format.js')
const { getAllPosts, getSiteSettings } = require('./pocket.js')

function formatSitemapIsoDate(rawDate) {
    return (safeToIsoString(rawDate) || new Date().toISOString()).replace(
        /\.\d{3}Z$/,
        'Z'
    )
}

function logFeedError(message, err) {
    if (typeof $app !== 'undefined' && $app?.logger) {
        $app.logger().error(message, 'error', err)
    }
}

/**
 * Build the RSS 2.0 XML feed for published albums.
 * @param {{ getPosts?: Function, siteSettings?: Object }} [options]
 * @returns {string}
 */
function buildRssFeedXml(options = {}) {
    const site = options.siteSettings || getSiteSettings()
    const siteName = site.site_title || SITE_NAME
    const authorName = site.author_name || AUTHOR_NAME
    const baseUrl = getBaseUrl(site.base_url)
    const fetchPosts =
        options.getPosts ||
        (() => getAllPosts('albums', '-manualPublishDate,-updated'))

    let posts = []
    try {
        posts = (fetchPosts() || []).map((p) => ({
            record: p,
            date: new Date(getPostDateRaw(p, false) || Date.now()),
        }))
    } catch (err) {
        logFeedError('Error loading albums for RSS', err)
    }

    posts.sort((a, b) => b.date.getTime() - a.date.getTime())

    const feedTitle = siteName
    const feedLink = `${baseUrl}/`
    const selfLink = `${baseUrl}/rss.xml`
    const buildDate = new Date().toUTCString()
    const description =
        site.site_description ||
        `${feedTitle} — Visual stories and photography albums by ${authorName}.`

    const items = posts
        .map(({ record: post, date }) => {
            const pubDate = date.toUTCString()
            const title = getRecordString(post, 'title') || 'Untitled'
            const postLink = `${baseUrl}${getPostUrl(post.id, title, false)}`

            const rawPreviewContent =
                getRecordString(post, 'description') ||
                getRecordString(post, 'content')
            const rawFullContent =
                getRecordString(post, 'content') ||
                getRecordString(post, 'description')
            const preview = extractPreviewText(rawPreviewContent)
            const postDesc =
                preview.substring(0, 300) + (preview.length > 300 ? '...' : '')
            const fullContent = toNoCookie(rawFullContent)
            const imgUrl = getImageUrl(post)

            const tags = ['Photography', ...extractPostTags(post, false)]
            const categoriesXml = tags
                .map(
                    (t) =>
                        `      <category><![CDATA[${escapeCdata(t)}]]></category>`
                )
                .join('\n')

            let mediaXml = ''
            if (imgUrl) {
                const mime = imgUrl.endsWith('.webp')
                    ? 'image/webp'
                    : imgUrl.endsWith('.png')
                      ? 'image/png'
                      : 'image/jpeg'
                mediaXml = `
      <media:content url="${escapeXml(imgUrl)}" medium="image" />
      <media:thumbnail url="${escapeXml(imgUrl)}" />
      <enclosure url="${escapeXml(imgUrl)}" type="${escapeXml(mime)}" length="0" />`
            }

            return `
    <item>
      <title><![CDATA[${escapeCdata(title)}]]></title>
      <link>${escapeXml(postLink)}</link>
      <guid isPermaLink="true">${escapeXml(postLink)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <dc:creator><![CDATA[${escapeCdata(authorName)}]]></dc:creator>
${categoriesXml}
      <description><![CDATA[${escapeCdata(postDesc)}]]></description>
      <content:encoded><![CDATA[${escapeCdata(fullContent)}]]></content:encoded>${mediaXml}
    </item>`
        })
        .join('')

    return `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <link>${escapeXml(feedLink)}</link>
    <description>${escapeXml(description)}</description>
    <language>en-ca</language>
    <lastBuildDate>${escapeXml(buildDate)}</lastBuildDate>
    <managingEditor>${escapeXml(authorName)}</managingEditor>
    <webMaster>${escapeXml(authorName)}</webMaster>
    <image>
      <url>${escapeXml(baseUrl)}/icons/icon-192.png</url>
      <title>${escapeXml(feedTitle)}</title>
      <link>${escapeXml(feedLink)}</link>
    </image>
    <atom:link href="${escapeXml(selfLink)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`
}

/**
 * Build the XML sitemap for static pages and album entries.
 * @param {{ albums?: Array<Object>, baseUrl?: string }} sitemapData
 * @returns {string}
 */
function buildSitemapXml(sitemapData = {}) {
    const albumRecords = sitemapData.albums || []
    const siteBaseUrl = sitemapData.baseUrl || getBaseUrl()

    const latestAlbumUpdate =
        albumRecords.length > 0
            ? formatSitemapIsoDate(
                  getRecordString(albumRecords[0], 'updated') ||
                      getRecordString(albumRecords[0], 'created')
              )
            : formatSitemapIsoDate()

    const staticPages = [
        {
            loc: `${siteBaseUrl}/`,
            lastmod: latestAlbumUpdate,
            priority: '1.00',
            changefreq: 'weekly',
        },
        ...Object.keys(STATIC_PAGES).map((key) => ({
            loc: `${siteBaseUrl}${STATIC_PAGES[key].path}`,
            lastmod: latestAlbumUpdate,
            priority: key === 'faq' ? '0.60' : '0.30',
            changefreq: key === 'faq' ? 'monthly' : 'yearly',
        })),
    ]

    const renderUrl = ({ loc, lastmod, changefreq, priority, image }) => {
        let xml = `  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>${escapeXml(changefreq)}</changefreq>
    <priority>${escapeXml(priority)}</priority>`
        if (image && image.loc) {
            xml += `
    <image:image>
      <image:loc>${escapeXml(image.loc)}</image:loc>`
            if (image.title) {
                xml += `
      <image:title>${escapeXml(image.title)}</image:title>`
            }
            if (image.caption) {
                xml += `
      <image:caption>${escapeXml(image.caption)}</image:caption>`
            }
            xml += `
    </image:image>`
        }
        xml += `\n  </url>`
        return xml
    }

    const xmlStaticPages = staticPages.map(renderUrl).join('\n')
    const xmlAlbums = albumRecords
        .filter((post) => post && post.id)
        .map((post) => {
            const imgUrl = getImageUrl(post)
            const postTitle = getRecordString(post, 'title') || 'Untitled'
            const coverAlt = getRecordString(post, 'coverImageAlt') || postTitle
            return renderUrl({
                loc: `${siteBaseUrl}${getPostUrl(post.id, postTitle, false)}`,
                lastmod: formatSitemapIsoDate(
                    getRecordString(post, 'updated') ||
                        getRecordString(post, 'created')
                ),
                changefreq: 'weekly',
                priority: '0.80',
                image: imgUrl
                    ? { loc: imgUrl, title: postTitle, caption: coverAlt }
                    : null,
            })
        })
        .join('\n')

    const sections = [xmlStaticPages, xmlAlbums].filter(Boolean).join('\n')

    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sections}
</urlset>`
}

/**
 * Build the XML sitemap index referencing `/sitemap.xml`.
 * @param {{ latestUpdateRaw?: string|null, baseUrl?: string }} indexData
 * @returns {string}
 */
function buildSitemapIndexXml(indexData = {}) {
    const siteBaseUrl = indexData.baseUrl || getBaseUrl()
    const latestUpdate = formatSitemapIsoDate(indexData.latestUpdateRaw)

    return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${escapeXml(siteBaseUrl)}/sitemap.xml</loc>
    <lastmod>${escapeXml(latestUpdate)}</lastmod>
  </sitemap>
</sitemapindex>`
}

module.exports = {
    formatSitemapIsoDate,
    buildRssFeedXml,
    buildSitemapXml,
    buildSitemapIndexXml,
}
