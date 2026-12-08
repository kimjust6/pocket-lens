const POCKET_BLOGPOSTS = "albums"
const POCKET_CLIMBING_POSTS = "climbing_posts"
const POCKET_NAVBAR_LINKS = "navbar_links"
const POCKET_SITE_SETTINGS = "site_settings"
const DISCORD_API_ENDPOINT = "https://zen.jkim.win/api/discord/send-dm/";

const POCKET_COLLECTION_ADMIN_SETTINGS = "admin_settings";

const DISCORD_ID_JUSTIN = "90909125164163072";

const POCKET_ADMIN_DISCORD_BOT_TOKEN = "SECRET_DISCORD_BOT_TOKEN";
const POCKET_ADMIN_GA_API_SECRET = "SECRET_GA_API_SECRET";

const GA_MEASUREMENT_ID = "G-6P8M4DJNQL";
const SITE_NAME = "frame | frank's portfolio";
const SITE_DESCRIPTION = "Through Frank's Frame — Photography portfolio and visual stories.";
const DEFAULT_BASE_URL = "https://lens.pockethost.io";
const AUTHOR_NAME = "Frank Huang";
const AUTHOR_SHORT_NAME = "Frank H";
const AUTHOR_URL = "https://www.jkim.win";
const TWITTER_HANDLE = "@MatchaLatteTea";

const SITE_NAVIGATION = [];

const SITE_SOCIALS = [
    { name: "Portfolio", url: "https://www.jkim.win" },
    { name: "Instagram", url: "https://www.instagram.com/ilyfrankh/" },
    { name: "Bluesky", url: "https://bsky.app/profile/milklattetea.bsky.social" },
];

const DEFAULT_SITE_SETTINGS = {
    site_title: SITE_NAME,
    navbar_title: "Through Frank's Frame",
    navbar_subtitle: "Visual Stories",
    site_description: SITE_DESCRIPTION,
    author_name: AUTHOR_NAME,
    author_short_name: AUTHOR_SHORT_NAME,
    author_url: AUTHOR_URL,
    twitter_handle: TWITTER_HANDLE,
    base_url: DEFAULT_BASE_URL,
    og_image: "/og-image.png",
    og_locale: "en_CA",
    ga_measurement_id: GA_MEASUREMENT_ID,
    album_sort: "newest",
    footer_text: "",
};


const DISCORD_MESSAGE_MAX_LENGTH = 1900;

const POST_TYPE_CONFIG = {
    blog: {
        collection: POCKET_BLOGPOSTS,
        tableName: "albums",
        sort: "-manualPublishDate,-created",
        dateField: "manualPublishDate",
        contentFields: ["description", "content"],
        searchFields: ["title", "tags", "description", "content"],
        routePrefix: "/albums",
        sectionLabel: "Albums",
        backLabel: "Gallery",
        dateLabel: "Posted",
        heading: "Frame Albums",
        subheading: "Explore photo albums and visual stories.",
        searchPlaceholder: "Search albums...",
        searchLabel: "Search photo albums",
        listTitle: `Frame Albums | ${AUTHOR_NAME}`,
        ogTitle: "Through Frank's Frame",
        listDescription: SITE_DESCRIPTION,
        listSiteName: SITE_NAME,
        searchSiteName: SITE_NAME,
    },
    climbing: {
        collection: POCKET_CLIMBING_POSTS,
        tableName: "climbing_posts",
        sort: "-date,-created",
        dateField: "date",
        contentFields: ["content"],
        searchFields: ["title", "location", "content", "climbType", "grade", "style"],
        routePrefix: "/climbing",
        sectionLabel: "Climbing",
        backLabel: "More Climbing",
        dateLabel: "Logged",
        heading: "The Climbing Blog",
        subheading: "A personal record of my falls, projects, and sends (on rock and in the gym).",
        searchPlaceholder: "Search climbs or locations...",
        searchLabel: "Search climbing logs",
        listTitle: `The Climbing Blog | ${AUTHOR_NAME}`,
        ogTitle: "The Climbing Blog",
        listDescription: "A personal record of my falls, projects, and sends (on rock and in the gym).",
        listSiteName: "The Climbing Blog",
        searchSiteName: "The Climbing Blog",
    },
};

