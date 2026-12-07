#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const projectRoot = resolve(__dirname, '..')
const srcDir = join(projectRoot, 'src')

const collectTestFiles = (dir) => {
  const files = []

  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)

    if (stat.isDirectory()) {
      files.push(...collectTestFiles(fullPath))
    } else if (stat.isFile() && (entry.endsWith('.test.js') || entry.endsWith('.test.ts'))) {
      files.push(fullPath)
    }
  }

  return files
}

const testFiles = collectTestFiles(srcDir)

if (testFiles.length === 0) {
  console.error('No test files found in src/')
  process.exit(1)
}

const result = spawnSync(process.execPath, ['--test', ...testFiles], {
  cwd: projectRoot,
  stdio: 'inherit',
})

process.exit(result.status ?? 1)
