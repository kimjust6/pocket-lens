import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { withSftpClient } from './sftp-utils.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')

const MANAGED_EXACT_TOP_LEVEL = new Set([
    'package.json',
    'bun.lock',
    'bun.lockb',
    'patches',
])

/**
 * Returns true if a top-level remote entry is managed by `phio deploy`.
 * Never returns true for `pb_data` or `.ftp-deploy-sync-state.json`.
 * @param {string} name
 * @returns {boolean}
 */
export function isManagedTopLevel(name) {
    if (!name || name === '.' || name === '..') return false
    if (name === 'pb_data') return false
    if (name.startsWith('pb_')) return true
    return MANAGED_EXACT_TOP_LEVEL.has(name)
}

// Returns true if a relative path (with forward slashes) is excluded from pruning.
// Matches the `-e` patterns in `npm run push`: pb_data, pb_migrations/*.db*, tests.
export function isExcludedPath(relPath) {
    const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '')
    if (normalized === 'pb_data' || normalized.startsWith('pb_data/')) {
        return true
    }
    if (normalized === 'tests' || normalized.startsWith('tests/')) {
        return true
    }
    if (/^pb_migrations\/[^/]+\.db/.test(normalized)) {
        return true
    }
    return false
}

async function pruneDirectory(sftp, remoteBase, relDir, localRoot) {
    const remoteDir = relDir ? `${remoteBase}/${relDir}` : remoteBase
    const entries = await sftp.list(remoteDir)
    let deletedCount = 0

    for (const entry of entries) {
        if (entry.name === '.' || entry.name === '..') continue

        const relPath = relDir ? `${relDir}/${entry.name}` : entry.name
        if (!relDir && !isManagedTopLevel(entry.name)) {
            continue
        }
        if (isExcludedPath(relPath)) {
            continue
        }

        const remotePath = `${remoteBase}/${relPath}`
        const localPath = path.join(localRoot, relPath)
        const isRemoteDir = entry.type === 'd'

        if (!fs.existsSync(localPath)) {
            if (isRemoteDir) {
                await sftp.rmdir(remotePath, true)
            } else {
                await sftp.delete(remotePath)
            }
            console.log(`[prune-remote] Deleted stale ${relPath}`)
            deletedCount++
            continue
        }

        const isLocalDir = fs.statSync(localPath).isDirectory()
        if (isRemoteDir && isLocalDir) {
            deletedCount += await pruneDirectory(
                sftp,
                remoteBase,
                relPath,
                localRoot
            )
        } else if (isRemoteDir && !isLocalDir) {
            await sftp.rmdir(remotePath, true)
            console.log(`[prune-remote] Deleted stale dir ${relPath}`)
            deletedCount++
        } else if (!isRemoteDir && isLocalDir) {
            await sftp.delete(remotePath)
            console.log(`[prune-remote] Deleted stale file ${relPath}`)
            deletedCount++
        }
    }

    return deletedCount
}

export async function pruneRemote(instanceName = 'lens', localRoot = rootDir) {
    await withSftpClient(instanceName, localRoot, async (sftp, remoteBase) => {
        const deletedCount = await pruneDirectory(
            sftp,
            remoteBase,
            '',
            localRoot
        )
        if (deletedCount > 0) {
            console.log(
                `[prune-remote] Removed ${deletedCount} stale item(s) from ${instanceName}.`
            )
        } else {
            console.log(
                `[prune-remote] No stale files found on ${instanceName}.`
            )
        }
    })
}

if (path.resolve(process.argv[1] || '') === __filename) {
    const instanceName = process.argv[2] || 'lens'
    await pruneRemote(instanceName)
}
