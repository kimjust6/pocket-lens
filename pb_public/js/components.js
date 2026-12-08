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
                    <router-link to="/"
                        class="flex flex-col min-w-0 max-w-full leading-tight font-semibold tracking-tight hover:text-accent transition-colors duration-200 no-underline text-base-content"
                        :aria-current="$route.path === '/' ? 'page' : null">
                        <span class="text-sm sm:text-lg truncate">{{ navbarTitle }}</span>
                        <span class="text-[11px] font-normal text-base-content/55 truncate">{{ navbarSubtitle }}</span>
                    </router-link>
                </div>
                <div class="hidden flex-none lg:flex items-center gap-6 px-2 text-sm">
                    <router-link v-for="item in navigation" :key="item.url" :to="item.url"
                        class="font-medium hover:text-secondary transition-colors duration-200 no-underline text-base-content"
                        active-class="text-accent"
                        :aria-current="$route.path.startsWith(item.url) ? 'page' : null">
                        {{ item.title }}
                    </router-link>
                </div>
                <ul v-if="socials && socials.length" class="hidden lg:flex flex-none items-center gap-4 lg:gap-5 mr-2 sm:mr-3">
                    <li v-for="social in socials" :key="social.name + ':' + social.url">
                        <a :href="social.url"
                            :target="social.url && social.url.startsWith('/') ? null : '_blank'"
                            :rel="social.url && social.url.startsWith('/') ? null : 'noopener noreferrer'"
                            :aria-label="social.name"
                            :title="social.name"
                            class="flex items-center text-base-content/75 hover:text-accent transition-colors duration-200 no-underline text-xs sm:text-sm font-medium">
                            <span>{{ social.name }}</span>
                        </a>
                    </li>
                </ul>
                <div class="flex-none">
                    <button @click="$emit('toggle-theme')" type="button"
                        class="flex items-center justify-center group cursor-pointer bg-transparent p-2 rounded-xl border border-transparent hover:border-accent/50 transition-all duration-200"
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
        props: {
            navigation: { type: Array, default: () => [] },
            socials: { type: Array, default: () => [] },
        },
        emits: ['close'],
        template: `
            <div class="drawer-side z-50">
                <label for="my-drawer-3" aria-label="Close sidebar navigation" class="drawer-overlay"></label>
                <nav aria-label="Mobile Navigation" class="min-h-full w-56 max-w-[70vw] bg-base-200/95 backdrop-blur-md p-3 flex flex-col gap-2">
                    <ul v-if="navigation && navigation.length" class="menu p-0">
                        <li v-for="item in navigation" :key="item.url">
                            <router-link :to="item.url" @click="$emit('close')">
                                {{ item.title }}
                            </router-link>
                        </li>
                    </ul>
                    <div v-if="navigation && navigation.length && socials && socials.length" class="divider my-1"></div>
                    <ul v-if="socials && socials.length" class="menu p-0">
                        <li v-for="social in socials" :key="social.name + ':' + social.url">
                            <a :href="social.url"
                                :target="social.url && social.url.startsWith('/') ? null : '_blank'"
                                :rel="social.url && social.url.startsWith('/') ? null : 'noopener noreferrer'"
                                @click="$emit('close')">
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
            currentYear: { type: Number, required: true },
            footerText: { type: String, default: '' },
        },
        template: `
            <footer class="glass-surface border-t border-base-content/10 pb-16 lg:pb-0">
                <div class="pt-5 pb-6 lg:py-10 border-base-300 text-center text-sm text-base-content flex flex-col items-center justify-center px-6 sm:px-14 gap-3 lg:gap-4">
                    <nav aria-label="Social media links">
                        <ul class="text-base-content text-sm flex gap-6 flex-row flex-wrap justify-center items-center">
                            <li v-for="social in socials" :key="social.name">
                                <a :href="social.url" target="_blank" rel="noopener noreferrer"
                                    class="font-medium text-base-content hover:text-secondary transition-colors duration-200 no-underline">
                                    {{ social.name }}
                                    <span class="sr-only">(opens in a new tab)</span>
                                </a>
                            </li>
                            <li>
                                <a href="/rss.xml" target="_blank" rel="noopener alternate" type="application/rss+xml"
                                    class="font-medium text-base-content hover:text-secondary transition-colors duration-200 no-underline inline-flex items-center gap-1.5"
                                    title="Subscribe via RSS">
                                    <app-icon name="rss" icon-class="w-4 h-4 inline-block text-secondary" />
                                    RSS
                                    <span class="sr-only">(RSS Feed)</span>
                                </a>
                            </li>
                        </ul>
                    </nav>
                    <p class="opacity-60">{{ footerText || ('© ' + currentYear + ' Frank H. All rights reserved.') }}</p>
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
            <section class="flex min-h-[calc(100vh-12rem)] flex-col items-center justify-center bg-base-200 px-6 py-16 text-center">
                <h1 class="mb-4 text-5xl font-bold text-accent">404 - Page Not Found</h1>
                <p class="mb-6 text-lg text-base-content">
                    Oops! The page you're looking for doesn't exist.
                </p>
                <router-link to="/" class="btn btn-accent">Go Back to Home</router-link>
            </section>
        `,
    }

    const StaticPageView = {
        name: 'StaticPageView',
        props: {
            heading: { type: String, default: '' },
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
            <div class="mx-auto max-w-4xl px-4 py-12">
                <h1 v-if="heading" class="text-3xl font-bold mb-6 text-accent">{{ heading }}</h1>
                <div class="space-y-6 text-base-content">
                    <section v-for="sec in sections" :key="sec.title">
                        <h2 class="text-xl font-semibold text-secondary mb-2">{{ sec.title }}</h2>
                        <p class="leading-relaxed">{{ sec.body }}</p>
                    </section>
                </div>
            </div>
        `,
    }

    const RouteErrorView = {
        name: 'RouteErrorView',
        emits: ['retry'],
        template: `
            <section class="flex min-h-[calc(100vh-12rem)] flex-col items-center justify-center bg-base-200 px-6 py-16 text-center">
                <h1 class="mb-4 text-4xl font-bold text-accent">Unable to load content</h1>
                <p class="mb-6 text-lg text-base-content">
                    Something went wrong while fetching this page. Please check your connection and try again.
                </p>
                <button type="button" @click="$emit('retry')" class="btn btn-primary">Retry</button>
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
            const { schedule: scheduleSearch, cancel: cancelSearch } =
                window.AlbumComposables.useDebouncedSearch(
                    (val) => applyDebouncedQuery(val),
                    1000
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

            const copyrightText = computed(
                () => `© ${currentYear.value} ${siteName.value}.`
            )

            return {
                allItems,
                items,
                searchQuery,
                currentIndex,
                photoIndex,
                activePhotos,
                activePhotoUrl,
                activeAlbumLink,
                sidebarOpen,
                activeItem,
                socials,
                siteName,
                currentYear,
                copyrightText,
                selectSlide,
                nextPhoto,
                prevPhoto,
                toggleSidebar,
            }
        },
        template: `
            <section class="not-prose flex h-[calc(100dvh-4rem)] min-h-0 w-full flex-col overflow-hidden bg-base-100 md:flex-row" aria-label="Lens photo gallery">
                <div
                    class="lens-hero-container relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[45dvh] shrink-0 md:aspect-auto md:max-h-none md:shrink md:flex-1 md:h-full md:min-h-0 bg-base-200 dark:bg-neutral overflow-hidden select-none"
                    :class="{ 'flex-1 aspect-auto max-h-none h-full': !sidebarOpen }"
                >
                    <router-link
                        v-if="activeItem && activeAlbumLink"
                        :to="activeAlbumLink"
                        :aria-label="'View album: ' + activeItem.title"
                        :title="'View album: ' + activeItem.title"
                        class="group block absolute inset-0 cursor-pointer"
                    >
                        <img
                            v-if="activePhotoUrl"
                            :src="activePhotoUrl"
                            :alt="activeItem.title + (activePhotos.length > 1 ? ' (' + (photoIndex + 1) + '/' + activePhotos.length + ')' : '')"
                            referrerpolicy="no-referrer"
                            decoding="async"
                            :style="{ objectPosition: activeItem.position || 'center', '--album-image-id': 'album-image-' + activeItem.id }"
                            class="album-image-transition absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                        />
                        <div class="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/20"></div>
                    </router-link>
                    <img
                        v-else-if="activeItem && activePhotoUrl"
                        :src="activePhotoUrl"
                        :alt="activeItem.title"
                        referrerpolicy="no-referrer"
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

                    <div v-if="activeItem" class="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-base-100/80 via-base-100/35 to-transparent"></div>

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

                    <div v-if="activeItem" class="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-base-100/95 via-base-100/70 to-transparent px-4 pt-12 pb-4 sm:px-8 sm:pt-20 sm:pb-8 text-base-content dark:text-white">
                        <div class="max-w-2xl select-none">
                            <p v-if="activeItem.formattedDate || activePhotos.length > 1" class="text-[11px] sm:text-xs font-medium uppercase tracking-wider text-base-content/70 dark:text-white/70 mb-0.5 sm:mb-1 dark:drop-shadow-sm">
                                <span v-if="activeItem.formattedDate" class="album-date-transition inline-block" :style="'--album-date-id: album-date-' + activeItem.id">{{ activeItem.formattedDate }}</span>
                                <span v-if="activeItem.formattedDate && activePhotos.length > 1" class="mx-1.5 opacity-60">·</span>
                                <span v-if="activePhotos.length > 1">Photo {{ photoIndex + 1 }} / {{ activePhotos.length }}</span>
                            </p>
                            <h1 class="album-title-transition w-fit text-lg sm:text-2xl font-bold tracking-tight text-primary dark:text-accent dark:drop-shadow-sm"
                                :style="'--album-title-id: album-title-' + activeItem.id">{{ activeItem.title }}</h1>
                            <p v-if="activeItem.description" class="mt-0.5 sm:mt-1 text-xs sm:text-base text-base-content/85 dark:text-white/85 dark:drop-shadow-sm line-clamp-2">{{ activeItem.description }}</p>
                        </div>
                    </div>
                </div>

                <aside
                    v-show="sidebarOpen"
                    class="flex flex-1 min-h-0 w-full flex-col border-t border-base-content/10 bg-base-200 md:flex-none md:shrink-0 md:h-full md:w-[19rem] lg:w-[22.5rem] xl:w-[25rem] md:border-t-0 md:border-l overflow-y-auto overscroll-contain"
                    aria-label="Album thumbnails"
                >
                    <div v-if="allItems.length" class="sticky top-0 z-20 border-b border-base-content/10 bg-base-200/95 px-3 py-2.5 backdrop-blur-md">
                        <div class="relative">
                            <label for="album-search-input" class="sr-only">Search albums</label>
                            <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base-content/50">
                                <app-icon name="search" />
                            </span>
                            <input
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
                    </div>
                    <div v-if="items.length" class="grid grid-cols-2 gap-0 flex-1 content-start" role="list" aria-label="Album thumbnails">
                        <button
                            v-for="(item, idx) in items"
                            :key="item.id"
                            v-memo="[item.id, idx === currentIndex]"
                            type="button"
                            role="listitem"
                            @click="selectSlide(idx)"
                            :aria-label="'View ' + item.title"
                            :aria-current="idx === currentIndex ? 'true' : null"
                            :style="{ viewTransitionName: 'lens-thumb-' + item.id }"
                            class="group relative aspect-[3/2] w-full overflow-hidden bg-base-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                            <img
                                v-if="item.thumbUrl"
                                :src="item.thumbUrl"
                                :alt="item.title"
                                referrerpolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <div v-else class="flex h-full w-full items-center justify-center p-2 text-center text-xs font-medium text-base-content/70">
                                {{ item.title }}
                            </div>
                            <span
                                class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2.5 pt-6 pb-2 text-left"
                            >
                                <span class="block text-xs font-semibold text-white leading-tight line-clamp-1 drop-shadow-sm">{{ item.title }}</span>
                                <span v-if="item.formattedDate" class="block text-[10px] text-white/75 leading-tight mt-0.5">{{ item.formattedDate }}</span>
                            </span>
                            <span
                                class="pointer-events-none absolute inset-0 transition-all duration-200"
                                :class="idx === currentIndex ? 'ring-2 ring-inset ring-accent bg-accent/10' : 'bg-black/20 group-hover:bg-transparent'"
                            ></span>
                        </button>
                    </div>
                    <div v-else-if="allItems.length" class="flex-1 p-6 text-center text-sm text-base-content/60">
                        No albums matching "{{ searchQuery }}".
                    </div>
                    <div v-else class="flex-1 p-6 text-right text-sm text-base-content/60">
                        No albums configured yet.
                    </div>

                    <footer class="px-6 py-4 text-right text-xs text-base-content/50 border-t border-base-content/10">
                        <span>{{ copyrightText }}</span>
                    </footer>
                </aside>
                <footer v-if="!sidebarOpen" class="md:hidden px-6 py-4 text-right text-xs text-base-content/50 border-t border-base-content/10 bg-base-200">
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
        LensGalleryView,
    }
})()
