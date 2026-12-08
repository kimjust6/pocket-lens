/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        ;['climbing_posts', 'climbing_logs'].forEach((name) => {
            try {
                const col = app.findCollectionByNameOrId(name)
                if (col) {
                    app.delete(col)
                }
            } catch (_) {}
        })
    },
    (app) => {
        // No-op rollback: climbing_posts collection was intentionally removed
    }
)
