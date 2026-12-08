const { describe, it } = require('node:test')
const assert = require('node:assert/strict')

const {
    formatDateTime,
    safeToIsoString,
    sanitizeHtml,
    slugifyTitle,
    getPostUrl,
    escapeXml,
    escapeCdata,
    extractPreviewText,
    toNoCookie,
} = require('../pb_hooks/pages/utils/format.js')
const {
    sanitizeSearchTerm,
    trackGAEvent,
} = require('../pb_hooks/pages/utils/analytics.js')
const { ICON_DEFS, renderIconSvg } = require('../pb_hooks/pages/utils/icons.js')
const {
    applyStaticPageMetadata,
    buildJsonLdGraph,
} = require('../pb_hooks/pages/utils/seo.js')
const {
    decodeHttpBody,
    isSafeExternalUrl,
    extractDownloadFilename,
} = require('../pb_hooks/pages/utils/http.js')
const {
    getConfigValue,
    getAppEnv,
    isDevEnv,
    buildSearchFilter,
    createTtlCache,
} = require('../pb_hooks/pages/utils/pocket.js')
const {
    getTurnstileSiteKey,
    getTurnstileSecretKey,
    verifyTurnstileToken,
    issueDownloadToken,
    validateDownloadToken,
} = require('../pb_hooks/pages/utils/turnstile.js')
const {
    extractAlbumMetadataFromHtml,
} = require('../pb_hooks/pages/utils/albumScraper.js')
const {
    GOOGLE_PHOTOS_SCOPES,
    parseSyncUrls,
    isGooglePhotosUrl,
    fetchGoogleAccessToken,
    createGoogleOAuthState,
    consumeGoogleOAuthState,
    buildGoogleAuthUrl,
    exchangeGoogleAuthCode,
    listGoogleAccountAlbums,
    syncConfiguredAlbums,
} = require('../pb_hooks/pages/utils/albumSync.js')

describe('format helpers', () => {
    it('formats valid dates and returns empty string for invalid dates', () => {
        assert.equal(formatDateTime(new Date(2026, 0, 5)), 'Jan 05, 2026')
        assert.equal(formatDateTime(new Date('not-a-date')), '')
    })

    it('slugifies titles and builds canonical post URLs', () => {
        assert.equal(slugifyTitle('Hello, World! 2026'), 'hello-world-2026')
        assert.equal(
            getPostUrl('abc123', 'Hello, World!', false),
            '/albums/hello-world/abc123'
        )
    })

    it('escapes XML and CDATA safely', () => {
        assert.equal(
            escapeXml(`<a href="x&y">'test'</a>`),
            '&lt;a href=&quot;x&amp;y&quot;&gt;&apos;test&apos;&lt;/a&gt;'
        )
        assert.equal(escapeCdata('foo]]>bar'), 'foo]]]]><![CDATA[>bar')
    })

    it('extracts preview text without leading headings or HTML tags', () => {
        const html =
            '<h2>Intro</h2><p><strong>Note:</strong> Hello &amp; welcome&nbsp;world.</p>'
        assert.equal(extractPreviewText(html), 'Hello & welcome world.')
    })

    it('rewrites YouTube iframes to youtube-nocookie with responsive styles', () => {
        const out = toNoCookie(
            '<iframe width="560" height="315" src="https://www.youtube.com/embed/abc"></iframe>'
        )
        assert.match(out, /https:\/\/www\.youtube-nocookie\.com\/embed\/abc/)
        assert.match(out, /aspect-ratio: 560 \/ 315/)
        assert.match(out, /loading="lazy"/)
        assert.match(
            out,
            /sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"/
        )
    })

    it('safely converts valid dates to ISO and returns null for invalid dates', () => {
        assert.equal(
            safeToIsoString('2026-11-24T12:00:00Z'),
            '2026-11-24T12:00:00.000Z'
        )
        assert.equal(safeToIsoString('not-a-date'), null)
        assert.equal(safeToIsoString(''), null)
    })

    it('sanitizes dangerous HTML tags, event handlers, and javascript URIs while keeping safe content', () => {
        const dirty =
            '<p onclick="alert(1)">Hello</p><script>evil()</script><a href="javascript:alert(2)">bad</a><pre><code>const x = 1;</code></pre>'
        const clean = sanitizeHtml(dirty)
        assert.ok(!clean.includes('<script'))
        assert.ok(!clean.includes('onclick='))
        assert.ok(!clean.includes('javascript:'))
        assert.ok(clean.includes('<p>Hello</p>'))
        assert.ok(clean.includes('<pre><code>const x = 1;</code></pre>'))
    })
})

