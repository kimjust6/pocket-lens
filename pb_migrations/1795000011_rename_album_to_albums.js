/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const collection = app.findCollectionByNameOrId('album')
        if (collection) {
            collection.name = 'albums'

            collection.indexes = (collection.indexes || [])
                .filter(
                    (idx) =>
                        !String(idx).includes('idx_album_displayed_date') &&
                        !String(idx).includes('`album`')
                )
                .concat([
                    'CREATE INDEX `idx_albums_displayed_date` ON `albums` (`isDisplayed`, `manualPublishDate`, `created`)',
                ])

            app.save(collection)
        }
    },
    (app) => {
        const collection = app.findCollectionByNameOrId('albums')
        if (collection) {
            collection.name = 'album'

            collection.indexes = (collection.indexes || [])
                .filter(
                    (idx) => !String(idx).includes('idx_albums_displayed_date')
                )
                .concat([
                    'CREATE INDEX `idx_album_displayed_date` ON `album` (`isDisplayed`, `manualPublishDate`, `created`)',
                ])

            app.save(collection)
        }
    }
)
