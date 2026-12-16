#!/usr/bin/env node
/**
 * DSHM 专属插件目录门禁（离线、零依赖）。
 *
 * 校验 `plugins.json`（dshmarket 的附加目录文档）与 `policy.example.json`
 * （把它挂到现有 dshmarket 上的 policy 模板），把会以坏卡片、装不上或
 * 误导用户的形式进入市场的问题挡在合并前：
 *
 *   E1  顶层字段 / 分类表 / 计数 / 日期
 *   E2  必填字段、双语描述、版本号、日期格式
 *   E3  url 必须是规范的 GitHub 仓库地址（或 /tree/<ref>/<subpath> 子目录）
 *   E4  DSHM 端侧安装器只认 github: 形态：禁止 `git` 字段、`tarball`、
 *       `source` 等市场自用字段；`npm` 必须为 null（不走 npm 安装）
 *   E5  category 必须在顶层分类表内
 *   E6  install 显示命令里的目标必须等于市场实际推出的安装目标
 *       （`github:owner/repo[#path:/sub]`）
 *   E7  条目身份（仓库 + 子目录）与包名都不得重复
 *   E8  policy.example.json 语法正确、保留公共目录（publicCatalog 不为 false）、
 *       并指向本仓库的 plugins.json
 *
 * 用法：
 *   node scripts/validate-catalog.mjs            # 离线校验
 *   node scripts/validate-catalog.mjs --probe    # 额外向 GitHub 读取各仓库根
 *                                                # package.json，核对 name / version
 *                                                # / repository（需要网络）
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const ARGS = process.argv.slice(2)
const PROBE = ARGS.includes('--probe')
const POSITIONAL = ARGS.filter((arg) => !arg.startsWith('-'))
const CATALOG_PATH = resolve(POSITIONAL[0] ?? join(ROOT, 'plugins.json'))
const POLICY_PATH = join(ROOT, 'policy.example.json')
const REPO = 'sol5766/dshm-market'

const NPM_NAME_RE = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const INSTALL_RE = /^dsh plugin --profile [^\s]+ add (\S+)$/
const GITHUB_URL_RE = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\/tree\/[^/]+\/(.+))?$/
const CATEGORY_KEY_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const ALLOWED_TOP = new Set(['name', 'label', 'url', 'updated', 'count', 'categories', 'plugins'])
const ALLOWED_ENTRY = new Set([
  'name', 'owner', 'url', 'category', 'description', 'npm', 'version',
  'install', 'added', 'screenshots', 'icon', 'stars',
])
const FORBIDDEN_ENTRY = {
  git: '不得带 git 字段：DSHM 端侧安装器 parseGitHub() 不认标准化后的 git+https://…；安装目标由 GitHub 仓库 url 推出（github:owner/repo[#path:/sub]）',
  tarball: '不得带 tarball 字段：本目录只收录 GitHub 仓库源插件，tarball 仅适合 Release 资产且会绕过仓库源语义',
  source: '不得手写 source 字段：它由 dshmarket 合并目录后自行盖戳',
  offlineTarball: '不得手写 offlineTarball：它由市场读取本地离线包时生成',
  pinned: '不得手写 pinned：固定版本由管理员 policy.json 的 pins 决定',
  page: '不需要 page 字段：page 指向公共目录详情页，私有目录条目没有对应页面',
  repository: '请用 url（市场唯一识别的仓库地址），不要写 repository',
}

const errors = []
const warnings = []
let passed = 0

function ok(cond, message) {
  if (cond) {
    passed += 1
    return true
  }
  errors.push(message)
  return false
}
function warn(message) {
  warnings.push(message)
}
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== ''
}
function isLocalized(value, maxLength = 4000) {
  if (!isPlainObject(value)) return false
  for (const lang of ['zh', 'en']) {
    if (!nonEmptyString(value[lang])) return false
    if (value[lang].trim().length > maxLength) return false
  }
  return true
}
function isValidDate(text) {
  if (typeof text !== 'string' || !DATE_RE.test(text)) return false
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}
function isHttpsUrl(text) {
  if (!nonEmptyString(text)) return false
  try {
    const url = new URL(text.trim())
    return url.protocol === 'https:' && url.username === '' && url.password === ''
  } catch {
    return false
  }
}
function todayUtc() {
  return new Date().toISOString().slice(0, 10)
}
function parseGithubUrl(url) {
  if (typeof url !== 'string') return null
  const match = GITHUB_URL_RE.exec(url)
  if (match === null) return null
  const [, owner, repo, subpath] = match
  if (repo.endsWith('.git')) return null
  if (subpath !== undefined) {
    if (subpath.endsWith('/')) return null
    const segments = subpath.split('/')
    if (segments.some((seg) => seg === '' || seg === '.' || seg === '..' || !/^[A-Za-z0-9._-]+$/.test(seg))) return null
  }
  return { owner, repo, subpath: subpath ?? null }
}
function targetFor(parsed) {
  return parsed.subpath === null
    ? `github:${parsed.owner}/${parsed.repo}`
    : `github:${parsed.owner}/${parsed.repo}#path:/${parsed.subpath}`
}
function localizedProblem(label) {
  if (!isPlainObject(label)) return '必须是 {zh,en} 双语对象'
  for (const lang of ['zh', 'en']) {
    if (!nonEmptyString(label[lang])) return `缺少非空 ${lang} 文案`
  }
  return null
}

function validateCatalog() {
  if (!existsSync(CATALOG_PATH)) {
    errors.push(`找不到目录文件：${CATALOG_PATH}`)
    return null
  }
  let doc
  try {
    doc = JSON.parse(readFileSync(CATALOG_PATH, 'utf8'))
  } catch (error) {
    errors.push(`plugins.json 不是合法 JSON：${error?.message ?? error}`)
    return null
  }
  if (!ok(isPlainObject(doc), 'plugins.json 顶层必须是 JSON 对象')) return null

  for (const key of Object.keys(doc)) {
    ok(ALLOWED_TOP.has(key), `plugins.json 顶层出现未知字段 "${key}"`)
  }
  ok(nonEmptyString(doc.name), 'plugins.json 缺少字符串 name')
  if (typeof doc.name === 'string' && !CATEGORY_KEY_RE.test(doc.name)) {
    errors.push(`name "${doc.name}" 应只含小写字母、数字与连字符`)
  }
  const labelProblem = localizedProblem(doc.label)
  ok(labelProblem === null, `label 文案不合法：${labelProblem}`)
  ok(isHttpsUrl(doc.url), `url 必须是 https 地址：${JSON.stringify(doc.url)}`)

  const today = todayUtc()
  ok(isValidDate(doc.updated) && doc.updated <= today,
    `updated 必须是有效的 YYYY-MM-DD 且不晚于今天（${today}）：${JSON.stringify(doc.updated)}`)

  ok(Array.isArray(doc.plugins) && doc.plugins.length > 0, 'plugins 必须是非空数组')
  if (!Array.isArray(doc.plugins)) return null
  ok(Number.isInteger(doc.count) && doc.count === doc.plugins.length,
    `count 必须等于 plugins.length（期望 ${doc.plugins.length}，实际 ${JSON.stringify(doc.count)}）`)

  const categoryKeys = new Set()
  if (ok(isPlainObject(doc.categories), 'categories 必须是对象')) {
    ok(Object.keys(doc.categories).length > 0, 'categories 至少要声明一个分类')
    for (const [key, label] of Object.entries(doc.categories)) {
      ok(CATEGORY_KEY_RE.test(key), `分类键 "${key}" 应只含小写字母、数字与连字符`)
      const problem = localizedProblem(label)
      ok(problem === null, `分类 ${key} 文案不合法：${problem}`)
      categoryKeys.add(key)
    }
  }

  const usedCategories = new Set()
  const identitySeen = new Map()
  const nameSeen = new Map()
  let newestAdded = ''

  doc.plugins.forEach((entry, index) => {
    const where = `plugins[${index}]${nonEmptyString(entry?.name) ? ` (${entry.name})` : ''}`
    if (!ok(isPlainObject(entry), `${where} 必须是对象`)) return

    for (const key of Object.keys(entry)) {
      if (ALLOWED_ENTRY.has(key)) continue
      const hint = FORBIDDEN_ENTRY[key]
      errors.push(hint === undefined ? `${where} 出现未知字段 "${key}"` : `${where} ${hint}`)
    }

    // 必填字符串
    ok(nonEmptyString(entry.name), `${where} 缺少字符串 name`)
    if (nonEmptyString(entry.name)) {
      ok(NPM_NAME_RE.test(entry.name), `${where} name "${entry.name}" 不是合法的 npm 包名形态`)
    }
    ok(nonEmptyString(entry.version), `${where} 缺少 version`)
    if (nonEmptyString(entry.version)) {
      ok(SEMVER_RE.test(entry.version), `${where} version "${entry.version}" 不是 semver 形态`)
    }
    ok(nonEmptyString(entry.owner), `${where} 缺少字符串 owner`)
    const descProblem = isLocalized(entry.description) ? null : 'description 必须是含非空 zh / en 的双语对象（每条不超过 4000 字）'
    ok(descProblem === null, `${where} ${descProblem}`)

    // 日期
    ok(isValidDate(entry.added) && entry.added <= today,
      `${where} added 必须是有效且不晚于今天的 YYYY-MM-DD：${JSON.stringify(entry.added)}`)
    if (isValidDate(entry.added) && entry.added > newestAdded) newestAdded = entry.added

    // npm 必须为 null（DSHM 专属插件从 GitHub 仓库源安装）
    ok(entry.npm === null || entry.npm === undefined,
      `${where} npm 必须为 null：DSHM 专属插件不走 npm 注册表安装，市场会按 url 推出 github: 目标`)

    // url / owner
    const parsed = parseGithubUrl(entry.url)
    if (!ok(parsed !== null,
      `${where} url 必须是规范的 GitHub 仓库地址 https://github.com/<owner>/<repo>（可带 /tree/<ref>/<subpath>，不带 .git、尾斜杠、query、hash）：${JSON.stringify(entry.url)}`)) {
      return
    }
    ok(entry.owner === parsed.owner,
      `${where} owner（${JSON.stringify(entry.owner)}）必须等于 url 里的 owner（${parsed.owner}）`)

    // category
    const cats = Array.isArray(entry.category) ? entry.category : [entry.category]
    ok(cats.length > 0 && cats.every((cat) => typeof cat === 'string' && cat.trim() !== ''),
      `${where} category 必须是非空字符串或非空字符串数组`)
    for (const cat of cats) {
      if (typeof cat !== 'string' || cat.trim() === '') continue
      ok(categoryKeys.has(cat), `${where} category "${cat}" 不在顶层 categories 声明中`)
      usedCategories.add(cat)
    }

    // install 显示命令必须与市场实际推出的目标一致
    const expectedTarget = targetFor(parsed)
    if (ok(nonEmptyString(entry.install), `${where} 缺少字符串 install`)) {
      const match = INSTALL_RE.exec(entry.install.trim())
      if (match === null) {
        errors.push(`${where} install 必须形如 "dsh plugin --profile <profile> add <target>"：${JSON.stringify(entry.install)}`)
      } else {
        ok(match[1] === expectedTarget,
          `${where} install 目标（${match[1]}）必须等于市场按 url 推出的安装目标（${expectedTarget}）`)
      }
    }

    // 可选展示字段
    if (entry.stars !== undefined && entry.stars !== null) {
      ok(Number.isInteger(entry.stars) && entry.stars >= 0, `${where} stars 必须是非负整数或 null`)
    }
    if (entry.icon !== undefined && entry.icon !== null) {
      ok(isHttpsUrl(entry.icon), `${where} icon 必须是 https 地址`)
    }
    if (entry.screenshots !== undefined) {
      ok(Array.isArray(entry.screenshots)
        && entry.screenshots.length <= 6
        && entry.screenshots.every((shot) => isHttpsUrl(shot)),
      `${where} screenshots 必须是最多 6 个 https 地址的数组`)
    }

    // 去重
    if (nonEmptyString(entry.name)) {
      const key = entry.name.toLowerCase()
      if (nameSeen.has(key)) {
        errors.push(`${where} 包名与 plugins[${nameSeen.get(key)}] 重复：${entry.name}`)
      } else {
        nameSeen.set(key, index)
      }
    }
    const identity = targetFor(parsed).toLowerCase()
    if (identitySeen.has(identity)) {
      errors.push(`${where} 安装身份与 plugins[${identitySeen.get(identity)}] 重复：${identity}`)
    } else {
      identitySeen.set(identity, index)
    }
  })

  for (const key of categoryKeys) {
    if (!usedCategories.has(key)) warn(`分类 "${key}" 已声明但当前没有条目使用`)
  }
  if (isValidDate(doc.updated) && newestAdded !== '' && doc.updated < newestAdded) {
    errors.push(`updated（${doc.updated}）早于条目里最新的 added（${newestAdded}），请同步更新日期`)
  }
  return doc
}

function validatePolicy() {
  if (!existsSync(POLICY_PATH)) {
    errors.push('缺少 policy.example.json（挂载本目录到 dshmarket 的 policy 模板）')
    return
  }
  let doc
  try {
    doc = JSON.parse(readFileSync(POLICY_PATH, 'utf8'))
  } catch (error) {
    errors.push(`policy.example.json 不是合法 JSON：${error?.message ?? error}`)
    return
  }
  if (!ok(isPlainObject(doc), 'policy.example.json 顶层必须是 JSON 对象')) return
  ok(doc.publicCatalog !== false,
    'policy.example.json 不得把 publicCatalog 设为 false：本目录只做附加目录，不替代 dshmarket 的公共目录')
  if (!ok(Array.isArray(doc.catalogs) && doc.catalogs.length > 0, 'policy.example.json 缺少非空 catalogs 数组')) return

  let pointsHere = false
  doc.catalogs.forEach((catalog, index) => {
    const where = `policy.catalogs[${index}]`
    if (!ok(isPlainObject(catalog), `${where} 必须是对象`)) return
    ok(typeof catalog.id === 'string' && CATEGORY_KEY_RE.test(catalog.id),
      `${where} id 必须只含小写字母、数字与连字符：${JSON.stringify(catalog.id)}`)
    const problem = localizedProblem(catalog.label)
    ok(problem === null, `${where} label 文案不合法：${problem}`)
    const hasUrl = typeof catalog.url === 'string'
    const hasFile = typeof catalog.file === 'string'
    ok(hasUrl !== hasFile, `${where} 必须恰好给出 url 或 file 其中之一`)
    if (hasUrl) {
      ok(isHttpsUrl(catalog.url), `${where} url 必须是 https 地址`)
      if (catalog.url === `https://cdn.jsdelivr.net/gh/${REPO}@main/plugins.json`
        || catalog.url === `https://raw.githubusercontent.com/${REPO}/main/plugins.json`) {
        pointsHere = true
      }
    }
  })
  ok(pointsHere,
    `policy.example.json 至少要有一个 catalog.url 指向本仓库的 plugins.json（jsDelivr 或 raw.githubusercontent 的 @main/main 地址）`)
}

async function probeCatalog(doc) {
  for (const entry of doc.plugins) {
    const parsed = parseGithubUrl(entry.url)
    if (parsed === null || !nonEmptyString(entry.name)) continue
    const rawPath = parsed.subpath === null ? 'package.json' : `${parsed.subpath}/package.json`
    const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/HEAD/${rawPath}`
    try {
      const response = await fetch(rawUrl, {
        headers: { 'user-agent': 'dshm-market-catalog-validator' },
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const pkg = await response.json()
      ok(pkg?.name === entry.name,
        `[probe] ${entry.name} 与仓库 package.json 的 name（${JSON.stringify(pkg?.name)}）不一致：${rawUrl}`)
      ok(typeof pkg?.version === 'string' && pkg.version === entry.version,
        `[probe] ${entry.name} version（${entry.version}）与仓库 package.json 的 version（${JSON.stringify(pkg?.version)}）不一致：${rawUrl}`)
      const repoValue = typeof pkg?.repository === 'string' ? pkg.repository : pkg?.repository?.url
      if (nonEmptyString(repoValue)) {
        const match = /github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[\/?#]|$)/i.exec(repoValue)
        if (match !== null) {
          ok(match[1] === parsed.owner && match[2] === parsed.repo,
            `[probe] ${entry.name} 仓库地址（${repoValue}）与条目 url 不一致`)
        }
      }
      console.log(`PASS 探针 ${entry.name}: ${rawUrl} → ${pkg?.name}@${pkg?.version ?? '?'}`)
    } catch (error) {
      errors.push(`[probe] ${entry.name} 读取 ${rawUrl} 失败：${error?.message ?? error}`)
    }
  }
}

async function main() {
  const doc = validateCatalog()
  validatePolicy()
  if (PROBE && doc !== null) await probeCatalog(doc)

  if (errors.length > 0) {
    for (const warning of warnings) console.warn(`WARN ${warning}`)
    for (const error of errors) console.error(`FAIL ${error}`)
    console.error(`\nFAIL 目录校验未通过：${errors.length} 项错误（通过 ${passed} 项）`)
    process.exit(1)
  }
  for (const warning of warnings) console.warn(`WARN ${warning}`)
  console.log(`PASS 目录校验通过：${doc.plugins.length} 个插件，${Object.keys(doc.categories).length} 个分类，${passed} 项断言（${CATALOG_PATH}）`)
}

main().catch((error) => {
  console.error(`FAIL 校验器内部错误：${error?.stack ?? error}`)
  process.exit(1)
})
