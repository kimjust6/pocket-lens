import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
    parseSftpCommandLine,
    tokenizeShellCommand,
} from '../scripts/sftp-utils.mjs'
import { isExcludedPath, isManagedTopLevel } from '../scripts/prune-remote.mjs'

describe('sftp-utils', () => {
    it('tokenizes single-quoted shell arguments', () => {
        const tokens = tokenizeShellCommand(
            "sftp -i '/home/my user/.config/phio/phio_deploy_ed25519' -P 2222 user@example.com@ftp.pockethost.io:lens/"
        )
        assert.deepEqual(tokens, [
            'sftp',
            '-i',
            '/home/my user/.config/phio/phio_deploy_ed25519',
            '-P',
            '2222',
            'user@example.com@ftp.pockethost.io:lens/',
        ])
    })

    it('parses phio sftp --print output with email username', () => {
        const parsed = parseSftpCommandLine(
            'sftp -i /home/mlt/.config/phio/phio_deploy_ed25519 -P 2222 frank@example.com@ftp.pockethost.io:lens/'
        )
        assert.deepEqual(parsed, {
            username: 'frank@example.com',
            host: 'ftp.pockethost.io',
            remoteDir: 'lens',
            port: 2222,
            privateKeyPath: '/home/mlt/.config/phio/phio_deploy_ed25519',
        })
    })
})

describe('prune-remote guards', () => {
    it('identifies managed top-level entries and protects pb_data and sync state', () => {
        assert.equal(isManagedTopLevel('pb_hooks'), true)
        assert.equal(isManagedTopLevel('pb_public'), true)
        assert.equal(isManagedTopLevel('pb_migrations'), true)
        assert.equal(isManagedTopLevel('patches'), true)
        assert.equal(isManagedTopLevel('package.json'), true)

        assert.equal(isManagedTopLevel('pb_data'), false)
        assert.equal(isManagedTopLevel('.ftp-deploy-sync-state.json'), false)
        assert.equal(isManagedTopLevel('node_modules'), false)
        assert.equal(isManagedTopLevel('pocketbase'), false)
        assert.equal(isManagedTopLevel('.env'), false)
    })

    it('excludes pb_data, pb_migrations/*.db*, and tests/**/* from pruning', () => {
        assert.equal(isExcludedPath('pb_data'), true)
        assert.equal(isExcludedPath('pb_data/data.db'), true)
        assert.equal(isExcludedPath('pb_migrations/123.db'), true)
        assert.equal(isExcludedPath('pb_migrations/123.db-wal'), true)
        assert.equal(isExcludedPath('tests/utils.test.js'), true)

        assert.equal(isExcludedPath('pb_migrations/123_init.js'), false)
        assert.equal(isExcludedPath('pb_hooks/pages/old.ejs'), false)
        assert.equal(isExcludedPath('pb_public/js/old.js'), false)
    })
})
