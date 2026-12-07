/**
 * Barrel module re-exporting domain helpers for backward compatibility and AGENTS.md compliance.
 * Implementations live in `./discord.js`, `./albums.js`, `./seo.js`, `./analytics.js`, `./format.js`, `./pocket.js`, and `./http.js`.
 */
const discord = require("./discord.js");
const albums = require("./albums.js");
const http = require("./http.js");

module.exports = Object.assign(
    {},
    discord,
    albums,
    http
);
