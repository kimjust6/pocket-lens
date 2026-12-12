;(function () {
    'use strict'

    if (typeof Vue === 'undefined' || typeof VueRouter === 'undefined') return

    const {
        ref,
        reactive,
        computed,
        watch,
        nextTick,
        onMounted,
        onBeforeUnmount,
        inject,
        h,
        render,
    } = Vue
    const { useRoute, useRouter } = VueRouter
    const DEFAULT_SITE_NAME =
        globalThis.__SITE_NAME__ || "frame | frank's portfolio"
    const IMAGE_SIZES =
        globalThis.__IMAGE_SIZES__ ||
        (typeof window !== 'undefined' &&
            window.AlbumApi &&
            window.AlbumApi.IMAGE_SIZES) ||
        {}

    const ICON_DEFS =
        globalThis.__ICON_DEFS__ ||
        (typeof window !== 'undefined' &&
            window.AlbumApi &&
            window.AlbumApi.readJsonScript('app-config-data', {}).icons) ||
        {}

    const AppIcon = {
        name: 'AppIcon',
        props: {
            name: { type: String, required: true },
            iconClass: { type: String, default: '' },
            svgId: { type: String, default: null },
        },
        setup(props) {
            return () => {
                const def = ICON_DEFS[String(props.name || '').toLowerCase()]
                if (!def) return null
                return h(
                    'svg',
                    {
                        id: props.svgId || undefined,
                        xmlns: 'http://www.w3.org/2000/svg',
                        width: def.width || undefined,
                        height: def.height || undefined,
                        viewBox: def.viewBox,
                        fill: def.fill || undefined,
                        stroke: def.stroke || undefined,
                        'stroke-width': def.strokeWidth || undefined,
                        'stroke-linecap': def.strokeLinecap || undefined,
                        'stroke-linejoin': def.strokeLinejoin || undefined,
                        class: props.iconClass || def.defaultClass || undefined,
                        'aria-hidden': 'true',
                    },
                    def.nodes.map(([tag, attrs]) => h(tag, attrs))
                )
            }
        },
    }

    const PostBadgeList = {
        name: 'PostBadgeList',
        components: { AppIcon },
        props: {
            badges: { type: Array, default: () => [] },
            sizeClass: { type: String, default: '' },
            wrapClass: {
                type: String,
                default: 'flex flex-wrap justify-center gap-2',
            },
            stopPropagation: { type: Boolean, default: false },
        },
        setup(props) {
            const router = useRouter()

            function badgeLocation(badge) {
                return {
                    path: '/',
                    query: { query: badge.query || badge.text || badge },
                }
            }

            function onBadgeClick(badge) {
                router.push(badgeLocation(badge))
            }

            return { badgeLocation, onBadgeClick }
        },
        template: `
            <div :class="wrapClass">
                <template v-for="(badge, idx) in badges" :key="idx + '-' + (badge.text || badge)">
                    <span v-if="stopPropagation"
                        role="button"
                        tabindex="0"
                        @click.prevent.stop="onBadgeClick(badge)"
                        @keydown.enter.prevent.stop="onBadgeClick(badge)"
                        @keydown.space.prevent.stop="onBadgeClick(badge)"
                        class="badge tag-pill"
                        :class="sizeClass">
                        <app-icon v-if="badge.isLocation" name="location"
                            icon-class="h-3.5 w-3.5 mr-1 inline-block transition-transform duration-200" />
                        {{ badge.text || badge }}
                    </span>
                    <router-link v-else :to="badgeLocation(badge)" rel="tag" class="no-underline">
                        <span class="badge tag-pill group" :class="sizeClass">
                            <app-icon v-if="badge.isLocation" name="location"
                                icon-class="h-3.5 w-3.5 mr-1 inline-block transition-transform duration-200" />
                            {{ badge.text || badge }}
                        </span>
                    </router-link>
                </template>
            </div>
        `,
    }

    function isSocialBlankTarget(social) {
        if (
            social &&
            (social.target === '_blank' || social.target === '_self')
        ) {
            return social.target === '_blank'
        }
        return !(social && social.url && social.url.startsWith('/'))
    }

    function getHomeLocation(route) {
        if (
            (route?.name === 'album-detail' ||
                route?.name === 'album-legacy') &&
            route?.params?.id
        ) {
            const nextQuery = Object.assign({}, route.query || {})
            nextQuery.album = String(route.params.id)
            return { path: '/', query: nextQuery }
        }
        return { path: '/' }
    }

    const SiteNavbar = {
        name: 'SiteNavbar',
        components: { AppIcon },
        props: {
            navigation: { type: Array, default: () => [] },
            socials: { type: Array, default: () => [] },
            navbarTitle: { type: String, default: "Through Frank's Frame" },
            navbarSubtitle: { type: String, default: 'Visual Stories' },
            currentTheme: { type: String, default: 'dark' },
            drawerOpen: { type: Boolean, default: false },
        },
        emits: ['toggle-theme'],
        computed: {
            homeLocation() {
                return getHomeLocation(this.$route)
            },
        },
        methods: { isSocialBlankTarget },
        template: `
            <nav class="navbar glass-surface w-full fixed bottom-0 lg:bottom-auto lg:top-0 left-0 right-0 z-40 border-t border-base-content/10 lg:border-t-0 lg:border-b px-2 sm:px-6 gap-1 sm:gap-2 navbar-persistent"
                aria-label="Main Navigation">
                <div v-if="(navigation && navigation.length) || (socials && socials.length)" class="flex-none lg:hidden">
                    <label for="my-drawer-3" aria-label="Open sidebar menu" :aria-expanded="drawerOpen" class="btn btn-square btn-sm sm:btn-md btn-ghost group">
                        <span class="relative flex h-5 w-4 items-center justify-center">
                            <span
                                class="absolute left-0 h-[1.75px] w-4 rounded-full bg-current transition-all duration-200 ease-out"
                                :class="drawerOpen ? 'rotate-45' : '-translate-y-1.5'"
                            ></span>
                            <span
                                class="absolute left-0 h-[1.75px] rounded-full bg-current transition-all duration-200 ease-out"
                                :class="drawerOpen ? 'w-4 opacity-0 scale-x-0' : 'w-2.5 group-hover:w-4'"
                            ></span>
                            <span
                                class="absolute left-0 h-[1.75px] rounded-full bg-current transition-all duration-200 ease-out"
                                :class="drawerOpen ? 'w-4 -rotate-45' : 'w-1.5 translate-y-1.5 group-hover:w-3'"
                            ></span>
                        </span>
                    </label>
                </div>
                <div class="flex-1 flex items-center min-w-0">
                    <router-link :to="homeLocation"
                        class="group flex items-center gap-2.5 sm:gap-3 min-w-0 max-w-full leading-tight font-semibold tracking-tight hover:text-accent transition-colors duration-200 no-underline text-base-content"
                        :aria-current="$route.path === '/' ? 'page' : null">
                        <span
                            aria-hidden="true"
                            class="signature-mark aspect-[6/5] h-10 sm:h-11 shrink-0 opacity-90 group-hover:opacity-100 transition-all duration-200"
                        ></span>
                        <span class="flex flex-col min-w-0">
                            <span class="text-sm sm:text-lg truncate">{{ navbarTitle }}</span>
                            <span class="text-[11px] font-normal text-base-content/55 truncate">{{ navbarSubtitle }}</span>
                        </span>
                    </router-link>
                </div>
                <div class="hidden flex-none lg:flex items-center gap-1.5 px-2 text-sm">
                    <router-link v-for="item in navigation" :key="item.url" :to="item.url"
                        class="px-3 py-1.5 rounded-full font-medium transition-all duration-200 no-underline"
                        :class="$route.path.startsWith(item.url) ? 'bg-accent/15 text-accent font-semibold' : 'text-base-content/80 hover:text-base-content hover:bg-base-content/5'"
                        :aria-current="$route.path.startsWith(item.url) ? 'page' : null">
                        {{ item.title }}
                    </router-link>
                </div>
                <ul v-if="socials && socials.length" class="hidden lg:flex flex-none items-center gap-4 lg:gap-5 mr-2 sm:mr-3">
                    <li v-for="social in socials" :key="social.name + ':' + social.url">
                        <router-link v-if="social.url === '/' && !isSocialBlankTarget(social)"
                            :to="homeLocation"
                            :aria-label="social.name"
                            :title="social.name"
                            class="flex items-center text-base-content/65 hover:text-accent transition-colors duration-200 no-underline text-xs sm:text-sm font-medium">
                            <span>{{ social.name }}</span>
                        </router-link>
                        <a v-else :href="social.url"
                            :target="isSocialBlankTarget(social) ? '_blank' : '_self'"
                            :rel="isSocialBlankTarget(social) ? 'noopener noreferrer' : null"
                            :aria-label="social.name"
                            :title="social.name"
                            class="flex items-center text-base-content/65 hover:text-accent transition-colors duration-200 no-underline text-xs sm:text-sm font-medium">
                            <span>{{ social.name }}</span>
                        </a>
                    </li>
                </ul>
                <div class="flex-none">
                    <button @click="$emit('toggle-theme')" type="button"
                        class="flex items-center justify-center group cursor-pointer bg-transparent hover:bg-base-content/5 p-2 rounded-full border border-transparent hover:border-accent/40 transition-all duration-200"
                        aria-label="Toggle theme">
                        <app-icon name="sun" svg-id="theme-icon-sun" v-show="currentTheme === 'dark'" />
                        <app-icon name="moon" svg-id="theme-icon-moon" v-show="currentTheme === 'nord'" />
                    </button>
                </div>
            </nav>
        `,
    }

    const SiteSidebar = {
        name: 'SiteSidebar',
        components: { AppIcon },
        props: {
            navigation: { type: Array, default: () => [] },
            socials: { type: Array, default: () => [] },
            navbarTitle: { type: String, default: "Through Frank's Frame" },
        },
        emits: ['close'],
        computed: {
            homeLocation() {
                return getHomeLocation(this.$route)
            },
        },
        methods: { isSocialBlankTarget },
        template: `
            <div class="drawer-side z-50">
                <label for="my-drawer-3" aria-label="Close sidebar navigation" class="drawer-overlay"></label>
                <nav aria-label="Mobile Navigation" class="min-h-full w-64 max-w-[75vw] bg-base-200/95 backdrop-blur-xl border-r border-base-content/10 p-4 flex flex-col gap-3">
                    <div class="flex items-center justify-between pb-3 border-b border-base-content/10">
                        <router-link :to="homeLocation" @click="$emit('close')" class="flex items-center gap-2.5 text-sm font-semibold text-base-content no-underline">
                            <img
                                src="/images/signature.png"
                                alt=""
                                aria-hidden="true"
                                width="32"
                                height="27"
                                class="h-6 w-auto object-contain dark:invert opacity-90"
                            />
                            <span class="truncate">{{ navbarTitle }}</span>
                        </router-link>
                        <label for="my-drawer-3" aria-label="Close menu" class="btn btn-ghost btn-xs btn-circle text-base-content/60 hover:text-base-content">
                            <app-icon name="close" icon-class="h-4 w-4" />
                        </label>
                    </div>
                    <ul v-if="navigation && navigation.length" class="menu p-0 gap-1">
                        <li v-for="item in navigation" :key="item.url">
                            <router-link :to="item.url" @click="$emit('close')"
                                class="rounded-xl font-medium"
                                :class="$route.path.startsWith(item.url) ? 'bg-accent/15 text-accent font-semibold' : 'text-base-content/85 hover:bg-base-content/5'"
                                :aria-current="$route.path.startsWith(item.url) ? 'page' : null">
                                {{ item.title }}
                            </router-link>
                        </li>
                    </ul>
                    <div v-if="navigation && navigation.length && socials && socials.length" class="divider my-0.5 opacity-50"></div>
                    <div v-if="socials && socials.length" class="px-3 text-[11px] font-semibold uppercase tracking-wider text-base-content/45">
                        Connect
                    </div>
                    <ul v-if="socials && socials.length" class="menu p-0 gap-1">
                        <li v-for="social in socials" :key="social.name + ':' + social.url">
                            <router-link v-if="social.url === '/' && !isSocialBlankTarget(social)"
                                :to="homeLocation"
                                @click="$emit('close')"
                                class="rounded-xl text-base-content/80 hover:bg-base-content/5">
                                {{ social.name }}
                            </router-link>
                            <a v-else :href="social.url"
                                :target="isSocialBlankTarget(social) ? '_blank' : '_self'"
                                :rel="isSocialBlankTarget(social) ? 'noopener noreferrer' : null"
                                @click="$emit('close')"
                                class="rounded-xl text-base-content/80 hover:bg-base-content/5">
                                {{ social.name }}
                            </a>
                        </li>
                    </ul>
                </nav>
            </div>
        `,
    }

    const SiteFooter = {
        name: 'SiteFooter',
        components: { AppIcon },
        props: {
            socials: { type: Array, default: () => [] },
            footerLinks: { type: Array, default: () => [] },
            currentYear: { type: Number, required: true },
            footerText: { type: String, default: '' },
        },
        computed: {
            resolvedLinks() {
                return this.footerLinks && this.footerLinks.length
                    ? this.footerLinks
                    : this.socials
            },
        },
        methods: { isSocialBlankTarget },
        template: `
            <footer class="glass-surface border-t border-base-content/10 pb-20 lg:pb-0">
                <div class="pt-7 pb-8 lg:py-10 border-base-300 text-center text-sm text-base-content flex flex-col items-center justify-center px-6 sm:px-14 gap-3.5 lg:gap-4">
                    <nav aria-label="Social media links">
                        <ul class="text-base-content text-sm flex gap-6 flex-row flex-wrap justify-center items-center">
                            <li v-for="social in resolvedLinks" :key="social.name + ':' + social.url">
                                <a :href="social.url"
                                    :target="isSocialBlankTarget(social) ? '_blank' : '_self'"
                                    :rel="social.url === '/rss.xml' ? 'noopener alternate' : (isSocialBlankTarget(social) ? 'noopener noreferrer' : null)"
                                    :type="social.url === '/rss.xml' ? 'application/rss+xml' : null"
                                    class="font-medium text-base-content/80 hover:text-accent transition-colors duration-200 no-underline inline-flex items-center gap-1.5">
                                    <app-icon v-if="social.url === '/rss.xml'" name="rss" icon-class="w-4 h-4 inline-block text-accent" />
                                    {{ social.name }}
                                    <span v-if="isSocialBlankTarget(social)" class="sr-only">(opens in a new tab)</span>
                                </a>
                            </li>
                        </ul>
                    </nav>
                    <img
                        src="/images/signature.png"
                        alt="Frank H. signature"
                        width="58"
                        height="48"
                        loading="lazy"
                        decoding="async"
                        class="h-10 sm:h-12 w-auto object-contain dark:invert opacity-75"
                    />
                    <p class="text-xs text-base-content/55 m-0">{{ footerText || ('© ' + currentYear + ' Frank H. All rights reserved.') }}</p>
                </div>
            </footer>
        `,
    }

    const NotFoundView = {
        name: 'NotFoundView',
        props: {
            siteName: { type: String, default: DEFAULT_SITE_NAME },
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const appConfig = inject('appConfig', {})
            const resolvedSiteName =
                props.siteName || appConfig.siteName || DEFAULT_SITE_NAME
            if (typeof props.onEnter === 'function') props.onEnter()
            document.title = `404 - Page Not Found | ${resolvedSiteName}`
            return {}
        },
        template: `
            <section class="not-prose flex min-h-[calc(100vh-12rem)] flex-1 flex-col items-center justify-center bg-base-200 px-6 py-16 text-center">
                <span class="badge badge-outline border-accent/40 text-accent text-xs font-semibold uppercase tracking-widest mb-4">
                    404
                </span>
                <h1 class="mb-3 text-3xl sm:text-5xl font-bold tracking-tight text-base-content">Page Not Found</h1>
                <p class="mb-7 max-w-md text-base text-base-content/70">
                    The page you're looking for doesn't exist or may have moved.
                </p>
                <router-link to="/" class="btn btn-accent btn-sm sm:btn-md rounded-full px-6">Go Back to Home</router-link>
            </section>
        `,
    }

    const StaticPageView = {
        name: 'StaticPageView',
        props: {
            isAbout: { type: Boolean, default: false },
            heading: { type: String, default: '' },
            content: { type: String, default: '' },
            coverImageUrl: { type: String, default: '' },
            coverImageAlt: { type: String, default: '' },
            sections: { type: Array, default: () => [] },
            siteName: { type: String, default: DEFAULT_SITE_NAME },
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const appConfig = inject('appConfig', {})
            const resolvedSiteName =
                props.siteName || appConfig.siteName || DEFAULT_SITE_NAME
            if (typeof props.onEnter === 'function') props.onEnter()
            watch(
                () => props.heading,
                () => {
                    document.title = props.heading
                        ? `${props.heading} | ${resolvedSiteName}`
                        : resolvedSiteName
                },
                { immediate: true }
            )
            return {}
        },
        template: `
            <article v-if="isAbout" class="mx-auto w-full max-w-4xl 2xl:max-w-5xl px-4 sm:px-6 py-10 sm:py-14">
                <header v-if="heading" class="mb-8 border-b border-base-content/10 pb-6 text-center">
                    <h1 class="text-sm sm:text-base font-semibold uppercase tracking-[0.2em] text-accent m-0">{{ heading }}</h1>
                </header>
                <figure v-if="coverImageUrl" class="mb-8 not-prose">
                    <div class="overflow-hidden rounded-2xl shadow-lg ring-1 ring-base-content/10 bg-base-300/60 aspect-[3/2]">
                        <img
                            :src="coverImageUrl"
                            :alt="coverImageAlt || heading"
                            loading="lazy"
                            decoding="async"
                            class="h-full w-full object-cover"
                        />
                    </div>
                    <figcaption v-if="coverImageAlt" class="mt-2.5 text-center text-xs sm:text-sm italic text-base-content/60">
                        {{ coverImageAlt }}
                    </figcaption>
                </figure>
                <div v-if="content" class="glass-surface border border-base-content/10 shadow-sm rounded-2xl p-6 sm:p-10">
                    <div class="prose max-w-none text-base-content leading-relaxed prose-headings:text-primary dark:prose-headings:text-accent prose-strong:text-base-content prose-hr:my-7" v-html="content"></div>
                </div>
                <div v-else class="space-y-4 text-base-content">
                    <section v-for="sec in sections" :key="sec.title" class="glass-surface border border-base-content/10 shadow-sm rounded-2xl p-5 sm:p-6">
                        <h2 class="text-lg sm:text-xl font-semibold text-primary dark:text-accent mt-0 mb-2">{{ sec.title }}</h2>
                        <p class="leading-relaxed text-base-content/85 m-0">{{ sec.body }}</p>
                    </section>
                </div>
            </article>
            <div v-else class="mx-auto w-full max-w-4xl px-4 sm:px-6 py-10 sm:py-12">
                <header v-if="heading" class="mb-8 border-b border-base-content/10 pb-5">
                    <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-accent m-0">{{ heading }}</h1>
                </header>
                <img
                    v-if="coverImageUrl"
                    :src="coverImageUrl"
                    :alt="coverImageAlt || heading"
                    loading="lazy"
                    decoding="async"
                    class="mb-8 w-full max-h-96 rounded-2xl object-cover shadow-md ring-1 ring-base-content/10"
                />
                <div v-if="content" class="prose max-w-none text-base-content" v-html="content"></div>
                <div v-else class="space-y-4 text-base-content">
                    <section v-for="sec in sections" :key="sec.title" class="glass-card rounded-2xl p-5 sm:p-6">
                        <h2 class="text-lg sm:text-xl font-semibold text-primary dark:text-accent mt-0 mb-2">{{ sec.title }}</h2>
                        <p class="leading-relaxed text-base-content/85 m-0">{{ sec.body }}</p>
                    </section>
                </div>
            </div>
        `,
    }

    const DiariesView = {
        name: 'DiariesView',
        components: { AppIcon },
        props: {
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const appConfig = inject('appConfig', {})
            const albumClient = inject('albumClient', null)
            const route = useRoute()
            const router = useRouter()
            const items = ref([])
            const loading = ref(true)
            const hasLoadedOnce = ref(false)
            const fetchError = ref(false)
            const loadedThumbs = reactive({})
            const initialQuery =
                typeof route?.query?.query === 'string'
                    ? route.query.query.trim()
                    : ''
            const searchQuery = ref(initialQuery)
            const activeQuery = computed(() =>
                typeof route?.query?.query === 'string'
                    ? route.query.query.trim()
                    : ''
            )
            let searchTimer = null
            let expectedQueryFromRoute = null
            const siteName = computed(
                () => appConfig.siteName || DEFAULT_SITE_NAME
            )

            function cancelSearchTimer() {
                if (searchTimer) {
                    clearTimeout(searchTimer)
                    searchTimer = null
                }
            }

            function applySearchQuery(rawVal) {
                cancelSearchTimer()
                const trimmed = String(rawVal || '').trim()
                if (trimmed === activeQuery.value) return
                router.replace({
                    path: '/diary',
                    query: trimmed ? { query: trimmed } : {},
                })
            }

            function clearSearch() {
                cancelSearchTimer()
                searchQuery.value = ''
                if (activeQuery.value) {
                    router.replace({ path: '/diary', query: {} })
                }
            }

            async function loadDiaries() {
                fetchError.value = false
                const initial =
                    typeof props.onEnter === 'function' ? props.onEnter() : null
                if (initial && initial.type === 'diary-list') {
                    items.value = Array.isArray(initial.items)
                        ? initial.items
                        : []
                    if (typeof initial.query === 'string') {
                        expectedQueryFromRoute = initial.query
                        searchQuery.value = initial.query
                    }
                    loading.value = false
                    hasLoadedOnce.value = true
                    return
                }
                const prefetched = albumClient?.consumeResolvedPayload
                    ? albumClient.consumeResolvedPayload(
                          route.fullPath,
                          'diary-list'
                      )
                    : null
                if (prefetched && prefetched.entry) {
                    items.value = Array.isArray(prefetched.entry.items)
                        ? prefetched.entry.items
                        : []
                    loading.value = false
                    hasLoadedOnce.value = true
                    return
                }
                const q = activeQuery.value
                if (albumClient?.diariesCache?.has(q)) {
                    const cached = albumClient.diariesCache.get(q)
                    items.value = Array.isArray(cached.items)
                        ? cached.items
                        : []
                    loading.value = false
                    hasLoadedOnce.value = true
                    return
                }
                if (!hasLoadedOnce.value) {
                    loading.value = true
                }
                try {
                    if (albumClient?.fetchDiariesPayload) {
                        const data = await albumClient.fetchDiariesPayload(q)
                        items.value = Array.isArray(data.items)
                            ? data.items
                            : []
                    } else {
                        const url = q
                            ? `/api/diaries?query=${encodeURIComponent(q)}`
                            : '/api/diaries'
                        const res = await fetch(url, {
                            headers: { Accept: 'application/json' },
                        })
                        if (!res.ok) throw new Error(`HTTP ${res.status}`)
                        const data = await res.json()
                        items.value = Array.isArray(data.items)
                            ? data.items
                            : []
                    }
                    hasLoadedOnce.value = true
                } catch (_) {
                    fetchError.value = true
                } finally {
                    loading.value = false
                }
            }

            onMounted(() => {
                document.title = `Diary | ${siteName.value}`
                loadDiaries()
            })

            onBeforeUnmount(() => {
                cancelSearchTimer()
            })

            watch(
                () => route?.query?.query,
                (nextQuery) => {
                    const normalized =
                        typeof nextQuery === 'string' ? nextQuery.trim() : ''
                    if (normalized !== searchQuery.value.trim()) {
                        expectedQueryFromRoute = normalized
                        searchQuery.value = normalized
                    }
                    loadDiaries()
                }
            )

            watch(searchQuery, (val) => {
                cancelSearchTimer()
                if (
                    expectedQueryFromRoute !== null &&
                    val === expectedQueryFromRoute
                ) {
                    expectedQueryFromRoute = null
                    return
                }
                expectedQueryFromRoute = null
                const trimmed = String(val || '').trim()
                if (trimmed === activeQuery.value) return
                if (!trimmed) {
                    applySearchQuery('')
                    return
                }
                searchTimer = setTimeout(() => {
                    applySearchQuery(val)
                }, 250)
            })

            return {
                items,
                loading,
                fetchError,
                loadedThumbs,
                searchQuery,
                activeQuery,
                loadDiaries,
                applySearchQuery,
                clearSearch,
            }
        },
        template: `
            <section class="mx-auto w-full max-w-4xl 2xl:max-w-5xl px-4 sm:px-6 py-10 sm:py-14">
                <header class="mb-8 border-b border-base-content/10 pb-6 text-center">
                    <h1 class="text-sm sm:text-base font-semibold uppercase tracking-[0.2em] text-accent m-0">Diary</h1>
                    <p class="mt-2.5 text-sm sm:text-base text-base-content/75 mb-0">
                        Field notes, reflections, and visual stories.
                    </p>
                    <p v-if="!loading && !fetchError" class="mt-1 text-xs font-medium text-base-content/50 tabular-nums mb-0">
                        {{ items.length }} {{ items.length === 1 ? 'entry' : 'entries' }}
                    </p>
                    <div class="mt-5 max-w-md mx-auto">
                        <form @submit.prevent="applySearchQuery(searchQuery)" class="relative" role="search">
                            <label for="diary-search-input" class="sr-only">Search diary entries</label>
                            <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base-content/50">
                                <app-icon name="search" />
                            </span>
                            <input
                                id="diary-search-input"
                                v-model="searchQuery"
                                type="search"
                                inputmode="search"
                                autocomplete="off"
                                placeholder="Search diary entries..."
                                aria-label="Search diary entries"
                                @keydown.escape.stop="searchQuery ? clearSearch() : $event.target.blur()"
                                class="input input-sm input-bordered w-full rounded-full bg-base-100 pl-9 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-accent [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                            />
                            <button
                                v-show="searchQuery"
                                type="button"
                                @click="clearSearch"
                                aria-label="Clear diary search"
                                class="group absolute right-1.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-base-content/60 hover:bg-base-content/10 hover:text-base-content transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                                <app-icon name="close" icon-class="h-3.5 w-3.5 pointer-events-none transition-transform duration-200 group-hover:rotate-90" />
                            </button>
                        </form>
                    </div>
                </header>

                <div v-if="loading" class="space-y-6">
                    <div v-for="n in 3" :key="n" class="flex flex-col sm:flex-row rounded-2xl border border-base-content/10 bg-base-200/60 overflow-hidden animate-pulse">
                        <div class="sm:w-56 shrink-0 h-36 sm:h-40 bg-base-300/70"></div>
                        <div class="flex-1 p-5 sm:p-6 space-y-3">
                            <div class="h-3 w-28 rounded bg-base-300/80"></div>
                            <div class="h-5 w-2/3 rounded bg-base-300/80"></div>
                            <div class="h-3.5 w-full rounded bg-base-300/60"></div>
                        </div>
                    </div>
                </div>
                <div v-else-if="fetchError" class="rounded-2xl border border-base-content/10 bg-base-200/50 p-10 text-center">
                    <p class="text-base font-medium text-base-content/80 mb-4">Unable to load diary entries.</p>
                    <button type="button" @click="loadDiaries" class="btn btn-primary btn-sm rounded-full">Retry</button>
                </div>
                <transition-group v-else-if="items.length" name="diary-fade" tag="div" class="space-y-5 relative">
                    <article
                        v-for="item in items"
                        :key="item.id"
                        class="glass-card rounded-2xl overflow-hidden transition-all duration-200 hover:border-accent/35"
                    >
                        <router-link
                            :to="item.postUrl"
                            class="group flex flex-col sm:flex-row no-underline text-base-content"
                        >
                            <div
                                v-if="item.thumbUrl"
                                class="sm:w-64 shrink-0 aspect-[16/10] sm:aspect-auto relative overflow-hidden bg-base-300/70"
                            >
                                <div
                                    v-if="!loadedThumbs[item.id]"
                                    class="skeleton pointer-events-none absolute inset-0"
                                ></div>
                                <img
                                    :src="item.thumbUrl"
                                    :alt="item.coverImageAlt || item.title"
                                    loading="lazy"
                                    decoding="async"
                                    @load="loadedThumbs[item.id] = true"
                                    @error="loadedThumbs[item.id] = true"
                                    class="relative h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                            </div>
                            <div class="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-4">
                                <div>
                                    <div class="flex flex-wrap items-center gap-2 text-xs text-base-content/60 mb-2 tabular-nums">
                                        <span v-if="item.formattedDate">{{ item.formattedDate }}</span>
                                        <span v-if="item.formattedDate && item.readingTime" class="opacity-50">·</span>
                                        <span v-if="item.readingTime" class="inline-flex items-center gap-1">
                                            <app-icon name="clock" icon-class="h-3.5 w-3.5 opacity-70" />
                                            <span>{{ item.readingTime }}</span>
                                        </span>
                                    </div>
                                    <h2 class="text-xl font-bold text-primary dark:text-accent group-hover:text-accent transition-colors duration-200 mt-0 mb-2">
                                        {{ item.title }}
                                    </h2>
                                    <p v-if="item.description" class="text-sm text-base-content/80 line-clamp-2 m-0 leading-relaxed">
                                        {{ item.description }}
                                    </p>
                                </div>
                                <div class="flex items-center justify-between gap-3 flex-wrap">
                                    <div v-if="item.tags && item.tags.length" class="flex flex-wrap gap-1.5">
                                        <span
                                            v-for="tag in item.tags"
                                            :key="tag"
                                            role="button"
                                            tabindex="0"
                                            @click.prevent.stop="applySearchQuery(tag)"
                                            @keydown.enter.prevent.stop="applySearchQuery(tag)"
                                            class="badge badge-sm tag-pill"
                                        >{{ tag }}</span>
                                    </div>
                                    <span class="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-accent opacity-0 group-hover:opacity-100 transition-opacity duration-200 ml-auto">
                                        <span>Read</span>
                                        <app-icon name="next" icon-class="h-3.5 w-3.5" />
                                    </span>
                                </div>
                            </div>
                        </router-link>
                    </article>
                </transition-group>
                <div v-else class="rounded-2xl border border-base-content/10 bg-base-200/50 p-10 text-center text-base-content/70">
                    <template v-if="activeQuery">
                        <p class="text-base font-medium m-0">No diary entries matching "{{ activeQuery }}".</p>
                        <button type="button" @click="clearSearch" class="btn btn-accent btn-sm rounded-full mt-4">
                            Clear search
                        </button>
                    </template>
                    <p v-else class="text-base font-medium m-0">No diary entries yet.</p>
                </div>
            </section>
        `,
    }

    const DiaryDetailView = {
        name: 'DiaryDetailView',
        components: { AppIcon },
        props: {
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const appConfig = inject('appConfig', {})
            const albumClient = inject('albumClient', null)
            const route = useRoute()
            const entry = ref(null)
            const loading = ref(true)
            const notFound = ref(false)
            const fetchError = ref(false)
            const siteName = computed(
                () => appConfig.siteName || DEFAULT_SITE_NAME
            )

            async function loadEntry() {
                notFound.value = false
                fetchError.value = false
                const initial =
                    typeof props.onEnter === 'function' ? props.onEnter() : null
                if (
                    initial &&
                    initial.type === 'diary-detail' &&
                    initial.found &&
                    initial.entry &&
                    initial.entry.id === route.params.id
                ) {
                    entry.value = initial.entry
                    document.title = `${initial.entry.title} | ${siteName.value}`
                    loading.value = false
                    return
                }
                const prefetched = albumClient?.consumeResolvedPayload
                    ? albumClient.consumeResolvedPayload(
                          route.fullPath,
                          'diary-detail'
                      )
                    : null
                if (prefetched && prefetched.entry) {
                    if (
                        !prefetched.entry.found ||
                        !prefetched.entry.data?.entry
                    ) {
                        notFound.value = true
                        entry.value = null
                    } else {
                        entry.value = prefetched.entry.data.entry
                        document.title = `${entry.value.title} | ${siteName.value}`
                    }
                    loading.value = false
                    return
                }
                loading.value = true
                try {
                    const id = String(route.params.id || '').trim()
                    if (albumClient?.fetchDiaryEntryPayload) {
                        const result =
                            await albumClient.fetchDiaryEntryPayload(id)
                        if (!result.found || !result.data?.entry) {
                            notFound.value = true
                            entry.value = null
                            return
                        }
                        entry.value = result.data.entry
                        document.title = `${entry.value.title} | ${siteName.value}`
                    } else {
                        const res = await fetch(
                            `/api/diaries?id=${encodeURIComponent(id)}`,
                            { headers: { Accept: 'application/json' } }
                        )
                        if (res.status === 404) {
                            notFound.value = true
                            entry.value = null
                            return
                        }
                        if (!res.ok) throw new Error(`HTTP ${res.status}`)
                        const data = await res.json()
                        if (!data.found || !data.entry) {
                            notFound.value = true
                            entry.value = null
                            return
                        }
                        entry.value = data.entry
                        document.title = `${data.entry.title} | ${siteName.value}`
                    }
                } catch (_) {
                    fetchError.value = true
                } finally {
                    loading.value = false
                }
            }

            onMounted(loadEntry)
            watch(() => route.params.id, loadEntry)

            return { entry, loading, notFound, fetchError, loadEntry }
        },
        template: `
            <div v-if="loading" class="mx-auto w-full max-w-4xl px-4 py-12">
                <div class="h-64 rounded-2xl bg-base-200 animate-pulse"></div>
            </div>
            <div v-else-if="notFound" class="mx-auto w-full max-w-4xl px-4 py-12 text-center">
                <h1 class="text-3xl font-bold text-accent mb-3">Entry Not Found</h1>
                <router-link to="/diary" class="btn btn-primary btn-sm">Back to Diary</router-link>
            </div>
            <div v-else-if="fetchError" class="mx-auto w-full max-w-4xl px-4 py-12 text-center">
                <p class="text-base mb-4">Unable to load diary entry.</p>
                <button type="button" @click="loadEntry" class="btn btn-primary btn-sm">Retry</button>
            </div>
            <article v-else-if="entry" class="mx-auto w-full max-w-4xl 2xl:max-w-5xl px-4 sm:px-6 py-8 sm:py-12 flex-1 flex flex-col">
                <nav aria-label="Diary Entry Navigation" class="not-prose w-full mb-5 flex items-center justify-between gap-2.5 flex-wrap">
                    <router-link to="/diary" class="btn btn-ghost bg-transparent hover:bg-base-content/10 border border-base-content/15 text-base-content hover:text-primary btn-sm gap-2 rounded-full transition-all duration-200 active:scale-[0.98]">
                        <app-icon name="back" />
                        <span>All diary entries</span>
                    </router-link>
                    <div v-if="entry.prevPost || entry.nextPost" class="flex items-center gap-2 flex-wrap ml-auto">
                        <router-link v-if="entry.nextPost" :to="entry.nextPost.link"
                            class="inline-flex items-center gap-2 rounded-full bg-transparent hover:bg-base-content/10 border border-base-content/15 px-3.5 py-1.5 text-xs sm:text-sm no-underline transition-all duration-200 active:scale-[0.98] group max-w-[14rem] sm:max-w-[18rem]">
                            <app-icon name="back" icon-class="shrink-0 text-accent" />
                            <span class="text-[11px] font-semibold uppercase tracking-wider text-accent shrink-0">Newer</span>
                            <span class="font-medium text-base-content group-hover:text-primary transition-colors duration-200 truncate">{{ entry.nextPost.title }}</span>
                        </router-link>
                        <router-link v-if="entry.prevPost" :to="entry.prevPost.link"
                            class="inline-flex items-center gap-2 rounded-full bg-transparent hover:bg-base-content/10 border border-base-content/15 px-3.5 py-1.5 text-xs sm:text-sm no-underline transition-all duration-200 active:scale-[0.98] group max-w-[14rem] sm:max-w-[18rem]">
                            <span class="font-medium text-base-content group-hover:text-primary transition-colors duration-200 truncate">{{ entry.prevPost.title }}</span>
                            <span class="text-[11px] font-semibold uppercase tracking-wider text-accent shrink-0">Older</span>
                            <app-icon name="next" icon-class="shrink-0 text-accent" />
                        </router-link>
                    </div>
                </nav>

                <div class="w-full glass-surface border border-base-content/10 shadow-sm rounded-2xl p-6 sm:p-10">
                    <header class="border-b border-base-content/10 pb-6 mb-8">
                        <div class="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wider text-base-content/55 tabular-nums mb-3">
                            <span v-if="entry.formattedDate">{{ entry.formattedDate }}</span>
                            <span v-if="entry.formattedDate && entry.readingTime" aria-hidden="true">·</span>
                            <span v-if="entry.readingTime">{{ entry.readingTime }}</span>
                        </div>
                        <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-primary dark:text-accent leading-tight m-0">{{ entry.title }}</h1>
                        <div v-if="entry.tags && entry.tags.length" class="mt-4 flex flex-wrap gap-2">
                            <router-link
                                v-for="tag in entry.tags"
                                :key="tag"
                                :to="{ path: '/diary', query: { query: tag } }"
                                class="badge tag-pill no-underline"
                            >{{ tag }}</router-link>
                        </div>
                    </header>

                    <figure v-if="entry.coverImageUrl" class="mb-8 not-prose">
                        <div class="overflow-hidden rounded-2xl shadow-md ring-1 ring-base-content/10 bg-base-300/60">
                            <img
                                :src="entry.coverImageUrl"
                                :alt="entry.coverImageAlt || entry.title"
                                loading="lazy"
                                decoding="async"
                                class="w-full max-h-[30rem] object-cover"
                            />
                        </div>
                        <figcaption
                            v-if="entry.coverImageAlt && entry.coverImageAlt !== entry.title"
                            class="mt-2.5 text-center text-xs sm:text-sm italic text-base-content/60"
                        >
                            {{ entry.coverImageAlt }}
                        </figcaption>
                    </figure>

                    <div v-if="entry.content" class="prose max-w-none text-base-content leading-relaxed prose-headings:text-primary dark:prose-headings:text-accent prose-headings:tracking-tight prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-strong:text-base-content prose-blockquote:border-accent/50 prose-blockquote:text-base-content/80 prose-img:rounded-xl prose-hr:my-7" v-html="entry.content"></div>
                    <p v-else-if="entry.description" class="text-base leading-relaxed text-base-content/85 m-0">{{ entry.description }}</p>
                </div>
            </article>
        `,
    }

    const RouteErrorView = {
        name: 'RouteErrorView',
        emits: ['retry'],
        template: `
            <section class="not-prose flex min-h-[calc(100vh-12rem)] flex-1 flex-col items-center justify-center bg-base-200 px-6 py-16 text-center">
                <h1 class="mb-3 text-3xl sm:text-4xl font-bold tracking-tight text-accent">Unable to load content</h1>
                <p class="mb-7 max-w-md text-base text-base-content/75">
                    Something went wrong while fetching this page. Please check your connection and try again.
                </p>
                <button type="button" @click="$emit('retry')" class="btn btn-primary rounded-full px-6">Retry</button>
            </section>
        `,
    }

    let prismLoadPromise = null

    function loadScript(src, integrity) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script')
            s.src = src
            s.integrity = integrity
            s.crossOrigin = 'anonymous'
            s.referrerPolicy = 'no-referrer'
            s.onload = resolve
            s.onerror = reject
            document.head.appendChild(s)
        })
    }

    function ensurePrismLoaded() {
        if (typeof window === 'undefined' || typeof document === 'undefined')
            return Promise.resolve()
        if (
            window.Prism &&
            typeof window.Prism.highlightAllUnder === 'function'
        )
            return Promise.resolve()
        if (prismLoadPromise) return prismLoadPromise

        if (!document.querySelector('link[data-prism-theme]')) {
            const link = document.createElement('link')
            link.rel = 'stylesheet'
            link.href =
                'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/themes/prism-tomorrow.min.css'
            link.integrity =
                'sha512-vswe+cgvic/XBoF1OcM/TeJ2FW0OofqAVdCZiEYkd6dwGXthvkSFWOoGGJgS2CW70VK5dQM5Oh+7ne47s74VTg=='
            link.crossOrigin = 'anonymous'
            link.referrerPolicy = 'no-referrer'
            link.setAttribute('data-prism-theme', 'true')
            document.head.appendChild(link)
        }

        prismLoadPromise = loadScript(
            'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js',
            'sha512-7Z9J3l1+EYfeaPKcGXu3MS/7T+w19WtKQY/n+xzmw4hZhJ9tyYmcUS+4QqAlzhicE5LAfMQSF3iFTK9bQdTxXg=='
        )
            .then(() =>
                loadScript(
                    'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/plugins/autoloader/prism-autoloader.min.js',
                    'sha512-SkmBfuA2hqjzEVpmnMt/LINrjop3GKWqsuLSSB3e7iBmYK7JuWw4ldmmxwD9mdm2IRTTi0OxSAfEGvgEi0i2Kw=='
                )
            )
            .catch((err) => {
                prismLoadPromise = null
                console.debug('PrismJS lazy load skipped:', err)
            })

        return prismLoadPromise
    }

    function enhanceCodeBlocks(container) {
        const root =
            container ||
            (typeof document !== 'undefined'
                ? document.querySelector('main.prose')
                : null)
        if (!root) return
        const pres = root.querySelectorAll('pre')
        if (pres.length === 0) return

        const setCopyIcon = (btn, iconName, extraClass) => {
            render(
                h(AppIcon, {
                    name: iconName,
                    iconClass: extraClass || 'h-3.5 w-3.5',
                }),
                btn
            )
        }

        pres.forEach((pre) => {
            if (pre.dataset.copyEnhanced) return
            pre.dataset.copyEnhanced = 'true'
            pre.style.position = 'relative'

            const copyBtn = document.createElement('button')
            copyBtn.type = 'button'
            copyBtn.className =
                'btn btn-ghost btn-xs btn-circle absolute top-2 right-2 text-base-content/70 hover:text-base-content bg-base-200/80 hover:bg-base-200 transition-all'
            copyBtn.setAttribute('aria-label', 'Copy code to clipboard')
            setCopyIcon(copyBtn, 'copy')

            copyBtn.addEventListener('click', (e) => {
                e.preventDefault()
                e.stopPropagation()
                const codeEl = pre.querySelector('code')
                const text = codeEl ? codeEl.innerText : pre.innerText
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(text).then(() => {
                        setCopyIcon(
                            copyBtn,
                            'check',
                            'h-3.5 w-3.5 text-success'
                        )
                        setTimeout(() => {
                            setCopyIcon(copyBtn, 'copy')
                        }, 2000)
                    })
                }
            })

            pre.appendChild(copyBtn)
        })

        if (root.querySelector('pre code')) {
            ensurePrismLoaded().then(() => {
                if (
                    window.Prism &&
                    typeof window.Prism.highlightAllUnder === 'function'
                ) {
                    window.Prism.highlightAllUnder(root)
                }
            })
        }
    }

    const AdjacentPostsNav = {
        name: 'AdjacentPostsNav',
        components: { AppIcon },
        props: {
            prevPost: { type: Object, default: null },
            nextPost: { type: Object, default: null },
            prevLabel: { type: String, default: '' },
            nextLabel: { type: String, default: '' },
        },
        setup(props) {
            const cards = computed(() => [
                {
                    key: 'next',
                    item: props.nextPost,
                    label: props.nextLabel || 'Newer Album',
                    isRight: false,
                },
                {
                    key: 'prev',
                    item: props.prevPost,
                    label: props.prevLabel || 'Older Album',
                    isRight: true,
                },
            ])
            return { cards }
        },
        template: `
            <nav v-if="prevPost || nextPost" aria-label="Adjacent Posts" class="w-full mb-4 flex items-center justify-between gap-2 flex-wrap">
                <template v-for="nav in cards" :key="nav.key">
                    <router-link v-if="nav.item" :to="nav.item.link"
                        class="inline-flex items-center gap-2 rounded-full bg-transparent hover:bg-base-content/10 border border-base-content/15 px-3.5 py-1.5 text-xs sm:text-sm no-underline transition-all duration-200 active:scale-[0.98] group max-w-full sm:max-w-[48%]"
                        :class="nav.isRight ? 'ml-auto' : ''"
                        :title="nav.label + ': ' + nav.item.title">
                        <template v-if="!nav.isRight">
                            <app-icon name="back" class="shrink-0 text-accent" />
                            <span class="text-[11px] font-semibold uppercase tracking-wider text-accent shrink-0">{{ nav.label }}</span>
                            <span class="font-medium text-base-content group-hover:text-primary transition-colors duration-200 truncate">{{ nav.item.title }}</span>
                        </template>
                        <template v-else>
                            <span class="font-medium text-base-content group-hover:text-primary transition-colors duration-200 truncate">{{ nav.item.title }}</span>
                            <span class="text-[11px] font-semibold uppercase tracking-wider text-accent shrink-0">{{ nav.label }}</span>
                            <app-icon name="next" class="shrink-0 text-accent" />
                        </template>
                    </router-link>
                </template>
            </nav>
        `,
    }

    const ProseContent = {
        name: 'ProseContent',
        props: {
            content: { type: String, default: '' },
            secondaryContent: { type: String, default: '' },
        },
        setup(props) {
            const router = useRouter()
            const proseRef = ref(null)

            function runEnhancements() {
                nextTick(() => {
                    if (proseRef.value) {
                        enhanceCodeBlocks(proseRef.value)
                    }
                })
            }

            onMounted(runEnhancements)
            watch(
                () => [props.content, props.secondaryContent],
                runEnhancements
            )

            function handleProseClick(event) {
                const anchor =
                    event.target && event.target.closest
                        ? event.target.closest('a')
                        : null
                if (!anchor || !anchor.href) return
                if (
                    anchor.target === '_blank' ||
                    anchor.hasAttribute('download')
                )
                    return

                try {
                    const url = new URL(anchor.href, window.location.origin)
                    if (url.origin !== window.location.origin) return
                    if (
                        url.pathname.startsWith('/api/') ||
                        url.pathname.startsWith('/_/') ||
                        url.pathname.endsWith('.xml') ||
                        url.pathname.endsWith('.txt')
                    ) {
                        return
                    }
                    event.preventDefault()
                    router.push(url.pathname + url.search + url.hash)
                } catch (_) {}
            }

            return { proseRef, handleProseClick }
        },
        template: `
            <div ref="proseRef" class="w-full self-start backdrop-blur-md px-4 sm:px-8 pt-6 pb-8 rounded-xl" @click="handleProseClick">
                <div class="prose max-w-none text-base-content min-w-0 w-full font-normal leading-relaxed" v-html="content"></div>
                <div v-if="secondaryContent" class="prose max-w-none text-base-content mt-6 min-w-0 w-full font-normal leading-relaxed" v-html="secondaryContent"></div>
            </div>
        `,
    }

    const LensGalleryView = {
        name: 'LensGalleryView',
        components: { AppIcon },
        props: {
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const route = useRoute()
            const router = useRouter()
            const appConfig = inject('appConfig', {})
            const initialPayload =
                typeof props.onEnter === 'function' ? props.onEnter() : null
            if (
                initialPayload &&
                Array.isArray(initialPayload.items) &&
                initialPayload.items.length > 0 &&
                (!Array.isArray(appConfig.lensItems) ||
                    appConfig.lensItems.length === 0)
            ) {
                appConfig.lensItems = initialPayload.items
            }
            const allItems = computed(() => {
                if (
                    Array.isArray(appConfig.lensItems) &&
                    appConfig.lensItems.length > 0
                ) {
                    return appConfig.lensItems
                }
                if (initialPayload && Array.isArray(initialPayload.items)) {
                    return initialPayload.items
                }
                return []
            })

            const initialQuery =
                typeof route?.query?.query === 'string' ? route.query.query : ''
            const searchQuery = ref(initialQuery)
            const debouncedQuery = ref(initialQuery)
            const activeSearchQuery = computed(() =>
                debouncedQuery.value.trim()
            )
            const { schedule: scheduleSearch, cancel: cancelSearch } =
                window.AlbumComposables.useDebouncedSearch(
                    (val) => applyDebouncedQuery(val),
                    600
                )

            const items = computed(() => {
                const q = debouncedQuery.value.trim().toLowerCase()
                if (!q) return allItems.value
                return allItems.value.filter((item) => {
                    const title = (item.title || '').toLowerCase()
                    const desc = (item.description || '').toLowerCase()
                    const date = (item.formattedDate || '').toLowerCase()
                    const hasTag =
                        Array.isArray(item.tags) &&
                        item.tags.some((t) => {
                            const label =
                                typeof t === 'string'
                                    ? t
                                    : (t && (t.text || t.query)) || ''
                            return String(label).toLowerCase().includes(q)
                        })
                    return (
                        title.includes(q) ||
                        desc.includes(q) ||
                        date.includes(q) ||
                        hasTag
                    )
                })
            })

            const initialAlbumId =
                typeof route?.query?.album === 'string' ? route.query.album : ''
            const initialMatchIdx = initialAlbumId
                ? items.value.findIndex((item) => item.id === initialAlbumId)
                : -1
            const currentIndex = ref(initialMatchIdx >= 0 ? initialMatchIdx : 0)
            const initialPhotoParam = parseInt(
                String(route?.query?.photo || ''),
                10
            )
            const photoIndex = ref(
                Number.isFinite(initialPhotoParam) && initialPhotoParam >= 1
                    ? initialPhotoParam - 1
                    : 0
            )
            const albumPhotosMap = reactive({})
            let activeAlbumAbortController = null
            const sidebarOpen = ref(true)
            const searchInputRef = ref(null)
            const heroImgLoading = ref(false)
            const heroImgRef = ref(null)
            const loadedThumbs = reactive({})
            let touchStartX = null
            let touchStartY = null

            function onHeroTouchStart(e) {
                if (!e.touches || e.touches.length !== 1) return
                touchStartX = e.touches[0].clientX
                touchStartY = e.touches[0].clientY
            }

            function onHeroTouchEnd(e) {
                if (
                    touchStartX === null ||
                    !e.changedTouches ||
                    !e.changedTouches.length
                )
                    return
                const dx = e.changedTouches[0].clientX - touchStartX
                const dy = e.changedTouches[0].clientY - touchStartY
                touchStartX = null
                touchStartY = null
                if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                    if (dx < 0) nextPhoto()
                    else prevPhoto()
                }
            }

            function syncUrlQuery(queryVal, albumId, photoIdx = 0) {
                if (!route || !router) return
                const trimmedQuery = (queryVal || '').trim()
                const currentUrlQuery =
                    typeof route.query?.query === 'string'
                        ? route.query.query
                        : ''
                const currentUrlAlbum =
                    typeof route.query?.album === 'string'
                        ? route.query.album
                        : ''
                const currentUrlPhoto =
                    typeof route.query?.photo === 'string'
                        ? route.query.photo
                        : ''
                const nextAlbum = albumId || ''
                const nextPhoto = photoIdx > 0 ? String(photoIdx + 1) : ''
                if (
                    trimmedQuery === currentUrlQuery.trim() &&
                    nextAlbum === currentUrlAlbum &&
                    nextPhoto === currentUrlPhoto
                ) {
                    return
                }

                const nextQuery = Object.assign({}, route.query || {})
                if (trimmedQuery) {
                    nextQuery.query = trimmedQuery
                } else {
                    delete nextQuery.query
                }
                if (nextAlbum) {
                    nextQuery.album = nextAlbum
                } else {
                    delete nextQuery.album
                }
                if (nextPhoto) {
                    nextQuery.photo = nextPhoto
                } else {
                    delete nextQuery.photo
                }
                router.replace({ path: route.path, query: nextQuery })
            }

            function applyDebouncedQuery(val, { syncUrl = true } = {}) {
                cancelSearch()
                const prevSelectedId = syncUrl
                    ? activeItem.value?.id ||
                      (typeof route?.query?.album === 'string'
                          ? route.query.album
                          : '') ||
                      ''
                    : typeof route?.query?.album === 'string'
                      ? route.query.album
                      : ''
                const updateState = () => {
                    debouncedQuery.value = val
                    const list = items.value
                    const matchIdx = prevSelectedId
                        ? list.findIndex((item) => item.id === prevSelectedId)
                        : -1
                    const nextIdx = matchIdx >= 0 ? matchIdx : 0
                    const changedAlbum = currentIndex.value !== nextIdx
                    currentIndex.value = nextIdx
                    if (changedAlbum) {
                        photoIndex.value = 0
                    }
                    loadAlbumPhotos(list[nextIdx])
                    preloadAdjacentAlbums(nextIdx)
                    if (syncUrl) {
                        syncUrlQuery(
                            val,
                            list[nextIdx]?.id || '',
                            photoIndex.value
                        )
                    }
                }

                if (
                    debouncedQuery.value !== val &&
                    typeof window !== 'undefined' &&
                    window.AlbumApi?.runLocalViewTransition
                ) {
                    window.AlbumApi.runLocalViewTransition(async () => {
                        updateState()
                        await nextTick()
                    })
                } else {
                    updateState()
                }
            }

            let expectedQueryFromRoute = null

            watch(
                () => route?.query?.query,
                (nextQuery) => {
                    const normalized =
                        typeof nextQuery === 'string' ? nextQuery : ''
                    if (normalized !== debouncedQuery.value) {
                        applyDebouncedQuery(normalized, { syncUrl: false })
                    }
                    if (normalized !== searchQuery.value) {
                        expectedQueryFromRoute = normalized
                        searchQuery.value = normalized
                    }
                }
            )

            function resolvePhotoIndexFromRoute(maxLen) {
                const parsed = parseInt(String(route?.query?.photo || ''), 10)
                if (!Number.isFinite(parsed) || parsed < 1) return 0
                if (typeof maxLen === 'number' && maxLen > 0) {
                    return Math.min(parsed - 1, maxLen - 1)
                }
                return parsed - 1
            }

            watch(
                () => route?.query?.album,
                (nextAlbum) => {
                    if (typeof nextAlbum !== 'string' || !nextAlbum) {
                        if (currentIndex.value !== 0) {
                            currentIndex.value = 0
                            photoIndex.value = resolvePhotoIndexFromRoute(
                                activePhotos.value.length
                            )
                            loadAlbumPhotos(items.value[0])
                            preloadAdjacentAlbums(0)
                        }
                        return
                    }
                    const idx = items.value.findIndex(
                        (item) => item.id === nextAlbum
                    )
                    if (idx >= 0 && idx !== currentIndex.value) {
                        currentIndex.value = idx
                        photoIndex.value = resolvePhotoIndexFromRoute(
                            activePhotos.value.length
                        )
                        loadAlbumPhotos(items.value[idx])
                        preloadAdjacentAlbums(idx)
                    }
                }
            )

            watch(
                () => route?.query?.photo,
                (rawPhoto) => {
                    if (rawPhoto == null || rawPhoto === '') {
                        if (photoIndex.value !== 0) {
                            photoIndex.value = 0
                        }
                        return
                    }
                    const parsed = parseInt(String(rawPhoto), 10)
                    if (Number.isFinite(parsed) && parsed >= 1) {
                        const target = Math.min(
                            parsed - 1,
                            Math.max(0, activePhotos.value.length - 1)
                        )
                        if (target !== photoIndex.value) {
                            photoIndex.value = target
                            preloadAdjacentPhotos(target)
                        }
                    }
                }
            )

            watch(searchQuery, (val) => {
                cancelSearch()
                if (
                    expectedQueryFromRoute !== null &&
                    val === expectedQueryFromRoute
                ) {
                    expectedQueryFromRoute = null
                    return
                }
                expectedQueryFromRoute = null
                if (val === debouncedQuery.value) return
                if (!(val || '').trim()) {
                    applyDebouncedQuery('')
                    return
                }
                scheduleSearch(val)
            })

            const activeItem = computed(
                () => items.value[currentIndex.value] || null
            )
            const activePhotos = computed(() => {
                const item = activeItem.value
                if (!item) return []
                const loaded = albumPhotosMap[item.id]
                if (Array.isArray(loaded) && loaded.length > 0) return loaded
                return item.fullUrl
                    ? [{ fullUrl: item.fullUrl, thumbUrl: item.thumbUrl }]
                    : []
            })
            const activePhotoUrl = computed(
                () =>
                    activePhotos.value[photoIndex.value]?.fullUrl ||
                    activeItem.value?.fullUrl ||
                    activeItem.value?.thumbUrl ||
                    ''
            )

            watch(
                activePhotoUrl,
                (url) => {
                    if (!url) {
                        heroImgLoading.value = false
                        return
                    }
                    heroImgLoading.value = true
                    nextTick(() => {
                        const el = heroImgRef.value
                        if (el && el.complete && el.naturalWidth > 0) {
                            heroImgLoading.value = false
                        }
                    })
                },
                { immediate: true }
            )
            const activeAlbumLink = computed(() => {
                const item = activeItem.value
                if (!item || !item.postUrl) return ''
                const nextQuery = {}
                const q = (debouncedQuery.value || '').trim()
                if (q) nextQuery.query = q
                return Object.keys(nextQuery).length
                    ? { path: item.postUrl, query: nextQuery }
                    : item.postUrl
            })
            const socials = computed(() => appConfig.socials || [])
            const siteName = computed(
                () => appConfig.siteName || DEFAULT_SITE_NAME
            )
            const currentYear = computed(
                () => appConfig.currentYear || new Date().getFullYear()
            )

            function preloadAdjacentAlbums(idx) {
                const list = items.value
                if (
                    !list.length ||
                    typeof window === 'undefined' ||
                    !window.AlbumApi?.preloadImage
                )
                    return
                const nextIdx = idx + 1
                const prevIdx = idx - 1
                if (nextIdx < list.length && list[nextIdx]?.fullUrl)
                    window.AlbumApi.preloadImage(list[nextIdx].fullUrl, 1000)
                if (prevIdx >= 0 && list[prevIdx]?.fullUrl)
                    window.AlbumApi.preloadImage(list[prevIdx].fullUrl, 1000)
            }

            function preloadAdjacentPhotos(idx) {
                const list = activePhotos.value
                if (
                    !list.length ||
                    typeof window === 'undefined' ||
                    !window.AlbumApi?.preloadImage
                )
                    return
                const nextIdx = idx + 1
                const prevIdx = idx - 1
                if (nextIdx < list.length && list[nextIdx]?.fullUrl)
                    window.AlbumApi.preloadImage(list[nextIdx].fullUrl, 1000)
                if (prevIdx >= 0 && list[prevIdx]?.fullUrl)
                    window.AlbumApi.preloadImage(list[prevIdx].fullUrl, 1000)
            }

            async function loadAlbumPhotos(item) {
                if (!item || !item.id || typeof fetch !== 'function') return
                if (Array.isArray(albumPhotosMap[item.id])) {
                    const maxIdx = Math.max(
                        0,
                        albumPhotosMap[item.id].length - 1
                    )
                    if (photoIndex.value > maxIdx) photoIndex.value = maxIdx
                    preloadAdjacentPhotos(photoIndex.value)
                    return
                }
                if (activeAlbumAbortController) {
                    activeAlbumAbortController.abort()
                }
                const controller =
                    typeof AbortController === 'function'
                        ? new AbortController()
                        : null
                activeAlbumAbortController = controller
                try {
                    const res = await fetch(
                        `/api/post?id=${encodeURIComponent(item.id)}`,
                        controller ? { signal: controller.signal } : undefined
                    )
                    if (!res.ok) return
                    const json = await res.json()
                    if (controller && controller.signal.aborted) return
                    const remoteImages =
                        json?.post?.albumImages ?? json?.data?.post?.albumImages
                    const resolved =
                        Array.isArray(remoteImages) && remoteImages.length > 0
                            ? remoteImages
                            : item.fullUrl
                              ? [
                                    {
                                        fullUrl: item.fullUrl,
                                        thumbUrl: item.thumbUrl,
                                    },
                                ]
                              : []
                    albumPhotosMap[item.id] = resolved
                    if (activeItem.value?.id === item.id) {
                        const targetIdx = resolvePhotoIndexFromRoute(
                            resolved.length
                        )
                        photoIndex.value = targetIdx
                        preloadAdjacentPhotos(targetIdx)
                    }
                } catch (err) {
                    if (err && err.name === 'AbortError') return
                } finally {
                    if (activeAlbumAbortController === controller) {
                        activeAlbumAbortController = null
                    }
                }
            }

            function selectSlide(idx) {
                const len = items.value.length
                if (!len) return
                const clamped = Math.max(0, Math.min(idx, len - 1))
                const apply = () => {
                    currentIndex.value = clamped
                    photoIndex.value = 0
                    loadAlbumPhotos(items.value[clamped])
                    preloadAdjacentAlbums(clamped)
                    syncUrlQuery(
                        debouncedQuery.value,
                        items.value[clamped]?.id || '',
                        0
                    )
                }
                if (
                    currentIndex.value !== clamped &&
                    typeof window !== 'undefined' &&
                    window.AlbumApi?.runLocalViewTransition
                ) {
                    window.AlbumApi.runLocalViewTransition(async () => {
                        apply()
                        await nextTick()
                    })
                } else {
                    apply()
                }
            }

            function selectPhoto(idx) {
                const len = activePhotos.value.length
                if (!len) return
                const clamped = Math.max(0, Math.min(idx, len - 1))
                const apply = () => {
                    photoIndex.value = clamped
                    preloadAdjacentPhotos(clamped)
                    syncUrlQuery(
                        debouncedQuery.value,
                        activeItem.value?.id || '',
                        clamped
                    )
                }
                if (
                    photoIndex.value !== clamped &&
                    typeof window !== 'undefined' &&
                    window.AlbumApi?.runLocalViewTransition
                ) {
                    window.AlbumApi.runLocalViewTransition(async () => {
                        apply()
                        await nextTick()
                    })
                } else {
                    apply()
                }
            }

            function nextPhoto() {
                selectPhoto(photoIndex.value + 1)
            }

            function prevPhoto() {
                selectPhoto(photoIndex.value - 1)
            }

            function moveUp() {
                if (currentIndex.value >= 2) {
                    selectSlide(currentIndex.value - 2)
                }
            }

            function moveDown() {
                if (currentIndex.value + 2 < items.value.length) {
                    selectSlide(currentIndex.value + 2)
                }
            }

            function toggleSidebar() {
                if (
                    typeof window !== 'undefined' &&
                    window.AlbumApi?.runLocalViewTransition
                ) {
                    window.AlbumApi.runLocalViewTransition(async () => {
                        sidebarOpen.value = !sidebarOpen.value
                        await nextTick()
                    })
                } else {
                    sidebarOpen.value = !sidebarOpen.value
                }
            }

            function onKeyDown(e) {
                const tag =
                    e.target && e.target.tagName
                        ? e.target.tagName.toLowerCase()
                        : ''
                if (
                    tag === 'input' ||
                    tag === 'textarea' ||
                    tag === 'select' ||
                    e.target?.isContentEditable
                )
                    return
                if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
                    if (allItems.value.length && searchInputRef.value) {
                        e.preventDefault()
                        if (!sidebarOpen.value) sidebarOpen.value = true
                        nextTick(() => searchInputRef.value?.focus())
                    }
                    return
                }
                if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    nextPhoto()
                } else if (e.key === 'ArrowLeft') {
                    e.preventDefault()
                    prevPhoto()
                } else if (e.key === ' ') {
                    if (
                        tag === 'button' ||
                        tag === 'a' ||
                        tag === 'summary' ||
                        e.target?.getAttribute?.('role') === 'button'
                    )
                        return
                    e.preventDefault()
                    nextPhoto()
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    moveUp()
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    moveDown()
                } else if (e.key === 'Escape') {
                    toggleSidebar()
                }
            }

            onMounted(() => {
                document.title = siteName.value
                loadAlbumPhotos(activeItem.value)
                preloadAdjacentAlbums(currentIndex.value)
                window.addEventListener('keydown', onKeyDown)
            })

            onBeforeUnmount(() => {
                if (activeAlbumAbortController) {
                    activeAlbumAbortController.abort()
                    activeAlbumAbortController = null
                }
                window.removeEventListener('keydown', onKeyDown)
            })

            const authorName = computed(
                () => appConfig.authorName || 'Frank Huang'
            )
            const copyrightText = computed(
                () => `© ${currentYear.value} ${authorName.value}.`
            )
            const socialLinks = computed(() =>
                Array.isArray(appConfig.socialLinks)
                    ? appConfig.socialLinks
                    : []
            )
            const homeSocialsTitle = computed(
                () => appConfig.homeSocialsTitle ?? 'Socials'
            )
            const homeSocialsName = computed(
                () => appConfig.homeSocialsName ?? 'Frank Huang'
            )
            const homeSocialsBio = computed(
                () =>
                    appConfig.homeSocialsBio ??
                    'Backcountry backpacker, cyclist-in-training, DIY punk rocker, and Cal Poly grad. I like taking pictures.'
            )

            return {
                allItems,
                items,
                searchQuery,
                activeSearchQuery,
                searchInputRef,
                currentIndex,
                photoIndex,
                activePhotos,
                activePhotoUrl,
                heroImgLoading,
                heroImgRef,
                loadedThumbs,
                activeAlbumLink,
                sidebarOpen,
                activeItem,
                socials,
                socialLinks,
                homeSocialsTitle,
                homeSocialsName,
                homeSocialsBio,
                siteName,
                currentYear,
                copyrightText,
                selectSlide,
                nextPhoto,
                prevPhoto,
                toggleSidebar,
                onHeroTouchStart,
                onHeroTouchEnd,
            }
        },
        template: `
            <section class="not-prose flex h-[calc(100dvh-4rem)] min-h-0 w-full flex-col overflow-hidden bg-base-100 md:flex-row" aria-label="Lens photo gallery">
                <div
                    class="lens-hero-container relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[45dvh] shrink-0 md:aspect-auto md:max-h-none md:shrink md:flex-1 md:h-full md:min-h-0 bg-base-200 dark:bg-neutral overflow-hidden select-none"
                    :class="{ 'flex-1 aspect-auto max-h-none h-full': !sidebarOpen }"
                    @touchstart.passive="onHeroTouchStart"
                    @touchend.passive="onHeroTouchEnd"
                >
                    <div
                        v-if="activePhotoUrl && heroImgLoading"
                        class="skeleton pointer-events-none absolute inset-0 rounded-none"
                    ></div>
                    <router-link
                        v-if="activeItem && activeAlbumLink"
                        :to="activeAlbumLink"
                        :aria-label="'View album: ' + activeItem.title"
                        :title="'View album: ' + activeItem.title"
                        class="group block absolute inset-0 cursor-pointer"
                    >
                        <img
                            v-if="activePhotoUrl"
                            ref="heroImgRef"
                            :src="activePhotoUrl"
                            :alt="activeItem.title + (activePhotos.length > 1 ? ' (' + (photoIndex + 1) + '/' + activePhotos.length + ')' : '')"
                            referrerpolicy="no-referrer"
                            decoding="async"
                            @load="heroImgLoading = false"
                            @error="heroImgLoading = false"
                            :style="{ objectPosition: activeItem.position || 'center', '--album-image-id': 'album-image-' + activeItem.id }"
                            class="album-image-transition absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                        />
                        <div class="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/20"></div>
                    </router-link>
                    <img
                        v-else-if="activeItem && activePhotoUrl"
                        ref="heroImgRef"
                        :src="activePhotoUrl"
                        :alt="activeItem.title"
                        referrerpolicy="no-referrer"
                        @load="heroImgLoading = false"
                        @error="heroImgLoading = false"
                        :style="{ objectPosition: activeItem.position || 'center' }"
                        class="absolute inset-0 h-full w-full object-cover"
                    />

                    <div v-if="!allItems.length" class="flex h-full w-full flex-col items-center justify-center p-8 text-center text-base-content dark:text-neutral-content">
                        <h1 class="text-2xl font-bold">No Photo Albums Yet</h1>
                        <p class="mt-2 max-w-md text-sm opacity-75">
                            Add an <code class="rounded bg-base-content/10 dark:bg-white/10 px-1.5 py-0.5">immichUrl</code> or <code class="rounded bg-base-content/10 dark:bg-white/10 px-1.5 py-0.5">googlePhotosUrl</code> to any photo album in PocketBase to feature it here.
                        </p>
                        <div class="mt-5 flex flex-wrap justify-center gap-3">
                            <a href="/_/" class="btn btn-accent btn-sm rounded-full">Open PocketBase Admin</a>
                        </div>
                    </div>
                    <div v-else-if="!items.length" class="flex h-full w-full flex-col items-center justify-center p-8 text-center text-base-content dark:text-neutral-content">
                        <p class="text-lg font-semibold">No matching albums</p>
                        <p class="mt-1 text-sm opacity-75">Try a different search term.</p>
                        <button type="button" @click="searchQuery = ''" class="btn btn-accent btn-sm rounded-full mt-4">
                            Clear search
                        </button>
                    </div>

                    <div v-if="activeItem" class="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-primary/80 via-primary/35 to-transparent dark:from-base-100/80 dark:via-base-100/35"></div>

                    <button
                        v-if="items.length"
                        type="button"
                        @click="toggleSidebar"
                        :aria-expanded="sidebarOpen"
                        aria-label="Toggle gallery sidebar"
                        title="Toggle sidebar (Esc)"
                        class="btn btn-circle btn-sm absolute top-4 right-4 z-10 border-white/20 bg-black/50 text-white backdrop-blur-md hover:bg-black/75"
                    >
                        <app-icon name="chevron-right" :icon-class="'h-4 w-4 transition-transform duration-200' + (!sidebarOpen ? ' rotate-180' : '')" />
                    </button>

                    <button
                        v-if="photoIndex > 0"
                        type="button"
                        @click="prevPhoto"
                        aria-label="Previous photo"
                        title="Previous photo (Left Arrow)"
                        class="btn btn-circle btn-md glass-nav-btn absolute left-3 top-1/2 z-10 -translate-y-1/2"
                    >
                        <app-icon name="chevron-left" icon-class="h-5 w-5" />
                    </button>

                    <button
                        v-if="photoIndex < activePhotos.length - 1"
                        type="button"
                        @click="nextPhoto"
                        aria-label="Next photo"
                        title="Next photo (Right Arrow / Space)"
                        class="btn btn-circle btn-md glass-nav-btn absolute right-3 top-1/2 z-10 -translate-y-1/2"
                    >
                        <app-icon name="chevron-right" icon-class="h-5 w-5" />
                    </button>

                    <div v-if="activeItem" class="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-primary/95 via-primary/65 to-transparent dark:from-base-100/95 dark:via-base-100/70 px-4 pt-12 pb-4 sm:px-8 sm:pt-20 sm:pb-8 text-white">
                        <div class="max-w-2xl select-none">
                            <p v-if="activeItem.formattedDate || activePhotos.length > 1" class="text-[11px] sm:text-xs font-medium uppercase tracking-wider text-white/80 dark:text-white/70 mb-0.5 sm:mb-1 drop-shadow-sm tabular-nums">
                                <span v-if="activeItem.formattedDate" class="album-date-transition inline-block" :style="'--album-date-id: album-date-' + activeItem.id">{{ activeItem.formattedDate }}</span>
                                <span v-if="activeItem.formattedDate && activePhotos.length > 1" class="mx-1.5 opacity-60">·</span>
                                <span v-if="activePhotos.length > 1">Photo {{ photoIndex + 1 }} / {{ activePhotos.length }}</span>
                            </p>
                            <div class="flex items-center gap-2.5 flex-wrap">
                                <h1 class="album-title-transition w-fit text-lg sm:text-2xl font-bold tracking-tight text-white dark:text-accent drop-shadow-sm"
                                    :style="'--album-title-id: album-title-' + activeItem.id">{{ activeItem.title }}</h1>
                                <span v-if="activeAlbumLink" class="hidden sm:inline-flex items-center gap-1 rounded-full bg-white/15 dark:bg-black/40 backdrop-blur-md border border-white/25 dark:border-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/90 dark:text-white/85">
                                    <span>Open</span>
                                    <app-icon name="next" icon-class="h-3 w-3" />
                                </span>
                            </div>
                            <p v-if="activeItem.description" class="mt-0.5 sm:mt-1 text-xs sm:text-base text-white/90 dark:text-white/85 drop-shadow-sm line-clamp-2">{{ activeItem.description }}</p>
                        </div>
                    </div>
                </div>

                <aside
                    v-show="sidebarOpen"
                    class="flex flex-1 min-h-0 w-full flex-col border-t border-base-content/10 bg-base-200 md:flex-none md:shrink-0 md:h-full md:w-[22rem] lg:w-[26rem] xl:w-[30rem] 2xl:w-[34rem] md:border-t-0 md:border-l overflow-y-auto overscroll-contain"
                    aria-label="Album thumbnails"
                >
                    <section
                        v-if="homeSocialsTitle || homeSocialsName || homeSocialsBio || socialLinks.length"
                        :aria-label="homeSocialsTitle || 'Socials'"
                        class="relative z-30 border-b border-base-content/10 px-4 py-3.5 text-center"
                    >
                        <h2 v-if="homeSocialsTitle" class="text-sm sm:text-base font-semibold uppercase tracking-[0.2em] text-accent m-0">{{ homeSocialsTitle }}</h2>
                        <p v-if="homeSocialsName" class="mt-2 text-sm font-semibold text-base-content m-0">{{ homeSocialsName }}</p>
                        <p v-if="homeSocialsBio" class="mt-1 text-xs sm:text-sm leading-relaxed text-base-content/75 m-0">
                            {{ homeSocialsBio }}
                        </p>
                        <nav
                            v-if="socialLinks.length"
                            aria-label="Social links"
                            class="mt-3 flex flex-wrap items-center justify-center gap-2"
                        >
                            <a
                                v-for="social in socialLinks"
                                :key="social.name + ':' + social.url"
                                :href="social.url"
                                :target="social.target || (social.url && social.url.startsWith('/') ? '_self' : '_blank')"
                                :rel="(social.target === '_blank' || !(social.url && social.url.startsWith('/'))) ? 'noopener noreferrer' : null"
                                :aria-label="social.name"
                                :data-tip="social.name"
                                class="tooltip tooltip-bottom relative hover:z-30 focus-visible:z-30 inline-flex h-8 w-8 items-center justify-center rounded-full border border-base-content/15 bg-base-100/80 text-base-content/85 transition-all duration-200 hover:border-accent hover:bg-accent hover:text-accent-content no-underline"
                            >
                                <span
                                    v-if="social.svg && social.svg.trim().startsWith('<')"
                                    class="inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:h-full [&>svg]:w-full"
                                    aria-hidden="true"
                                    v-html="social.svg"
                                ></span>
                                <img
                                    v-else-if="social.svg"
                                    :src="social.svg"
                                    alt=""
                                    aria-hidden="true"
                                    class="h-4 w-4 shrink-0 object-contain"
                                />
                                <app-icon v-else :name="(social.name || '').toLowerCase()" icon-class="h-4 w-4 shrink-0" />
                                <span class="sr-only">{{ social.name }}</span>
                            </a>
                        </nav>
                    </section>
                    <div v-if="allItems.length" class="sticky top-0 z-20 border-b border-base-content/10 bg-base-200/95 px-3 pt-3 pb-2.5 backdrop-blur-md space-y-2">
                        <h2 class="text-center text-sm sm:text-base font-semibold uppercase tracking-[0.2em] text-accent m-0">{{ activeSearchQuery ? 'Search Results' : 'Albums' }}</h2>
                        <div class="relative">
                            <label for="album-search-input" class="sr-only">Search albums</label>
                            <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base-content/50">
                                <app-icon name="search" />
                            </span>
                            <input
                                ref="searchInputRef"
                                id="album-search-input"
                                v-model="searchQuery"
                                type="search"
                                inputmode="search"
                                autocomplete="off"
                                placeholder="Search albums..."
                                aria-label="Search albums"
                                @keydown.escape.stop="searchQuery ? (searchQuery = '') : $event.target.blur()"
                                class="input input-sm input-bordered w-full rounded-full bg-base-100 pl-9 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-accent [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                            />
                            <button
                                v-show="searchQuery"
                                type="button"
                                @click="searchQuery = ''"
                                aria-label="Clear album search"
                                class="group absolute right-1.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full text-base-content/60 hover:bg-base-content/10 hover:text-base-content transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                                <app-icon name="close" icon-class="h-3.5 w-3.5 pointer-events-none transition-transform duration-200 group-hover:rotate-90" />
                            </button>
                        </div>
                        <div
                            v-if="activeSearchQuery"
                            class="flex items-center justify-between gap-2 px-0.5 text-xs text-base-content/70"
                        >
                            <span class="truncate">
                                Results for <span class="font-semibold text-accent">&ldquo;{{ activeSearchQuery }}&rdquo;</span>
                            </span>
                            <span class="shrink-0 tabular-nums font-medium text-base-content/60">
                                {{ items.length }} {{ items.length === 1 ? 'album' : 'albums' }}
                            </span>
                        </div>
                    </div>
                    <div v-if="items.length" class="grid grid-cols-2 gap-2 p-2.5 flex-1 content-start" role="list" aria-label="Album thumbnails">
                        <button
                            v-for="(item, idx) in items"
                            :key="item.id"
                            v-memo="[item.id, idx === currentIndex, !!loadedThumbs[item.id]]"
                            type="button"
                            role="listitem"
                            @click="selectSlide(idx)"
                            :aria-label="'View ' + item.title"
                            :aria-current="idx === currentIndex ? 'true' : null"
                            :style="{ viewTransitionName: 'lens-thumb-' + item.id }"
                            class="group relative aspect-[3/2] w-full overflow-hidden rounded-xl bg-base-300 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            :class="idx === currentIndex ? 'ring-2 ring-accent ring-offset-2 ring-offset-base-200 shadow-md' : 'hover:shadow-md'"
                        >
                            <div
                                v-if="item.thumbUrl && !loadedThumbs[item.id]"
                                class="skeleton pointer-events-none absolute inset-0 rounded-xl"
                            ></div>
                            <img
                                v-if="item.thumbUrl"
                                :src="item.thumbUrl"
                                :alt="item.title"
                                referrerpolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                @load="loadedThumbs[item.id] = true"
                                @error="loadedThumbs[item.id] = true"
                                class="relative h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <div v-else class="flex h-full w-full items-center justify-center p-2 text-center text-xs font-medium text-base-content/70">
                                {{ item.title }}
                            </div>
                            <span
                                class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2.5 pt-6 pb-2 text-left"
                            >
                                <span class="block text-xs font-semibold text-white leading-tight line-clamp-1 drop-shadow-sm">{{ item.title }}</span>
                                <span v-if="item.formattedDate" class="block text-[11px] text-white/75 leading-tight mt-0.5">{{ item.formattedDate }}</span>
                            </span>
                            <span
                                class="pointer-events-none absolute inset-0 rounded-xl transition-all duration-200"
                                :class="idx === currentIndex ? 'bg-accent/10' : 'bg-black/15 group-hover:bg-transparent'"
                            ></span>
                        </button>
                    </div>
                    <div v-else-if="allItems.length" class="flex-1 p-6 text-center text-sm text-base-content/60">
                        No albums matching "{{ searchQuery }}".
                    </div>
                    <div v-else class="flex-1 p-6 text-right text-sm text-base-content/60">
                        No albums configured yet.
                    </div>

                    <footer class="px-6 py-4 flex items-center justify-end gap-3 text-right text-xs text-base-content/50 border-t border-base-content/10">
                        <img
                            src="/images/signature.png"
                            alt="Frank H. signature"
                            width="34"
                            height="28"
                            loading="lazy"
                            decoding="async"
                            class="h-7 w-auto object-contain dark:invert opacity-70"
                        />
                        <span>{{ copyrightText }}</span>
                    </footer>
                </aside>
                <footer v-if="!sidebarOpen" class="md:hidden px-6 py-4 flex items-center justify-end gap-3 text-right text-xs text-base-content/50 border-t border-base-content/10 bg-base-200">
                    <img
                        src="/images/signature.png"
                        alt="Frank H. signature"
                        width="34"
                        height="28"
                        loading="lazy"
                        decoding="async"
                        class="h-7 w-auto object-contain dark:invert opacity-70"
                    />
                    <span>{{ copyrightText }}</span>
                </footer>
            </section>
        `,
    }

    window.AlbumComponents = {
        DEFAULT_SITE_NAME,
        enhanceCodeBlocks,
        AppIcon,
        PostBadgeList,
        AdjacentPostsNav,
        ProseContent,
        SiteNavbar,
        SiteSidebar,
        SiteFooter,
        NotFoundView,
        RouteErrorView,
        StaticPageView,
        DiariesView,
        DiaryDetailView,
        LensGalleryView,
    }
})()
