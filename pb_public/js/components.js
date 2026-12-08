(function () {
    'use strict';

    if (typeof Vue === 'undefined' || typeof VueRouter === 'undefined') return;

    const { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, inject, h, render } = Vue;
    const { useRoute, useRouter } = VueRouter;
    const DEFAULT_SITE_NAME = "frame | frank's portfolio";
    const IMAGE_SIZES = (typeof window !== 'undefined' && window.BlogApi && window.BlogApi.IMAGE_SIZES) || {
        hero: '(max-width: 1024px) 100vw, 50vw',
        grid: '(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 350px',
        detail: '(max-width: 1024px) 100vw, 896px',
    };

    function trackPostClick(post) {
        if (!post || typeof window.gtag !== 'function') return;
        window.gtag('event', 'click', {
            event_category: post.itemIsClimbing ? 'climbing_log' : 'blog_post',
            event_label: post.title || '',
        });
    }

    const ICON_DEFS = globalThis.__ICON_DEFS__ || (typeof window !== 'undefined' && window.BlogApi && window.BlogApi.readJsonScript('app-config-data', {}).icons) || {};

    const AppIcon = {
        name: 'AppIcon',
        props: {
            name: { type: String, required: true },
            iconClass: { type: String, default: '' },
            svgId: { type: String, default: null },
        },
        setup(props) {
            return () => {
                const def = ICON_DEFS[String(props.name || '').toLowerCase()];
                if (!def) return null;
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
                );
            };
        },
    };

    const PostBadgeList = {
        name: 'PostBadgeList',
        components: { AppIcon },
        props: {
            badges: { type: Array, default: () => [] },
            itemIsClimbing: { type: Boolean, default: false },
            sizeClass: { type: String, default: '' },
            wrapClass: { type: String, default: 'flex flex-wrap gap-2' },
            stopPropagation: { type: Boolean, default: false },
        },
        setup(props) {
            const router = useRouter();

            function badgeLocation(badge) {
                return {
                    path: '/',
                    query: { query: badge.query || badge.text || badge },
                };
            }

            function onBadgeClick(badge) {
                router.push(badgeLocation(badge));
            }

            return { badgeLocation, onBadgeClick };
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
                    <router-link v-else :to="badgeLocation(badge)" class="no-underline">
                        <span class="badge tag-pill group" :class="sizeClass">
                            <app-icon v-if="badge.isLocation" name="location"
                                icon-class="h-3.5 w-3.5 mr-1 inline-block transition-transform duration-200" />
                            {{ badge.text || badge }}
                        </span>
                    </router-link>
                </template>
            </div>
        `,
    };

    const PostGridCard = {
        name: 'PostGridCard',
        components: { AppIcon, PostBadgeList },
        props: {
            blog: { type: Object, required: true },
            isLcp: { type: Boolean, default: false },
        },
        setup() {
            const router = useRouter();
            function navigateToQuery(_itemIsClimbing, query) {
                router.push({ path: '/', query: { query } });
            }
            return { trackPostClick, navigateToQuery, gridSizes: IMAGE_SIZES.grid };
        },
        template: `
            <router-link :to="blog.link" class="no-underline group" @click="trackPostClick(blog)">
                <div class="card glass-card shadow-xl blog-card-transition overflow-hidden rounded-xl"
                    :style="'--blog-card-id: blog-card-' + blog.id">
                    <figure v-if="blog.gridImageUrl" class="h-auto md:h-48 overflow-hidden m-0 rounded-t-lg relative">
                        <img :src="blog.gridImageUrl"
                            :srcset="blog.imageSrcset || null"
                            :sizes="blog.imageSrcset ? gridSizes : null"
                            :alt="blog.title"
                            class="w-full h-auto md:h-48 object-cover blog-image-transition rounded-t-lg"
                            :style="'--blog-image-id: blog-image-' + blog.id"
                            width="350" height="192" decoding="async"
                            :fetchpriority="isLcp ? 'high' : null"
                            :loading="isLcp ? null : 'lazy'" />
                        <div v-if="blog.location"
                            role="button"
                            tabindex="0"
                            @click.prevent.stop="navigateToQuery(blog.itemIsClimbing, blog.location)"
                            @keydown.enter.prevent.stop="navigateToQuery(blog.itemIsClimbing, blog.location)"
                            @keydown.space.prevent.stop="navigateToQuery(blog.itemIsClimbing, blog.location)"
                            class="location-pill">
                            <app-icon name="location" />
                            {{ blog.location }}
                        </div>
                    </figure>
                    <div class="card-body blog-body-transition p-6">
                        <h2 class="card-title text-xl font-bold text-secondary my-0 blog-title-transition"
                            :style="'--blog-title-id: blog-title-' + blog.id">
                            {{ blog.title }}
                        </h2>
                        <post-badge-list
                            :badges="blog.badges || []"
                            :item-is-climbing="!!blog.itemIsClimbing"
                            size-class="badge-sm h-auto"
                            :stop-propagation="true"
                        />
                        <p class="text-sm text-base-content line-clamp-3">{{ blog.previewText }}</p>
                        <div class="text-xs text-base-content/60 mt-2 flex items-center gap-1.5">
                            <span>{{ blog.formattedDate }}</span>
                        </div>
                    </div>
                </div>
            </router-link>
        `,
    };

    const DEFAULT_HERO_CARDS = [
        {
            href: '/blog/posts',
            cardClass: 'mockup-code text-primary',
            prefixText: '$',
            iconName: null,
            description: 'read about the lessons I have learned (from the mistakes I have made).',
        },
        {
            href: '/climbing',
            cardClass: 'card text-secondary',
            prefixText: null,
            iconName: 'mountain',
            description: 'read about my climbing progression, projects, and (hopefully) sends',
        },
    ];

    const HeroSection = {
        name: 'HeroSection',
        components: { AppIcon },
        props: {
            siteName: { type: String, default: DEFAULT_SITE_NAME },
            socials: { type: Array, default: () => [] },
        },
        setup() {
            const appConfig = inject('appConfig', {});
            const heroCards = computed(() =>
                Array.isArray(appConfig.heroCards) && appConfig.heroCards.length > 0
                    ? appConfig.heroCards
                    : DEFAULT_HERO_CARDS
            );
            return { heroCards };
        },
        template: `
            <div class="hero bg-base-100 not-prose bg-cover bg-center -mt-16">
                <div class="hero-content pt-24 lg:pt-36 text-center text-base-content">
                    <div class="max-w-4xl bg-base-100/60 backdrop-blur-lg md:p-8 rounded-xl">
                        <router-link to="/" class="no-underline" aria-label="Go to Homepage">
                            <h1 class="text-5xl font-bold text-accent">
                                {{ siteName }}
                            </h1>
                        </router-link>
                        <nav class="py-6 lg:py-12" aria-label="Social links">
                            <ul class="flex flex-row flex-wrap justify-center gap-4">
                                <li v-for="social in socials" :key="social.name">
                                    <div class="tooltip tooltip-bottom" :data-tip="social.name">
                                        <a :href="social.url" target="_blank" rel="noopener noreferrer"
                                            class="w-12 h-12 flex items-center justify-center rounded-full border border-base-content/30 hover:border-secondary hover:text-secondary transition-all duration-200 group"
                                            :aria-label="social.name">
                                            <app-icon :name="social.name.toLowerCase()" />
                                            <span class="sr-only">
                                                {{ social.name }} (opens in a new tab)
                                            </span>
                                        </a>
                                    </div>
                                </li>
                            </ul>
                        </nav>
                        <div class="flex flex-col lg:flex-row items-stretch justify-center w-full gap-2 lg:gap-0">
                            <template v-for="(card, idx) in heroCards" :key="card.href">
                                <div v-if="idx > 0" class="divider lg:divider-horizontal my-0 lg:mx-4"></div>
                                <router-link :to="card.href" class="no-underline flex-1 flex flex-col w-full max-w-xl mx-auto group">
                                    <div :class="card.cardClass"
                                        class="text-left glass-card px-4 sm:px-12 py-8 flex-1 flex flex-col justify-center blog-card-transition">
                                        <div class="flex py-4 text-base transition-all text-base-content font-mono items-start">
                                            <span v-if="card.prefixText" class="mr-4 select-none text-accent font-bold">{{ card.prefixText }}</span>
                                            <span v-else-if="card.iconName" class="mr-4 select-none text-accent shrink-0 inline-flex items-center justify-center h-6">
                                                <app-icon :name="card.iconName" icon-class="w-4 h-4 translate-y-1" />
                                            </span>
                                            <span class="text-wrap break-words">{{ card.description }}</span>
                                        </div>
                                    </div>
                                </router-link>
                            </template>
                        </div>
                    </div>
                </div>
            </div>
        `,
    };

    const SearchBar = {
        name: 'SearchBar',
        components: { AppIcon },
        props: {
            modelValue: { type: String, default: '' },
            action: { type: String, required: true },
            placeholder: { type: String, default: 'Search...' },
            label: { type: String, default: 'Search' },
            loading: { type: Boolean, default: false },
        },
        emits: ['update:modelValue', 'submit', 'clear'],
        setup(props, { emit, expose }) {
            const inputRef = ref(null);
            function focusInput(opts) {
                if (!inputRef.value) return;
                try {
                    inputRef.value.focus(opts);
                } catch (_) {
                    inputRef.value.focus();
                }
            }
            expose({ focusInput });

            return {
                inputRef,
                onInput(e) {
                    emit('update:modelValue', e.target.value);
                },
                onSubmit() {
                    emit('submit');
                },
                onClear() {
                    emit('clear');
                },
            };
        },
        template: `
            <form role="search" :action="action" method="get" @submit.prevent="onSubmit"
                class="my-6 flex justify-center w-full">
                <div class="relative w-full max-w-xl">
                    <label for="site-search-input" class="sr-only">{{ label }}</label>
                    <input type="text" inputmode="search" role="searchbox" name="query" id="site-search-input"
                        autocomplete="off" :value="modelValue" @input="onInput" ref="inputRef"
                        class="input input-bordered w-full rounded-full bg-base-100 border border-base-content/30 pl-5 pr-24 text-base focus:outline-none focus:ring-2 focus:ring-primary shadow-sm [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden [&::-webkit-search-results-button]:hidden [&::-webkit-search-results-decoration]:hidden"
                        :placeholder="placeholder"
                        :aria-label="label" />
                    <div class="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1" style="right: 0.75rem;">
                        <span v-if="loading && modelValue" class="loading loading-spinner loading-xs text-primary mr-1" aria-hidden="true"></span>
                        <button v-show="modelValue" @click="onClear"
                            class="btn btn-ghost btn-xs btn-circle opacity-70 hover:opacity-100 text-base-content"
                            type="button" aria-label="Clear search">
                            <app-icon name="close" />
                        </button>
                        <button type="submit"
                            class="btn btn-primary btn-sm btn-circle shrink-0" aria-label="Submit search">
                            <app-icon name="search" />
                        </button>
                    </div>
                </div>
            </form>
        `,
    };

    const PaginationNav = {
        name: 'PaginationNav',
        props: {
            currentPage: { type: Number, required: true },
            totalPages: { type: Number, required: true },
            pageLocation: { type: Function, required: true },
        },
        template: `
            <nav aria-label="Pagination" class="flex justify-center my-12">
                <div class="join">
                    <button v-if="currentPage <= 1" class="join-item btn btn-sm btn-disabled"
                        aria-label="Previous page" disabled aria-disabled="true">«</button>
                    <router-link v-else :to="pageLocation(currentPage - 1)" class="join-item btn btn-sm"
                        aria-label="Previous page">«</router-link>

                    <router-link v-for="i in totalPages" :key="i" :to="pageLocation(i)"
                        class="join-item btn btn-sm"
                        :class="{ 'btn-active btn-accent text-accent-content font-bold shadow-md dark:shadow-accent/30': currentPage === i }"
                        :aria-current="currentPage === i ? 'page' : null"
                        :aria-label="'Page ' + i">
                        {{ i }}
                    </router-link>

                    <button v-if="currentPage >= totalPages" class="join-item btn btn-sm btn-disabled"
                        aria-label="Next page" disabled aria-disabled="true">»</button>
                    <router-link v-else :to="pageLocation(currentPage + 1)" class="join-item btn btn-sm"
                        aria-label="Next page">»</router-link>
                </div>
            </nav>
        `,
    };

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
    };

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
    };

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
                <div class="py-10 border-base-300 text-center text-sm text-base-content flex flex-col items-center justify-center px-14 gap-4">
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
    };

    const NotFoundView = {
        name: 'NotFoundView',
        props: {
            siteName: { type: String, default: DEFAULT_SITE_NAME },
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const appConfig = inject('appConfig', {});
            const resolvedSiteName = props.siteName || appConfig.siteName || DEFAULT_SITE_NAME;
            if (typeof props.onEnter === 'function') props.onEnter();
            document.title = `404 - Page Not Found | ${resolvedSiteName}`;
            return {};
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
    };

    const StaticPageView = {
        name: 'StaticPageView',
        props: {
            heading: { type: String, default: '' },
            sections: { type: Array, default: () => [] },
            siteName: { type: String, default: DEFAULT_SITE_NAME },
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const appConfig = inject('appConfig', {});
            const resolvedSiteName = props.siteName || appConfig.siteName || DEFAULT_SITE_NAME;
            if (typeof props.onEnter === 'function') props.onEnter();
            watch(
                () => props.heading,
                () => {
                    document.title = props.heading ? `${props.heading} | ${resolvedSiteName}` : resolvedSiteName;
                },
                { immediate: true }
            );
            return {};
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
    };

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
    };

    let prismLoadPromise = null;

    function loadScript(src, integrity) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.integrity = integrity;
            s.crossOrigin = 'anonymous';
            s.referrerPolicy = 'no-referrer';
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
        });
    }

    function ensurePrismLoaded() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve();
        if (window.Prism && typeof window.Prism.highlightAllUnder === 'function') return Promise.resolve();
        if (prismLoadPromise) return prismLoadPromise;

        if (!document.querySelector('link[data-prism-theme]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = 'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/themes/prism-tomorrow.min.css';
            link.integrity = 'sha512-vswe+cgvic/XBoF1OcM/TeJ2FW0OofqAVdCZiEYkd6dwGXthvkSFWOoGGJgS2CW70VK5dQM5Oh+7ne47s74VTg==';
            link.crossOrigin = 'anonymous';
            link.referrerPolicy = 'no-referrer';
            link.setAttribute('data-prism-theme', 'true');
            document.head.appendChild(link);
        }

        prismLoadPromise = loadScript(
            'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js',
            'sha512-7Z9J3l1+EYfeaPKcGXu3MS/7T+w19WtKQY/n+xzmw4hZhJ9tyYmcUS+4QqAlzhicE5LAfMQSF3iFTK9bQdTxXg=='
        ).then(() =>
            loadScript(
                'https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/plugins/autoloader/prism-autoloader.min.js',
                'sha512-SkmBfuA2hqjzEVpmnMt/LINrjop3GKWqsuLSSB3e7iBmYK7JuWw4ldmmxwD9mdm2IRTTi0OxSAfEGvgEi0i2Kw=='
            )
        ).catch((err) => {
            prismLoadPromise = null;
            console.debug('PrismJS lazy load skipped:', err);
        });

        return prismLoadPromise;
    }

    function enhanceCodeBlocks(container) {
        const root = container || (typeof document !== 'undefined' ? document.querySelector('main.prose') : null);
        if (!root) return;
        const pres = root.querySelectorAll('pre');
        if (pres.length === 0) return;

        const setCopyIcon = (btn, iconName, extraClass) => {
            render(h(AppIcon, { name: iconName, iconClass: extraClass || 'h-3.5 w-3.5' }), btn);
        };

        pres.forEach((pre) => {
            if (pre.dataset.copyEnhanced) return;
            pre.dataset.copyEnhanced = 'true';
            pre.style.position = 'relative';

            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'btn btn-ghost btn-xs btn-circle absolute top-2 right-2 text-base-content/70 hover:text-base-content bg-base-200/80 hover:bg-base-200 transition-all';
            copyBtn.setAttribute('aria-label', 'Copy code to clipboard');
            setCopyIcon(copyBtn, 'copy');

            copyBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const codeEl = pre.querySelector('code');
                const text = codeEl ? codeEl.innerText : pre.innerText;
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(text).then(() => {
                        setCopyIcon(copyBtn, 'check', 'h-3.5 w-3.5 text-success');
                        setTimeout(() => {
                            setCopyIcon(copyBtn, 'copy');
                        }, 2000);
                    });
                }
            });

            pre.appendChild(copyBtn);
        });

        if (root.querySelector('pre code')) {
            ensurePrismLoaded().then(() => {
                if (window.Prism && typeof window.Prism.highlightAllUnder === 'function') {
                    window.Prism.highlightAllUnder(root);
                }
            });
        }
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('DOMContentLoaded', () => enhanceCodeBlocks());
    }

    const HeroPostCard = {
        name: 'HeroPostCard',
        components: { AppIcon, PostBadgeList },
        props: {
            post: { type: Object, required: true },
        },
        setup() {
            return { trackPostClick, heroSizes: IMAGE_SIZES.hero };
        },
        template: `
            <div class="mb-24">
                <router-link :to="post.link" class="no-underline group" @click="trackPostClick(post)">
                    <div class="card w-full lg:card-side glass-card shadow-2xl lg:shadow-xl blog-card-transition overflow-hidden rounded-xl relative"
                        :style="'--blog-card-id: blog-card-' + post.id">
                        <span
                            class="absolute py-1 px-2 sm:py-2 sm:px-4 bg-accent/90 backdrop-blur-md border border-accent-content/20 shadow-lg text-accent-content text-xs md:text-sm lg:text-base font-semibold uppercase tracking-wide z-10 rounded-full"
                            style="position-anchor: --blog-image; bottom:calc(anchor(bottom) + 0.75rem); left:calc(anchor(left) + 0.75rem); view-transition-name: latest-post-badge">Latest Post</span>
                        <figure v-if="post.heroImageUrl" class="lg:w-1/2 h-auto m-0 rounded-t-lg lg:rounded-t-none lg:rounded-l-lg">
                            <img :src="post.heroImageUrl"
                                :srcset="post.imageSrcset || null"
                                :sizes="post.imageSrcset ? heroSizes : null"
                                :alt="post.title"
                                class="w-full h-full object-cover blog-image-transition rounded-t-lg lg:rounded-t-none lg:rounded-l-lg"
                                :style="'--blog-image-id: blog-image-' + post.id + '; anchor-name: --blog-image'"
                                width="610" height="407" fetchpriority="high" decoding="async" />
                        </figure>
                        <div class="card-body lg:w-1/2 justify-center blog-body-transition p-8 md:p-12">
                            <h2 class="card-title text-3xl md:text-4xl font-bold text-secondary mt-0 blog-title-transition"
                                :style="'--blog-title-id: blog-title-' + post.id">
                                {{ post.title }}
                            </h2>
                            <post-badge-list
                                :badges="post.badges || []"
                                :item-is-climbing="!!post.itemIsClimbing"
                                size-class="lg:badge-lg"
                                wrap-class="flex flex-wrap pb-4 gap-2"
                                :stop-propagation="true"
                            />
                            <p class="text-lg text-base-content mt-4 line-clamp-4">
                                {{ post.previewText }}
                            </p>
                            <div class="text-sm text-base-content/60 flex items-center gap-2 mt-2">
                                <span>{{ post.formattedDate }}</span>
                            </div>
                        </div>
                    </div>
                </router-link>
            </div>
        `,
    };

    const AdjacentPostsNav = {
        name: 'AdjacentPostsNav',
        components: { AppIcon },
        props: {
            prevPost: { type: Object, default: null },
            nextPost: { type: Object, default: null },
            prevLabel: { type: String, default: '' },
            nextLabel: { type: String, default: '' },
            isClimbing: { type: Boolean, default: false },
        },
        setup(props) {
            const cards = computed(() => {
                const noun = props.isClimbing ? 'Log' : 'Post';
                return [
                    { key: 'next', item: props.nextPost, label: props.nextLabel || `Newer ${noun}`, isRight: false },
                    { key: 'prev', item: props.prevPost, label: props.prevLabel || `Older ${noun}`, isRight: true },
                ];
            });
            return { cards };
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
    };

    const ProseContent = {
        name: 'ProseContent',
        props: {
            content: { type: String, default: '' },
            secondaryContent: { type: String, default: '' },
        },
        setup(props) {
            const router = useRouter();
            const proseRef = ref(null);

            function runEnhancements() {
                nextTick(() => {
                    if (proseRef.value) {
                        enhanceCodeBlocks(proseRef.value);
                    }
                });
            }

            onMounted(runEnhancements);
            watch(() => [props.content, props.secondaryContent], runEnhancements);

            function handleProseClick(event) {
                const anchor = event.target && event.target.closest ? event.target.closest('a') : null;
                if (!anchor || !anchor.href) return;
                if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;

                try {
                    const url = new URL(anchor.href, window.location.origin);
                    if (url.origin !== window.location.origin) return;
                    if (
                        url.pathname.startsWith('/api/') ||
                        url.pathname.startsWith('/_/') ||
                        url.pathname.endsWith('.xml') ||
                        url.pathname.endsWith('.txt')
                    ) {
                        return;
                    }
                    event.preventDefault();
                    router.push(url.pathname + url.search + url.hash);
                } catch (_) { }
            }

            return { proseRef, handleProseClick };
        },
        template: `
            <div ref="proseRef" class="w-full self-start backdrop-blur-md px-4 sm:px-8 pt-6 pb-8 rounded-xl" @click="handleProseClick">
                <div class="prose max-w-none text-base-content min-w-0 w-full font-normal leading-relaxed" v-html="content"></div>
                <div v-if="secondaryContent" class="prose max-w-none text-base-content mt-6 min-w-0 w-full font-normal leading-relaxed" v-html="secondaryContent"></div>
            </div>
        `,
    };

    const LensGalleryView = {
        name: 'LensGalleryView',
        components: { AppIcon },
        props: {
            onEnter: { type: Function, default: null },
        },
        setup(props) {
            const route = useRoute();
            const router = useRouter();
            const appConfig = inject('appConfig', {});
            const initialPayload = typeof props.onEnter === 'function' ? props.onEnter() : null;
            if (initialPayload && Array.isArray(initialPayload.items) && initialPayload.items.length > 0 && (!Array.isArray(appConfig.lensItems) || appConfig.lensItems.length === 0)) {
                appConfig.lensItems = initialPayload.items;
            }
            const allItems = computed(() => {
                if (Array.isArray(appConfig.lensItems) && appConfig.lensItems.length > 0) {
                    return appConfig.lensItems;
                }
                if (initialPayload && Array.isArray(initialPayload.items)) {
                    return initialPayload.items;
                }
                return [];
            });

            const initialQuery = typeof route?.query?.query === 'string' ? route.query.query : '';
            const searchQuery = ref(initialQuery);
            const debouncedQuery = ref(initialQuery);
            let searchDebounceTimer = null;

            const items = computed(() => {
                const q = debouncedQuery.value.trim().toLowerCase();
                if (!q) return allItems.value;
                return allItems.value.filter((item) => {
                    const title = (item.title || '').toLowerCase();
                    const desc = (item.description || '').toLowerCase();
                    const date = (item.formattedDate || '').toLowerCase();
                    const hasTag = Array.isArray(item.tags) && item.tags.some((t) => {
                        const label = typeof t === 'string' ? t : (t && (t.text || t.query)) || '';
                        return String(label).toLowerCase().includes(q);
                    });
                    return title.includes(q) || desc.includes(q) || date.includes(q) || hasTag;
                });
            });

            const initialAlbumId = typeof route?.query?.album === 'string' ? route.query.album : '';
            const initialMatchIdx = initialAlbumId
                ? items.value.findIndex((item) => item.id === initialAlbumId)
                : -1;
            const currentIndex = ref(initialMatchIdx >= 0 ? initialMatchIdx : 0);
            const sidebarOpen = ref(true);

            function syncUrlQuery(queryVal, albumId) {
                if (!route || !router) return;
                const trimmedQuery = (queryVal || '').trim();
                const currentUrlQuery = typeof route.query?.query === 'string' ? route.query.query : '';
                const currentUrlAlbum = typeof route.query?.album === 'string' ? route.query.album : '';
                const nextAlbum = albumId || '';
                if (trimmedQuery === currentUrlQuery.trim() && nextAlbum === currentUrlAlbum) return;

                const nextQuery = Object.assign({}, route.query || {});
                if (trimmedQuery) {
                    nextQuery.query = trimmedQuery;
                } else {
                    delete nextQuery.query;
                }
                if (nextAlbum) {
                    nextQuery.album = nextAlbum;
                } else {
                    delete nextQuery.album;
                }
                router.replace({ path: route.path, query: nextQuery });
            }

            function applyDebouncedQuery(val) {
                if (searchDebounceTimer) {
                    clearTimeout(searchDebounceTimer);
                    searchDebounceTimer = null;
                }
                const prevSelectedId =
                    activeItem.value?.id ||
                    (typeof route?.query?.album === 'string' ? route.query.album : '') ||
                    '';
                const updateState = () => {
                    debouncedQuery.value = val;
                    const list = items.value;
                    const matchIdx = prevSelectedId ? list.findIndex((item) => item.id === prevSelectedId) : -1;
                    const nextIdx = matchIdx >= 0 ? matchIdx : 0;
                    currentIndex.value = nextIdx;
                    preloadAdjacent(nextIdx);
                    syncUrlQuery(val, list[nextIdx]?.id || '');
                };

                if (debouncedQuery.value !== val && typeof window !== 'undefined' && window.BlogApi?.runLocalViewTransition) {
                    window.BlogApi.runLocalViewTransition(async () => {
                        updateState();
                        await nextTick();
                    });
                } else {
                    updateState();
                }
            }

            watch(
                () => route?.query?.query,
                (nextQuery) => {
                    const normalized = typeof nextQuery === 'string' ? nextQuery : '';
                    if (normalized !== searchQuery.value) {
                        searchQuery.value = normalized;
                    }
                    if (normalized !== debouncedQuery.value) {
                        applyDebouncedQuery(normalized);
                    }
                }
            );

            watch(
                () => route?.query?.album,
                (nextAlbum) => {
                    if (typeof nextAlbum !== 'string' || !nextAlbum) return;
                    const idx = items.value.findIndex((item) => item.id === nextAlbum);
                    if (idx >= 0 && idx !== currentIndex.value) {
                        currentIndex.value = idx;
                        preloadAdjacent(idx);
                    }
                }
            );

            watch(searchQuery, (val) => {
                if (searchDebounceTimer) {
                    clearTimeout(searchDebounceTimer);
                    searchDebounceTimer = null;
                }
                if (!(val || '').trim()) {
                    applyDebouncedQuery('');
                    return;
                }
                searchDebounceTimer = setTimeout(() => {
                    applyDebouncedQuery(val);
                }, 1000);
            });

            const activeItem = computed(() => items.value[currentIndex.value] || null);
            const socials = computed(() => appConfig.socials || []);
            const siteName = computed(() => appConfig.siteName || DEFAULT_SITE_NAME);
            const currentYear = computed(() => appConfig.currentYear || new Date().getFullYear());

            function preloadAdjacent(idx) {
                const list = items.value;
                if (!list.length || typeof window === 'undefined' || !window.BlogApi?.preloadImage) return;
                const nextIdx = idx + 1;
                const prevIdx = idx - 1;
                if (nextIdx < list.length && list[nextIdx]?.fullUrl) window.BlogApi.preloadImage(list[nextIdx].fullUrl, 1000);
                if (prevIdx >= 0 && list[prevIdx]?.fullUrl) window.BlogApi.preloadImage(list[prevIdx].fullUrl, 1000);
            }

            function selectSlide(idx) {
                const len = items.value.length;
                if (!len) return;
                const clamped = Math.max(0, Math.min(idx, len - 1));
                currentIndex.value = clamped;
                preloadAdjacent(clamped);
                syncUrlQuery(debouncedQuery.value, items.value[clamped]?.id || '');
            }

            function nextSlide() {
                selectSlide(currentIndex.value + 1);
            }

            function prevSlide() {
                selectSlide(currentIndex.value - 1);
            }

            function moveUp() {
                if (currentIndex.value >= 2) {
                    selectSlide(currentIndex.value - 2);
                }
            }

            function moveDown() {
                if (currentIndex.value + 2 < items.value.length) {
                    selectSlide(currentIndex.value + 2);
                }
            }

            function toggleSidebar() {
                if (typeof window !== 'undefined' && window.BlogApi?.runLocalViewTransition) {
                    window.BlogApi.runLocalViewTransition(async () => {
                        sidebarOpen.value = !sidebarOpen.value;
                        await nextTick();
                    });
                } else {
                    sidebarOpen.value = !sidebarOpen.value;
                }
            }

            function onKeyDown(e) {
                const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
                if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
                if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    nextSlide();
                } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    prevSlide();
                } else if (e.key === ' ') {
                    if (tag === 'button' || tag === 'a' || tag === 'summary' || e.target?.getAttribute?.('role') === 'button') return;
                    e.preventDefault();
                    nextSlide();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    moveUp();
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    moveDown();
                } else if (e.key === 'Escape') {
                    toggleSidebar();
                }
            }

            onMounted(() => {
                document.title = siteName.value;
                preloadAdjacent(currentIndex.value);
                window.addEventListener('keydown', onKeyDown);
            });

            onBeforeUnmount(() => {
                if (searchDebounceTimer) {
                    clearTimeout(searchDebounceTimer);
                    searchDebounceTimer = null;
                }
                window.removeEventListener('keydown', onKeyDown);
            });

            return {
                allItems,
                items,
                searchQuery,
                currentIndex,
                sidebarOpen,
                activeItem,
                socials,
                siteName,
                currentYear,
                selectSlide,
                nextSlide,
                prevSlide,
                toggleSidebar,
            };
        },
        template: `
            <section class="not-prose flex min-h-[calc(100vh-4rem)] w-full flex-col bg-base-100 lg:h-[calc(100vh-4rem)] lg:flex-row lg:overflow-hidden" aria-label="Lens photo gallery">
                <div
                    class="lens-hero-container relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[55vh] shrink-0 lg:aspect-auto lg:max-h-none lg:shrink lg:flex-1 lg:h-full lg:min-h-0 bg-neutral overflow-hidden select-none"
                    :class="{ 'flex-1 aspect-auto max-h-none': !sidebarOpen }"
                >
                    <router-link
                        v-if="activeItem && activeItem.postUrl"
                        :to="activeItem.postUrl"
                        :aria-label="'View album: ' + activeItem.title"
                        :title="'View album: ' + activeItem.title"
                        class="group block absolute inset-0 cursor-pointer"
                    >
                        <transition name="lens-fade">
                            <img
                                v-if="activeItem.fullUrl"
                                :key="activeItem.id"
                                :src="activeItem.fullUrl"
                                :alt="activeItem.title"
                                referrerpolicy="no-referrer"
                                decoding="async"
                                :style="{ objectPosition: activeItem.position || 'center', '--blog-image-id': 'blog-image-' + activeItem.id }"
                                class="blog-image-transition absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                            />
                        </transition>
                        <div class="pointer-events-none absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/20"></div>
                    </router-link>
                    <transition v-else name="lens-fade">
                        <img
                            v-if="activeItem && activeItem.fullUrl"
                            :key="activeItem.id"
                            :src="activeItem.fullUrl"
                            :alt="activeItem.title"
                            referrerpolicy="no-referrer"
                            :style="{ objectPosition: activeItem.position || 'center' }"
                            class="absolute inset-0 h-full w-full object-cover"
                        />
                    </transition>

                    <div v-if="!allItems.length" class="flex h-full w-full flex-col items-center justify-center p-8 text-center text-neutral-content">
                        <h1 class="text-2xl font-bold">No Photo Albums Yet</h1>
                        <p class="mt-2 max-w-md text-sm opacity-75">
                            Add an <code class="rounded bg-white/10 px-1.5 py-0.5">immichUrl</code> or <code class="rounded bg-white/10 px-1.5 py-0.5">googlePhotosUrl</code> to any photo album in PocketBase to feature it here.
                        </p>
                        <div class="mt-5 flex flex-wrap justify-center gap-3">
                            <a href="/_/" class="btn btn-accent btn-sm rounded-full">Open PocketBase Admin</a>
                        </div>
                    </div>
                    <div v-else-if="!items.length" class="flex h-full w-full flex-col items-center justify-center p-8 text-center text-neutral-content">
                        <p class="text-lg font-semibold">No matching albums</p>
                        <p class="mt-1 text-sm opacity-75">Try a different search term.</p>
                        <button type="button" @click="searchQuery = ''" class="btn btn-accent btn-sm rounded-full mt-4">
                            Clear search
                        </button>
                    </div>

                    <div v-if="activeItem" class="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/75 via-black/30 to-transparent"></div>

                    <button
                        v-if="items.length"
                        type="button"
                        @click="toggleSidebar"
                        :aria-expanded="sidebarOpen"
                        aria-label="Toggle gallery sidebar"
                        title="Toggle sidebar (Esc)"
                        class="btn btn-circle btn-sm absolute top-4 right-4 z-10 border-white/20 bg-black/50 text-white backdrop-blur-md hover:bg-black/75"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 transition-transform duration-200" :class="{ 'rotate-180': !sidebarOpen }" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                        </svg>
                    </button>

                    <button
                        v-if="currentIndex > 0"
                        type="button"
                        @click="prevSlide"
                        aria-label="Previous album"
                        title="Previous (Left Arrow)"
                        class="btn btn-circle btn-md glass-nav-btn absolute left-3 top-1/2 z-10 -translate-y-1/2"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
                        </svg>
                    </button>

                    <button
                        v-if="currentIndex < items.length - 1"
                        type="button"
                        @click="nextSlide"
                        aria-label="Next album"
                        title="Next (Right Arrow / Space)"
                        class="btn btn-circle btn-md glass-nav-btn absolute right-3 top-1/2 z-10 -translate-y-1/2"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                        </svg>
                    </button>

                    <div v-if="activeItem" class="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pt-12 pb-4 sm:px-8 sm:pt-20 sm:pb-8 text-white">
                        <div class="max-w-2xl select-none">
                            <p v-if="activeItem.formattedDate" class="text-[11px] sm:text-xs font-medium uppercase tracking-wider text-white/70 mb-0.5 sm:mb-1 drop-shadow-sm">{{ activeItem.formattedDate }}</p>
                            <h1 class="blog-title-transition text-lg sm:text-2xl font-bold tracking-tight text-white drop-shadow-sm"
                                :style="'--blog-title-id: blog-title-' + activeItem.id">{{ activeItem.title }}</h1>
                            <p v-if="activeItem.description" class="mt-0.5 sm:mt-1 text-xs sm:text-base text-white/85 drop-shadow-sm line-clamp-2">{{ activeItem.description }}</p>
                        </div>
                    </div>
                </div>

                <aside
                    v-show="sidebarOpen"
                    class="flex flex-1 w-full flex-col border-t border-base-content/10 bg-base-200 lg:flex-none lg:shrink-0 lg:h-full lg:w-[22.5rem] lg:border-t-0 lg:border-l xl:w-[25rem] overflow-y-auto"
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
                        <span>&copy; {{ currentYear }} {{ siteName }}.</span>
                    </footer>
                </aside>
                <footer v-if="!sidebarOpen" class="lg:hidden px-6 py-4 text-right text-xs text-base-content/50 border-t border-base-content/10 bg-base-200">
                    <span>&copy; {{ currentYear }} {{ siteName }}.</span>
                </footer>
            </section>
        `,
    };

    window.BlogComponents = {
        DEFAULT_SITE_NAME,
        trackPostClick,
        enhanceCodeBlocks,
        AppIcon,
        PostBadgeList,
        PostGridCard,
        HeroPostCard,
        AdjacentPostsNav,
        ProseContent,
        HeroSection,
        SearchBar,
        PaginationNav,
        SiteNavbar,
        SiteSidebar,
        SiteFooter,
        NotFoundView,
        RouteErrorView,
        StaticPageView,
        LensGalleryView,
    };
})();

