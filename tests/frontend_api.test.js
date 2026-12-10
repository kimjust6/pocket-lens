const { describe, it } = require('node:test')
const assert = require('node:assert/strict')

require('../pb_public/js/api.js')

const {
    safeDecodePath,
    setBoundedCache,
    getListCacheKey,
    createListSnapshot,
    createAlbumClient,
} = globalThis.AlbumApi

describe('frontend AlbumApi', () => {
    it('decodes URI paths safely and builds stable cache keys', () => {
        assert.equal(
            safeDecodePath('/albums/hello%20world/1'),
            '/albums/hello world/1'
        )
        assert.equal(safeDecodePath('%E0%A4%A'), '%E0%A4%A')
        assert.equal(
            getListCacheKey('albums', {
                page: 2,
                query: 'alps',
            }),
            'section=albums&page=2&query=alps'
        )
    })

    it('evicts oldest entries in setBoundedCache', () => {
        const cache = new Map()
        setBoundedCache(cache, 'a', 1, 2)
        setBoundedCache(cache, 'b', 2, 2)
        setBoundedCache(cache, 'c', 3, 2)
        assert.deepEqual(Array.from(cache.keys()), ['b', 'c'])
    })

    it('seeds and consumes initial payload and caches API responses', async () => {
        const initial = {
            type: 'posts-list',
            isHomepage: true,
            isClimbing: false,
            currentPage: 1,
            totalPages: 3,
            gridPosts: [],
        }
        let fetchCount = 0
        const mockFetch = async (url) => {
            fetchCount++
            if (url.startsWith('/api/posts')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        type: 'posts-list',
                        currentPage: 1,
                        totalPages: 2,
                        gridPosts: [{ id: 'p1' }],
                    }),
                }
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    found: true,
                    canonicalPath: '/albums/hello/p1',
                    post: { id: 'p1', title: 'Hello' },
                }),
            }
        }

        const client = createAlbumClient(initial, mockFetch)
        client.seedCacheFromInitial({ query: {} })
        assert.equal(client.listCache.size, 1)

        const consumed = client.consumeInitialPayload('posts-list')
        assert.equal(consumed.totalPages, 3)
        assert.equal(client.consumeInitialPayload('posts-list'), null)

        // Fetch album list twice -> should hit fetch once and cache second time
        const list1 = await client.fetchPostsPayload('albums', { page: 1 })
        const list2 = await client.fetchPostsPayload('albums', { page: 1 })
        assert.equal(list1, list2)
        assert.equal(fetchCount, 1)

        // Prefetch legacy route returns canonical redirect path
        const redirect = await client.prefetchTargetRoute(
            {
                name: 'album-legacy',
                path: '/albums/old-slug',
                fullPath: '/albums/old-slug',
                params: { title: 'old-slug' },
            },
            { params: {} },
            { aborted: false }
        )
        assert.equal(redirect, '/albums/hello/p1')
        assert.equal(fetchCount, 2)

        // Fetching by id now hits cache
        const cachedPost = await client.fetchSinglePostPayload(false, {
            id: 'p1',
        })
        assert.equal(cachedPost.found, true)
        assert.equal(fetchCount, 2)

        const snap = createListSnapshot('home', {
            currentPage: 1,
            totalPages: 2,
        })
        assert.equal(snap.hasMore, true)
    })

    it('throws on non-404 HTTP errors in fetchSinglePostPayload instead of returning not-found', async () => {
        const mockFetch = async () => ({
            ok: false,
            status: 429,
            json: async () => ({ message: 'Too Many Requests' }),
        })
        const client = createAlbumClient(null, mockFetch)
        await assert.rejects(
            () => client.fetchSinglePostPayload(false, { id: 'p1' }),
            /HTTP 429/
        )

        const notFoundClient = createAlbumClient(null, async () => ({
            ok: false,
            status: 404,
            json: async () => ({ type: 'not-found', found: false }),
        }))
        const res404 = await notFoundClient.fetchSinglePostPayload(false, {
            id: 'missing',
        })
        assert.equal(res404.found, false)
        assert.equal(res404.status, 404)
    })
})
