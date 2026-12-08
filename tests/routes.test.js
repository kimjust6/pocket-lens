const { describe, it, afterEach } = require('node:test')
const assert = require('node:assert/strict')

const middleware = require('../pb_hooks/pages/+middleware.js')
const { handleSinglePostRoute } = require('../pb_hooks/pages/utils/albums.js')

describe('middleware & route controllers', () => {
    const origApp = global.$app

    afterEach(() => {
        if (origApp === undefined) delete global.$app
        else global.$app = origApp
    })

    it('sets security headers including Content-Security-Policy with frame-ancestors', () => {
        const headers = {}
        const ctx = middleware({
            request: {
                cookies: () => ({ theme: { value: 'nord' } }),
                url: { pathname: '/blog/posts' },
            },
            response: {
                header(k, v) {
                    headers[k] = v
                },
            },
        })

        assert.equal(ctx.theme, 'nord')
        assert.equal(ctx.currentPath, '/blog/posts')
        assert.match(
            headers['Content-Security-Policy'],
            /frame-ancestors 'self'/
        )
        assert.match(
            headers['Content-Security-Policy'],
            /img-src 'self' data: blob: https:/
        )
        assert.match(
            headers['Content-Security-Policy'],
            /connect-src [^;]*https:\/\/\*\.google-analytics\.com/
        )
        assert.ok(!headers['Content-Security-Policy'].includes("'unsafe-eval'"))
        assert.equal(
            headers['Permissions-Policy'],
            'camera=(), microphone=(), geolocation=()'
        )
        assert.equal(headers['Vary'], 'Cookie')
    })

    it('handles RSS redirects and 404 not-found routes cleanly', () => {
        let redirectedTo = null
        let redirectStatus = null
        const rssResult = handleSinglePostRoute(
            false,
            { title: 'rss.xml' },
            { metadata: [] },
            null,
            {},
            (target, status) => {
                redirectedTo = target
                redirectStatus = status
            }
        )
        assert.equal(redirectedTo, '/rss.xml?topic=blog')
        assert.deepEqual(redirectStatus, { status: 301 })
        assert.equal(rssResult.isLegacyPost, true)

        global.$app = {
            findFirstRecordByFilter: () => null,
            findRecordsByFilter: () => [],
        }
        const api = {}
        const data = { metadata: [] }
        const missingResult = handleSinglePostRoute(
            false,
            { title: 'missing', id: 'nonexistent' },
            data,
            null,
            api
        )
        assert.equal(api.status, 404)
        assert.equal(data.initialRouteData.type, 'not-found')
        assert.equal(missingResult.singleBlogView, null)
    })

    it('compiles all EJS templates without syntax errors', () => {
        const fs = require('node:fs')
        const path = require('node:path')
        const ejs = require('pocketbase-ejs')
        const pagesDir = path.join(__dirname, '..', 'pb_hooks', 'pages')
        const compileDir = (dir) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const fullPath = path.join(dir, entry.name)
                if (entry.isDirectory()) {
                    compileDir(fullPath)
                } else if (entry.name.endsWith('.ejs')) {
                    const src = fs
                        .readFileSync(fullPath, 'utf8')
                        .replace(/<script\s+server>/gi, '<%')
                        .replace(/<\/script>/gi, '%>')
                    assert.doesNotThrow(
                        () => ejs.compile(src),
                        `EJS compilation failed for ${fullPath}`
                    )
                }
            }
        }
        compileDir(pagesDir)
    })
})