describe('analytics & privacy helpers', () => {
    it('sanitizes search terms and drops sensitive inputs', () => {
        assert.equal(
            sanitizeSearchTerm('<b>bouldering</b> v4'),
            'bouldering v4'
        )
        assert.equal(sanitizeSearchTerm('user@example.com'), '')
        assert.equal(sanitizeSearchTerm('https://evil.test/token'), '')
        assert.equal(sanitizeSearchTerm('my password here'), '')
    })

    it('enforces privacy flags in trackGAEvent via injected httpSend', () => {
        let sent = null
        trackGAEvent('search', { search_term: 'vue' }, null, {
            getSecret: () => 'ga-secret',
            httpSend: (opts) => {
                sent = JSON.parse(opts.body)
            },
        })
        assert.equal(sent.events[0].name, 'search')
        assert.equal(sent.events[0].params.anonymize_ip, true)
        assert.equal(sent.events[0].params.allow_google_signals, false)
    })

    it('renders shared SVG icons cleanly from ICON_DEFS', () => {
        assert.ok(ICON_DEFS.sun && ICON_DEFS.moon)
        const svg = renderIconSvg('sun', {
            svgId: 'theme-icon-sun',
            iconClass: 'h-5 w-5',
        })
        assert.match(svg, /^<svg id="theme-icon-sun"/)
        assert.match(svg, /class="h-5 w-5"/)
        assert.equal(renderIconSvg('nonexistent'), '')
    })
})

describe('seo helpers', () => {
    it('applies static page metadata and robots noindex on notfound', () => {
        const meta = []
        applyStaticPageMetadata(meta, 'faq')
        assert.ok(
            meta.some(
                (m) =>
                    m.name === 'title' &&
                    m.content.includes('Frequently Asked Questions')
            )
        )

        const nfMeta = []
        applyStaticPageMetadata(nfMeta, 'notfound')
        assert.equal(
            nfMeta.find((m) => m.name === 'robots')?.content,
            'noindex, nofollow'
        )
    })

    it('builds JSON-LD graph with WebSite, Person, BreadcrumbList, and ImageGallery', () => {
        const graph = buildJsonLdGraph({
            baseUrl: 'https://lens.jkim.win',
            currentPath: '/climbing/v5-send/123',
            siteName: 'Frame',
            siteDescription: 'Notes',
            authorName: 'Frank Huang',
            authorUrl: 'https://www.jkim.win',
            socials: [{ url: 'https://www.jkim.win' }],
            metadata: [
                { name: 'og:type', content: 'article' },
                { name: 'og:title', content: 'V5 Send' },
                {
                    name: 'og:url',
                    content: 'https://lens.jkim.win/climbing/v5-send/123',
                },
                { name: 'article:word_count', content: '400' },
            ],
        })
        assert.equal(graph['@context'], 'https://schema.org')
        const types = graph['@graph'].map((n) => n['@type'])
        assert.deepEqual(types, [
            'WebSite',
            'Person',
            'BreadcrumbList',
            'ImageGallery',
        ])
        assert.equal(graph['@graph'][3].wordCount, 400)

        assert.equal(
            buildJsonLdGraph({
                metadata: [{ name: 'robots', content: 'noindex, nofollow' }],
            }),
            null
        )
    })

    it('builds FAQPage and ImageGallery JSON-LD for /faq and /', () => {
        const faqGraph = buildJsonLdGraph({
            baseUrl: 'https://lens.pockethost.io',
            currentPath: '/faq',
            metadata: [{ name: 'title', content: 'FAQ' }],
        })
        const faqNode = faqGraph['@graph'].find((n) => n['@type'] === 'FAQPage')
        assert.ok(faqNode)
        assert.ok(
            Array.isArray(faqNode.mainEntity) && faqNode.mainEntity.length > 0
        )
        const breadcrumbNode = faqGraph['@graph'].find(
            (n) => n['@type'] === 'BreadcrumbList'
        )
        assert.ok(breadcrumbNode)
        assert.equal(typeof breadcrumbNode.itemListElement[1].name, 'string')
        assert.ok(breadcrumbNode.itemListElement[1].name.length > 0)

        const homeGraph = buildJsonLdGraph({
            baseUrl: 'https://lens.pockethost.io',
            currentPath: '/',
            metadata: [{ name: 'title', content: 'Frame' }],
            initialRouteData: {
                type: 'lens-gallery',
                items: [
                    {
                        title: 'Alps',
                        postUrl: '/albums/alps/1',
                        fullUrl: 'https://example.com/1.jpg',
                    },
                ],
            },
        })
        const galleryNode = homeGraph['@graph'].find(
            (n) => n['@type'] === 'ImageGallery'
        )
        assert.ok(galleryNode)
        assert.equal(galleryNode.mainEntity['@type'], 'ItemList')
        assert.equal(
            galleryNode.mainEntity.itemListElement[0].url,
            'https://lens.pockethost.io/albums/alps/1'
        )
    })
})

