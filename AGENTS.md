# AGENTS.md - Project Best Practices & Guidelines

Guidelines and coding standards for AI agents working in this PocketPages & PocketBase photo gallery codebase (`pocket-lens`).

## Architecture & Code Structure

### 1. Server-Side Logic in `pb_hooks`

- **Keep Views Clean**: Delegate data processing, pagination, metadata generation, and view model assembly to helper functions in `pb_hooks/pages/utils/` (`format.js`, `viewModels.js`, `seo.js`, `analytics.js`, `routeHandlers.js`, `pocket.js`, or the `albums.js` facade).
- **Database Queries**: Use PocketBase `$app` methods (such as `$app.findRecordsByFilter` and `$app.db()`) within `pocket.js`. Always enforce `isDisplayed = true` filters.
- **Server Context**: Use `<script server>` in EJS pages to invoke backend helpers and set up structured view parameters before rendering HTML.

### 2. Analytics & Privacy

- **Server-Side Tracking**: Track analytics events (e.g. search queries, item views) on the backend using `trackGAEvent` via GA4 Measurement Protocol (`$http.send`).
- **Privacy Compliance**:
    - Always enforce `anonymize_ip: true` and `allow_google_signals: false` to avoid privacy and Google Search Console tracking violations.
    - Sanitize all user search inputs using `sanitizeSearchTerm` before logging or sending analytics events (remove HTML tags, emails, credentials, and URL tokens).

### 3. Frontend & Styling

- **Tailwind & DaisyUI**: Use DaisyUI component classes (e.g. `btn`, `card`, `badge`, `join`) and Tailwind utility classes.
- **Theme Compatibility**: Ensure layouts support both `nord` and `dark` themes.
- **Interactive Badges**: Tag and category badges should use interactive styling (`.tag-pill` in `pb_hooks/pages/app.tailwind.css` — `hover:bg-accent hover:text-accent-content ... transition-all duration-200 cursor-pointer`) and link directly to search URLs (`/?query=<tag>`).
- **SSR & Vue Parity**: Always keep server-rendered EJS templates (`pb_hooks/pages/(navbarLayout)/index.ejs`, `pb_hooks/pages/_private/*.ejs`) aligned with their corresponding Vue components (`pb_public/js/components.js`, `pb_public/js/app.js`) — including markup, theme classes, view-transition attributes, and query-parameter state — so SSR matches client hydration without visual or layout shifts.

### 4. Code Quality & Verification

- **Build & Verification**: Run `npm run build` after frontend JS/CSS edits, and run `npm run check`, `npm run format:check`, and `npm test` before declaring completion.