/**
 * Normalize a post type flag or string to `'blog'` | `'climbing'`.
 * @param {boolean|string} typeOrBool
 * @returns {'blog'|'climbing'}
 */
function resolvePostType(typeOrBool) {
    if (typeOrBool === true || typeOrBool === "climbing") return "climbing";
    return "blog";
}

function getPostTypeConfig(typeOrBool) {
    return POST_TYPE_CONFIG[resolvePostType(typeOrBool)];
}

const IMAGE_SIZES = {
    hero: "(max-width: 1024px) 100vw, 50vw",
    grid: "(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 350px",
    detail: "(max-width: 1024px) 100vw, 896px",
};

const STATIC_PAGES = {
    faq: {
        path: "/faq",
        name: "faq",
        heading: "Frequently Asked Questions",
        sections: [
            {
                title: "What is this site?",
                body: "A photography portfolio and visual gallery by Frank Huang, featuring curated photo albums and visual stories.",
            },
            {
                title: "What stack powers it?",
                body: "Built with PocketBase, PocketPages (EJS + server-side JS hooks), Tailwind CSS, DaisyUI, and progressive Vue 3 SPA navigation.",
            },
            {
                title: "Can I subscribe via RSS?",
                body: "Yes. Use /rss.xml to subscribe to new photo albums and updates.",
            },
        ],
    },
    privacy: {
        path: "/privacy",
        name: "privacy",
        heading: "Privacy Policy",
        sections: [
            {
                title: "Analytics & Telemetry",
                body: "This site uses Google Analytics 4 with IP anonymization enabled (anonymize_ip) and Google Signals / ad personalization disabled. Search terms are sanitized before logging to exclude emails, URLs, or credentials.",
            },
            {
                title: "Cookies & Local Storage",
                body: 'A functional theme preference cookie and localStorage entry ("dark" or "nord") are stored to preserve your selected color theme across visits.',
            },
            {
                title: "Third-Party Embeds",
                body: "Embedded videos use youtube-nocookie.com in privacy-enhanced mode.",
            },
        ],
    },
    terms: {
        path: "/terms",
        name: "terms",
        heading: "Terms of Service",
        sections: [
            {
                title: "Content & Accuracy",
                body: "All photographs, albums, and stories are by Frank Huang and provided for personal viewing.",
            },
            {
                title: "Acceptable Use",
                body: "You may view, share, and download personal copies of public albums with attribution. Automated scraping that degrades site availability is not permitted.",
            },
        ],
    },
};

module.exports = {
    POCKET_BLOGPOSTS,
    POCKET_CLIMBING_POSTS,
    POCKET_NAVBAR_LINKS,
    POCKET_SITE_SETTINGS,
    DISCORD_API_ENDPOINT,
    POCKET_COLLECTION_ADMIN_SETTINGS,
    DISCORD_ID_JUSTIN,
    POCKET_ADMIN_DISCORD_BOT_TOKEN,
    POCKET_ADMIN_GA_API_SECRET,
    DISCORD_MESSAGE_MAX_LENGTH,
    GA_MEASUREMENT_ID,
    SITE_NAME,
    SITE_DESCRIPTION,
    DEFAULT_BASE_URL,
    AUTHOR_NAME,
    AUTHOR_SHORT_NAME,
    AUTHOR_URL,
    TWITTER_HANDLE,
    SITE_NAVIGATION,
    SITE_SOCIALS,
    DEFAULT_SITE_SETTINGS,
    POST_TYPE_CONFIG,
    IMAGE_SIZES,
    STATIC_PAGES,
    resolvePostType,
    getPostTypeConfig,
};
