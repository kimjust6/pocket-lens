/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const collection = app.findCollectionByNameOrId('blog_posts')
        if (!collection) return

        const isDeletedField = collection.fields.getByName('isDeleted')
        if (isDeletedField) {
            isDeletedField.name = 'isDisplayed'
        } else if (!collection.fields.getByName('isDisplayed')) {
            collection.fields.add(
                new Field({
                    name: 'isDisplayed',
                    type: 'bool',
                })
            )
        }

        collection.indexes = (collection.indexes || [])
            .filter(
                (idx) => !String(idx).includes('idx_blog_posts_deleted_date')
            )
            .concat([
                'CREATE INDEX `idx_blog_posts_displayed_date` ON `blog_posts` (`isDisplayed`, `manualPublishDate`, `created`)',
            ])

        app.save(collection)

        app.db()
            .newQuery(
                'UPDATE blog_posts SET isDisplayed = CASE WHEN isDisplayed = 0 OR isDisplayed IS NULL THEN 1 ELSE 0 END'
            )
            .execute()
    },
    (app) => {
        const collection = app.findCollectionByNameOrId('blog_posts')
        if (!collection) return

        app.db()
            .newQuery(
                'UPDATE blog_posts SET isDisplayed = CASE WHEN isDisplayed = 0 OR isDisplayed IS NULL THEN 1 ELSE 0 END'
            )
            .execute()

        const isDisplayedField = collection.fields.getByName('isDisplayed')
        if (isDisplayedField) {
            isDisplayedField.name = 'isDeleted'
        }

        collection.indexes = (collection.indexes || [])
            .filter(
                (idx) => !String(idx).includes('idx_blog_posts_displayed_date')
            )
            .concat([
                'CREATE INDEX `idx_blog_posts_deleted_date` ON `blog_posts` (`isDeleted`, `manualPublishDate`, `created`)',
            ])

        app.save(collection)
    }
)
