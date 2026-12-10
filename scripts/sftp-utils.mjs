import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import SftpClient from 'ssh2-sftp-client'

/**
 * Tokenizes a POSIX shell-quoted command line produced by phio's formatSftpCommand.
 * @param {string} line
 * @returns {string[]}
 */
export function tokenizeShellCommand(line) {
    const tokens = []
    let current = ''
    let inSingleQuote = false

    for (let i = 0; i < line.length; i++) {
        const ch = line[i]
        if (inSingleQuote) {
            if (ch === "'") {
                inSingleQuote = false
            } else {
                current += ch
            }
            continue
        }

        if (ch === "'") {
            inSingleQuote = true
        } else if (/\s/.test(ch)) {
            if (current.length > 0) {
                tokens.push(current)
                current = ''
            }
        } else {
            current += ch
        }
    }

    if (current.length > 0) {
        tokens.push(current)
    }
    return tokens
}

/**
 * Parses `npx phio sftp <instance> --print` output into SFTP connection details.
 * @param {string} commandLine
 * @returns {{ host: string, port: number, username: string, privateKeyPath: string, remoteDir: string }}
 */
export function parseSftpCommandLine(commandLine) {
    const tokens = tokenizeShellCommand(commandLine.trim())
    let privateKeyPath = ''
    let port = 2222
    let target = ''

    for (let i = 1; i < tokens.length; i++) {
        const token = tokens[i]
        if (token === '-i' && i + 1 < tokens.length) {
            privateKeyPath = tokens[++i]
        } else if (token === '-P' && i + 1 < tokens.length) {
            port = Number.parseInt(tokens[++i], 10)
        } else if (!token.startsWith('-')) {
            target = token
        }
    }

    if (!privateKeyPath || !target) {
        throw new Error(
            `Unable to parse SFTP connection from phio output: ${commandLine}`
        )
    }

    const targetMatch = target.match(/^(.+)@([^@:]+)(?::(.*))?$/)
    if (!targetMatch) {
        throw new Error(`Invalid SFTP target format: ${target}`)
    }

    return {
        username: targetMatch[1],
        host: targetMatch[2],
        remoteDir: (targetMatch[3] || '').replace(/\/+$/, ''),
        port,
        privateKeyPath,
    }
}

/**
 * Resolves SFTP connection credentials via `npx phio sftp <instanceName> --print`.
 * @param {string} instanceName
 * @param {string} rootDir
 */
export function getPhioSftpConfig(instanceName, rootDir) {
    const result = spawnSync('npx', ['phio', 'sftp', instanceName, '--print'], {
        cwd: rootDir,
        encoding: 'utf8',
    })

    if (result.error) {
        throw result.error
    }
    if (result.status !== 0) {
        if (result.stderr) process.stderr.write(result.stderr)
        if (result.stdout) process.stdout.write(result.stdout)
        throw new Error(
            `phio sftp --print exited with status ${result.status ?? 1}`
        )
    }

    const lines = result.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    const sftpLine = lines.find((l) => l.startsWith('sftp ')) || lines.at(-1)
    if (!sftpLine) {
        throw new Error('phio sftp --print did not output an sftp command')
    }

    const config = parseSftpCommandLine(sftpLine)
    const privateKey = fs.readFileSync(config.privateKeyPath, 'utf8')
    return { ...config, privateKey }
}

/**
 * Runs an async callback with a connected SFTP client and remote base directory.
 * @template T
 * @param {string} instanceName
 * @param {string} rootDir
 * @param {(sftp: SftpClient, remoteBase: string) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withSftpClient(instanceName, rootDir, fn) {
    const config = getPhioSftpConfig(instanceName, rootDir)
    const sftp = new SftpClient()
    await sftp.connect({
        host: config.host,
        port: config.port,
        username: config.username,
        privateKey: config.privateKey,
    })

    const remoteBase = config.remoteDir || '.'
    try {
        return await fn(sftp, remoteBase)
    } finally {
        await sftp.end()
    }
}