describe('http & config helpers', () => {
    it('decodes byte arrays', () => {
        const bytes = Array.from(Buffer.from('{"ok":true}', 'utf8'))
        assert.equal(decodeHttpBody(bytes), '{"ok":true}')
    })

    it('reads config values from process.env', () => {
        process.env.TEST_POCKET_LENS_CFG = '  hello-cfg  '
        assert.equal(getConfigValue('TEST_POCKET_LENS_CFG', ''), 'hello-cfg')
        delete process.env.TEST_POCKET_LENS_CFG
    })

    it('builds matching PocketBase and SQL search filters and escapes LIKE wildcards', () => {
        const filter = buildSearchFilter(['title', 'tags'], 'pocketbase vue')
        assert.equal(
            filter.filterClause,
            '((title ~ {:qw_0} || tags ~ {:qw_0}) && (title ~ {:qw_1} || tags ~ {:qw_1}))'
        )
        assert.deepEqual(filter.filterParams, {
            qw_0: 'pocketbase',
            qw_1: 'vue',
        })

        const wildcardFilter = buildSearchFilter(['title'], '100%_test')
        assert.equal(
            wildcardFilter.sqlCondition.params.query,
            '%100\\%\\_test%'
        )
        assert.match(wildcardFilter.sqlCondition.expr, /ESCAPE '\\'/)
    })

    it('validates external URLs against SSRF targets', () => {
        assert.equal(isSafeExternalUrl('https://photos.app.goo.gl/abc'), true)
        assert.equal(
            isSafeExternalUrl('https://lh3.googleusercontent.com/pw/123'),
            true
        )
        assert.equal(isSafeExternalUrl('http://127.0.0.1:8090/api'), false)
        assert.equal(isSafeExternalUrl('http://localhost/admin'), false)
        assert.equal(
            isSafeExternalUrl('http://169.254.169.254/latest/meta-data'),
            false
        )
        assert.equal(isSafeExternalUrl('http://10.0.0.1/secret'), false)
        assert.equal(isSafeExternalUrl('http://192.168.1.1/'), false)
        assert.equal(isSafeExternalUrl('http://[::1]/'), false)
        assert.equal(isSafeExternalUrl('https://user:pass@example.com/'), false)
        assert.equal(isSafeExternalUrl('file:///etc/passwd'), false)
    })

    it('bounds createTtlCache size and evicts oldest entries', () => {
        const cache = createTtlCache(60000, 2)
        cache.set('a', 1)
        cache.set('b', 2)
        cache.set('c', 3)
        assert.equal(cache.get('a'), undefined)
        assert.equal(cache.get('b'), 2)
        assert.equal(cache.get('c'), 3)
    })

    it('strips svg, math, srcdoc, non-YouTube iframes, and data URIs in sanitizeHtml', () => {
        const dirty =
            '<p>Hi</p><svg onload="alert(1)"><script>x</script></svg><iframe src="https://evil.com" srcdoc="<script>1</script>"></iframe><a href="data:text/html,hi">x</a>'
        const clean = sanitizeHtml(dirty)
        assert.equal(clean.includes('<svg'), false)
        assert.equal(clean.includes('evil.com'), false)
        assert.equal(clean.includes('srcdoc'), false)
        assert.equal(clean.includes('data:text/html'), false)
        assert.match(clean, /<p>Hi<\/p>/)
    })

    it('verifies Turnstile tokens and scopes download tokens to an album', () => {
        const failRes = verifyTurnstileToken('', '1.2.3.4', {
            secret: 'sec-123',
        })
        assert.equal(failRes.success, false)
        assert.deepEqual(failRes.errorCodes, ['missing-input-response'])

        let sentOpts = null
        const okRes = verifyTurnstileToken('tok-abc', '1.2.3.4', {
            secret: 'sec-123',
            httpSend: (opts) => {
                sentOpts = opts
                return { statusCode: 200, json: { success: true } }
            },
        })
        assert.equal(okRes.success, true)
        assert.match(sentOpts.url, /challenges\.cloudflare\.com\/turnstile/)

        const dlToken = issueDownloadToken('album-42', {
            randomToken: () => 'dl-xyz',
        })
        assert.equal(dlToken, 'dl-xyz')
        assert.equal(validateDownloadToken('dl-xyz', 'album-42'), true)
        assert.equal(validateDownloadToken('dl-xyz', 'album-99'), false)
        assert.equal(validateDownloadToken('wrong', 'album-42'), false)
    })

    it('detects dev vs prod from APP_ENV and gates Turnstile test keys', () => {
        const prevAppEnv = process.env.APP_ENV
        const prevSiteKey = process.env.TURNSTILE_SITE_KEY
        const prevSecretKey = process.env.TURNSTILE_SECRET_KEY
        try {
            delete process.env.APP_ENV
            delete process.env.TURNSTILE_SITE_KEY
            delete process.env.TURNSTILE_SECRET_KEY
            assert.equal(getAppEnv(), 'prod')
            assert.equal(isDevEnv(), false)
            assert.equal(getTurnstileSiteKey(), '')
            assert.equal(getTurnstileSecretKey(), '')

            process.env.APP_ENV = 'prod'
            assert.equal(getAppEnv(), 'prod')
            assert.equal(isDevEnv(), false)
            assert.equal(getTurnstileSiteKey(), '')

            process.env.APP_ENV = 'dev'
            assert.equal(getAppEnv(), 'dev')
            assert.equal(isDevEnv(), true)
            assert.equal(getTurnstileSiteKey(), '1x00000000000000000000AA')
            assert.equal(
                getTurnstileSecretKey(),
                '1x0000000000000000000000000000000AA'
            )

            process.env.APP_ENV = 'development'
            assert.equal(isDevEnv(), true)
        } finally {
            if (prevAppEnv === undefined) delete process.env.APP_ENV
            else process.env.APP_ENV = prevAppEnv
            if (prevSiteKey === undefined) delete process.env.TURNSTILE_SITE_KEY
            else process.env.TURNSTILE_SITE_KEY = prevSiteKey
            if (prevSecretKey === undefined)
                delete process.env.TURNSTILE_SECRET_KEY
            else process.env.TURNSTILE_SECRET_KEY = prevSecretKey
        }
    })

    it('extracts album metadata and syncs configured Google Photos / Immich URLs', () => {
        const meta = extractAlbumMetadataFromHtml(
            '<meta property="og:title" content="Yosemite &amp; Half Dome - Google Photos"><meta property="og:description" content="Granite days">'
        )
        assert.deepEqual(meta, {
            title: 'Yosemite & Half Dome',
            description: 'Granite days',
        })

        const parsed = parseSyncUrls(
            'https://photos.app.goo.gl/abc123\nhttp://127.0.0.1/bad, https://photos.app.goo.gl/abc123; https://immich.example.com/share/xyz'
        )
        assert.deepEqual(parsed, [
            'https://photos.app.goo.gl/abc123',
            'https://immich.example.com/share/xyz',
        ])
        assert.equal(
            isGooglePhotosUrl('https://photos.app.goo.gl/abc123'),
            true
        )
        assert.equal(
            isGooglePhotosUrl('https://immich.example.com/share/xyz'),
            false
        )

        const createdRecords = []
        const updatedRecords = []
        const existing = [
            {
                id: 'alb-1',
                isDisplayed: true,
                title: '',
                description: '',
                googlePhotosUrl: 'https://photos.app.goo.gl/existing',
                immichUrl: '',
            },
        ]

        const summary = syncConfiguredAlbums({
            syncUrls:
                'https://photos.app.goo.gl/existing, https://photos.app.goo.gl/new-album',
            findAllAlbums: () => existing,
            updateAlbum: (rec, patch) => {
                updatedRecords.push({ id: rec.id, patch })
            },
            createAlbum: (fields) => {
                createdRecords.push(fields)
            },
            httpSend: ({ url }) => ({
                statusCode: 200,
                raw: `<meta property="og:title" content="Title for ${url.split('/').pop()} - Google Photos"><meta property="og:description" content="Desc"><meta property="og:image" content="https://lh3.googleusercontent.com/pw/ABC123=w1080-no">`,
            }),
        })

        assert.equal(summary.refreshed, 1)
        assert.equal(summary.updated, 1)
        assert.equal(summary.skipped, 1)
        assert.equal(summary.created, 1)
        assert.deepEqual(summary.errors, [])
        assert.equal(updatedRecords[0].patch.title, 'Title for existing')
        assert.equal(createdRecords[0].title, 'Title for new-album')
        assert.equal(
            createdRecords[0].googlePhotosUrl,
            'https://photos.app.goo.gl/new-album'
        )
        assert.equal(createdRecords[0].isDisplayed, false)
    })

    it('discovers albums from a Google account via OAuth2 refresh token', () => {
        const created = []
        const mockHttpSend = ({ url }) => {
            if (url === 'https://oauth2.googleapis.com/token') {
                return {
                    statusCode: 200,
                    json: { access_token: 'tok-123' },
                }
            }
            if (url.includes('/v1/sharedAlbums')) {
                return {
                    statusCode: 200,
                    json: {
                        sharedAlbums: [
                            {
                                id: 'ga-1',
                                title: 'Shared Trip',
                                shareInfo: {
                                    shareableUrl:
                                        'https://photos.app.goo.gl/shared-trip',
                                },
                            },
                        ],
                    },
                }
            }
            if (url.includes('/v1/albums') && !url.includes('pageToken=')) {
                return {
                    statusCode: 200,
                    json: {
                        albums: [
                            {
                                id: 'ga-1',
                                title: 'Shared Trip',
                                productUrl:
                                    'https://photos.google.com/lr/album/ga-1',
                            },
                        ],
                        nextPageToken: 'p2',
                    },
                }
            }
            if (url.includes('pageToken=p2')) {
                return {
                    statusCode: 200,
                    json: {
                        albums: [
                            {
                                id: 'ga-2',
                                title: 'Bouldering',
                                productUrl:
                                    'https://photos.google.com/lr/album/ga-2',
                            },
                        ],
                    },
                }
            }
            return { statusCode: 404, json: {} }
        }

        const token = fetchGoogleAccessToken({
            clientId: 'cid',
            clientSecret: 'csec',
            refreshToken: 'rtok',
            httpSend: mockHttpSend,
        })
        assert.equal(token, 'tok-123')

        const discovered = listGoogleAccountAlbums({
            accessToken: token,
            httpSend: mockHttpSend,
        })
        assert.equal(discovered.length, 2)
        assert.equal(discovered[0].url, 'https://photos.app.goo.gl/shared-trip')
        assert.equal(discovered[1].title, 'Bouldering')

        const summary = syncConfiguredAlbums({
            syncUrls: '',
            googleClientId: 'cid',
            googleClientSecret: 'csec',
            googleRefreshToken: 'rtok',
            findAllAlbums: () => [],
            createAlbum: (fields) => created.push(fields),
            httpSend: mockHttpSend,
        })

        assert.equal(summary.created, 2)
        assert.deepEqual(summary.errors, [])
        assert.equal(created[0].isDisplayed, false)
        assert.equal(created[1].title, 'Bouldering')
    })

    it('creates single-use OAuth state, builds Google auth URL, and exchanges code', () => {
        const stateCache = createTtlCache(60000, 10)
        const state = createGoogleOAuthState(
            {
                redirectUri: 'http://localhost:8090/api/google-oauth/callback',
                scope: GOOGLE_PHOTOS_SCOPES.appcreated,
            },
            { randomToken: () => 'st-123', cache: stateCache }
        )
        assert.equal(state, 'st-123')

        const authUrl = buildGoogleAuthUrl({
            clientId: 'cid-1',
            redirectUri: 'http://localhost:8090/api/google-oauth/callback',
            state,
            scope: GOOGLE_PHOTOS_SCOPES.appcreated,
        })
        assert.match(authUrl, /accounts\.google\.com\/o\/oauth2\/v2\/auth/)
        assert.match(authUrl, /access_type=offline/)
        assert.match(authUrl, /prompt=consent/)
        assert.match(authUrl, /state=st-123/)

        const consumed = consumeGoogleOAuthState(state, { cache: stateCache })
        assert.equal(
            consumed.redirectUri,
            'http://localhost:8090/api/google-oauth/callback'
        )
        assert.equal(
            consumeGoogleOAuthState(state, { cache: stateCache }),
            null
        )

        const tokens = exchangeGoogleAuthCode({
            code: 'auth-code-1',
            clientId: 'cid-1',
            clientSecret: 'csec-1',
            redirectUri: 'http://localhost:8090/api/google-oauth/callback',
            httpSend: () => ({
                statusCode: 200,
                json: { access_token: 'acc-1', refresh_token: 'ref-1' },
            }),
        })
        assert.deepEqual(tokens, {
            accessToken: 'acc-1',
            refreshToken: 'ref-1',
        })
    })

    it('extracts original download filenames from Content-Disposition or fallback URL', () => {
        assert.equal(
            extractDownloadFilename({
                'Content-Disposition': ['attachment; filename="DSC_0123.JPG"'],
            }),
            'DSC_0123.JPG'
        )
        assert.equal(
            extractDownloadFilename({
                'content-disposition': [
                    'attachment; filename="fallback.jpg"; filename*=UTF-8\'\'Half%20Dome%20Sunrise.jpg',
                ],
            }),
            'Half Dome Sunrise.jpg'
        )
        assert.equal(
            extractDownloadFilename(
                {},
                'https://example.com/photos/IMG_9876.png?size=full'
            ),
            'IMG_9876.png'
        )
        assert.equal(
            extractDownloadFilename({
                'Content-Disposition': [
                    'attachment; filename="../../evil.jpg"',
                ],
            }),
            'evil.jpg'
        )
        assert.equal(
            extractDownloadFilename(
                {},
                'https://lh3.googleusercontent.com/abc=d'
            ),
            ''
        )
    })
})
