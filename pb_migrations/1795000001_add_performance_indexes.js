migrate(
    (app) => {
        try {
            const blogPosts = app.findCollectionByNameOrId('blog_posts')
            if (blogPosts) {
                blogPosts.indexes = [
                    'CREATE INDEX `idx_blog_posts_deleted_date` ON `blog_posts` (`isDeleted`, `manualPublishDate`, `created`)',
                    'CREATE INDEX `idx_blog_posts_tags` ON `blog_posts` (`tags`)',
                ]
                app.save(blogPosts)
            }

            const climbingPosts = app.findCollectionByNameOrId('climbing_posts')
            if (climbingPosts) {
                climbingPosts.indexes = [
                    'CREATE INDEX `idx_climbing_posts_deleted_date` ON `climbing_posts` (`isDeleted`, `date`, `created`)',
                    'CREATE INDEX `idx_climbing_posts_type` ON `climbing_posts` (`climbType`)',
                ]
                app.save(climbingPosts)
            }

            console.log('[MIGRATION] Successfully created performance indexes')
        } catch (e) {
            console.log('[MIGRATION] Error creating performance indexes:', e)
        }
    },
    (app) => {
        try {
            const collections = ['blog_posts', 'climbing_posts']
            collections.forEach((name) => {
                const col = app.findCollectionByNameOrId(name)
                if (col) {
                    col.indexes = []
                    app.save(col)
                }
            })
        } catch (_) {}
    }
)
