/// <reference path="../pb_data/types.d.ts" />

// Middleware to set HTTP Cache-Control headers for images and static media, plus defensive security headers
routerUse((e) => {
    try {
        const header = e.response.header();
        header.set("X-Content-Type-Options", "nosniff");
        header.set("X-Frame-Options", "SAMEORIGIN");
        header.set("Referrer-Policy", "strict-origin-when-cross-origin");

        const path = String(e?.request?.url?.path || e?.request?.url || "");
        if (
            path.startsWith("/api/files/") ||
            /\.(webp|png|jpg|jpeg|gif|svg|ico|woff2)$/i.test(path)
        ) {
            header.set("Cache-Control", "public, max-age=31536000, immutable");
        }
    } catch (_) {}
    return e.next();
});

// Topic-specific RSS feed aliases and canonical sitemap redirects
routerAdd("GET", "/blog/rss.xml", (e) => e.redirect(301, "/rss.xml?topic=blog"));
routerAdd("GET", "/climbing/rss.xml", (e) => e.redirect(301, "/rss.xml?topic=climbing"));
routerAdd("GET", "/sitemap", (e) => e.redirect(301, "/sitemap.xml"));
routerAdd("GET", "/sitemap_index.xml", (e) => e.redirect(301, "/sitemap-index.xml"));

routerAdd("GET", "/api/album-photo", (e) => {
    const query = e.requestInfo()?.query || {};
    const postId = String(query.id || "").trim();
    const idx = parseInt(query.index, 10);
    if (!postId || Number.isNaN(idx) || idx < 0) {
        return e.json(400, { error: "Invalid album photo request" });
    }

    const { getPostById } = require(`${__hooks}/pages/utils/pocket.js`);
    const { getRecordString } = require(`${__hooks}/pages/utils/format.js`);
    const { fetchAlbumImages } = require(`${__hooks}/pages/utils/albumScraper.js`);
    let post = null;
    try {
        post = getPostById(false, postId);
    } catch (_) {
        post = null;
    }
    if (!post) {
        return e.json(404, { error: "Album not found" });
    }

    const immichUrl = getRecordString(post, "immichUrl");
    const googlePhotosUrl = getRecordString(post, "googlePhotosUrl");
    const images = (googlePhotosUrl || immichUrl) ? fetchAlbumImages(googlePhotosUrl, immichUrl) : [];
    const targetUrl = images[idx]?.downloadUrl || images[idx]?.fullUrl;
    if (!targetUrl) {
        return e.json(404, { error: "Photo not found" });
    }

    let res = null;
    try {
        res = $http.send({ url: targetUrl, method: "GET", timeout: 30 });
    } catch (_) {
        res = null;
    }
    if ((!res || res.statusCode < 200 || res.statusCode >= 400 || !res.body) && images[idx]?.fullUrl && targetUrl !== images[idx].fullUrl) {
        try {
            res = $http.send({ url: images[idx].fullUrl, method: "GET", timeout: 30 });
        } catch (_) {
            res = null;
        }
    }
    if (!res || res.statusCode < 200 || res.statusCode >= 400 || !res.body) {
        return e.json(502, { error: "Failed to fetch photo" });
    }

    const contentType = res.headers?.["content-type"]?.[0] || res.headers?.["Content-Type"]?.[0] || "image/jpeg";
    e.response.header().set("Cache-Control", "public, max-age=3600");
    return e.blob(200, contentType, res.body);
});
