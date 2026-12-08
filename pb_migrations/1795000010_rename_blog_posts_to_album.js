/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const collection = app.findCollectionByNameOrId('blog_posts')
        if (collection) {
            collection.name = 'album'

            const content1Field = collection.fields.getByName('content1')
            if (content1Field) {
                content1Field.name = 'description'
            }

            const content2Field = collection.fields.getByName('content2')
            if (content2Field) {
                content2Field.name = 'content'
            }

            collection.indexes = (collection.indexes || [])
                .filter(
                    (idx) =>
                        !String(idx).includes(
                            'idx_blog_posts_displayed_date'
                        ) && !String(idx).includes('blog_posts')
                )
                .concat([
                    'CREATE INDEX `idx_album_displayed_date` ON `album` (`isDisplayed`, `manualPublishDate`, `created`)',
                ])

            app.save(collection)
        }

        try {
            const setting = app.findFirstRecordByFilter(
                'site_settings',
                'name = {:name}',
                { name: 'album_sort' }
            )
            if (setting) {
                setting.set(
                    'description',
                    'Sort order for albums: newest (most recent first, default), oldest, title_asc, title_desc, or sort_order (uses album.sortOrder)'
                )
                app.save(setting)
            }
        } catch (_) {}
    },
    (app) => {
        const collection = app.findCollectionByNameOrId('album')
        if (collection) {
            collection.name = 'blog_posts'

            const descField = collection.fields.getByName('description')
            if (descField) {
                descField.name = 'content1'
            }

            const contentField = collection.fields.getByName('content')
            if (contentField) {
                contentField.name = 'content2'
            }

            collection.indexes = (collection.indexes || [])
                .filter(
                    (idx) => !String(idx).includes('idx_album_displayed_date')
                )
                .concat([
                    'CREATE INDEX `idx_blog_posts_displayed_date` ON `blog_posts` (`isDisplayed`, `manualPublishDate`, `created`)',
                ])

            app.save(collection)
        }
    }
)
