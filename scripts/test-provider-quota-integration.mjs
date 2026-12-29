/** Cross-repository regression using the actual Cordis lifecycle and synthetic provider responses. */
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { createQuotaRegistry } from '../lib/quota.js'
import { createAccountService } from '../lib/accounts.js'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, rename, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

// The checkout is explicit. Never execute code from an arbitrary adjacent directory.
const workspace = process.argv[2]
async function provider(name, entry) {
  const directory = resolve(workspace, name)
  const pkg = JSON.parse(readFileSync(resolve(directory,'package.json')))
  assert.equal(pkg.name, name)
  console.log('Testing', name, pkg.version)
  return import(pathToFileURL(resolve(directory,entry)))
}
const require = createRequire(import.meta.url)
let client
runInNewContext(readFileSync(new URL('../lib/client.js',import.meta.url),'utf8'), {
  window:{__ModuleLoader__:{load(entry){client=entry.factory(id=>id.includes('primitives')?{}:require(id))}}}
})
// A standalone checkout exercises the registry-to-browser boundary using
// projected data only. An explicit workspace adds the real producer checks.
const fixtureRegistry = createQuotaRegistry()
fixtureRegistry.register({
  id: 'dsh-opencode-go', displayName:'Demo Go', protocolVersion:1,
  providerRoutes:['dsh-opencode-go'], revision:()=> 'demo',
  async read(){return {observedAt:Date.now(), accounts:[
    {id:'go-1',status:'ok',windows:[
      {id:'primary',windowSeconds:18000,usedPercent:73},
      {id:'weekly',windowSeconds:604800,usedPercent:35},
      {id:'monthly',usedPercent:10},
    ]},
    {id:'go-2',status:'ok',windows:[
      {id:'primary',windowSeconds:18000,usedPercent:14},
      {id:'weekly',windowSeconds:604800,usedPercent:21},
      {id:'monthly',usedPercent:100},
    ]},
  ]}}
})
try {
  const service = createAccountService({
    getProviders: async () => [{id:'dsh-opencode-go'}],
    config: {monitors:{}},
    deps: {includeLegacyProviders:false, usageQuota:()=>fixtureRegistry},
  })
  const projected = await service.get('dsh-opencode-go')
  assert.equal(client.badgeAccountValue(projected).value, 0)
  assert.deepEqual(Array.from(client.quotaRingWindows(projected), w => w.remainingPercent), [27,65,0])
  console.log('PASS: standalone quota registry to browser ring projection')
} finally { fixtureRegistry.dispose() }

if (!workspace) {
  console.log('For real producer checks, run pnpm check:providers <trusted-workspace>')
} else await checkProviders()

async function checkProviders() {
  const { installCodexQuota, codexQuotaSource } = await provider('dsh-codex', 'src/usage-quota.ts')
  const { installGoQuota } = await provider('dsh-opencode-go', 'src/host/usage-quota.ts')
  let limited = false
  const ctx = new Context()
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve)) }
  const reset = 1900000000000
  const sample = percent => ({ status: 'ok', percent, resetsAt: new Date(reset).toISOString() })
  const config = {
    enabled: true, accountMode: 'smart', apiKeyEnv: 'PRIVATE_KEY', baseURL: 'https://private.example',
    accounts: [
      { id: 'private-id', name: 'private@email', apiKeyEnv: 'PRIVATE_KEY' },
      { id: 'second', name: 'backup', apiKeyEnv: 'SECOND' },
      { id: 'disabled', name: 'disabled', apiKeyEnv: 'DISABLED', enabled: false },
    ],
  }
  const requests = []
  const codex = {
    quotaRevision: 1, quotaObservedAt: Date.now(),
    authStatus: async () => ({ authenticated: true }),
    usage: async signal => {
      signal.throwIfAborted()
      return {
        credits: { balance: '3.75' },
        rateLimits: [{ id: 'codex', name: 'private@email', windows: [
          { remainingPercent: 88, windowSeconds: 18000, resetAt: reset / 1000 },
          { remainingPercent: 67.5, windowSeconds: 604800 },
        ] }],
      }
    },
  }
  try {
    const owners = ctx.plugin(child => {
      installGoQuota(child, () => config)
      installCodexQuota(child, codex)
    })
    await settle()
    assert.equal(ctx.get('usageQuota'), undefined)
    const registry = createQuotaRegistry()
    const host = ctx.plugin(child => {
      child.provide('opencodeGoUsage', { async readQuota(ref, signal) {
        requests.push(ref)
        signal.throwIfAborted()
        return { source: 'private-source', rolling: sample(ref === 'SECOND' ? 55 : 18), weekly: sample(40), monthly: limited ? { ...sample(60), status:'rate-limited' } : sample(7) }
      } })
      child.provide('usageQuota', registry)
    })
    await settle()
    assert.deepEqual(registry.list().map(s => s.id).sort(), ['dsh-opencode-go', 'openai-codex'])
    const stats = createAccountService({
      credentials: { resolve: async () => { throw Error('Usage must not read provider secrets') } },
      getProviders: async () => [{ id: 'openai-codex' }, { id: 'dsh-opencode-go' }],
      config: { monitors: {} }, deps: { includeLegacyProviders: false, usageQuota: () => registry },
    })
    const go = await stats.get('dsh-opencode-go')
    const ai = await stats.get('openai-codex')
    assert.equal(go.provenance, 'plugin')
    assert.equal(ai.provenance, 'plugin')
    assert.equal(go.status, 'ok')
    assert.equal(ai.status, 'ok')
    assert.deepEqual(requests, ['PRIVATE_KEY','SECOND'])
    assert.deepEqual(go.windows.map(w => w.remainingPercent), [82,60,93,45,60,93])
    assert.deepEqual(go.windows.slice(0,3).map(w => w.kind), ['session','weekly','monthly'])
    assert.deepEqual(ai.windows.map(w => w.remainingPercent), [88,67.5])
    assert.equal(ai.balance.remaining, 3.75)
    for (const account of [go, ai]) {
      assert.equal(account.windows[0].resetsAt, new Date(reset).toISOString())
      assert.doesNotMatch(JSON.stringify(account), /private|\bSECOND\b|\bDISABLED\b/i)
    }
    limited = true
    const blocked = await stats.get('dsh-opencode-go', {force:true})
    assert.equal(client.badgeAccountValue(blocked).value, 0)
    assert.deepEqual(Array.from(client.quotaRingWindows(blocked), w => w.remainingPercent), [45,60,0])
    limited = false
    const restored = await stats.get('dsh-opencode-go', {force:true})
    assert.deepEqual(Array.from(client.quotaRingWindows(restored), w => w.remainingPercent), [45,60,93])
    const before = registry.list().find(s => s.id === 'dsh-opencode-go')
    ctx.emit('credentials/reference-updated', 'PRIVATE_KEY')
    await assert.rejects(registry.read(before.id,before.revision), /binding changed/)
    config.accountMode = 'single'
    config.singleAccountId = 'second'
    assert.deepEqual((await stats.get('dsh-opencode-go')).windows.map(w => w.remainingPercent),[45,60,93])
    codex.quotaRevision++
    codex.authStatus = async () => ({authenticated:false})
    assert.equal((await stats.get('openai-codex')).status,'not-configured')
    await owners.dispose()
    await settle()
    assert.equal(registry.list().length, 0)
    await host.dispose()
    console.log('PASS: optional Cordis registration, both routes, account selection, credits, revocation and teardown')
  } finally {
    await ctx.fiber.dispose()
  }

  // Exercise the actual owner's file revision with Usage's background refresh disabled.
  const { OpenAICodexService } = await provider('dsh-codex', 'lib/index.js')
  const dir = await mkdtemp(resolve(tmpdir(), 'quota-consumer-'))
  const credentialFile = resolve(dir, 'fixture.json')
  const publish = async accountId => {
    await writeFile(credentialFile+'.new', JSON.stringify({
      version:1, credential:{type:'oauth', accountId, access:'fixture-'+accountId, expires:Date.now()+3600000},
    }), {mode:0o600})
    await rename(credentialFile+'.new', credentialFile)
  }
  const service = new OpenAICodexService({
    credentialFile, credentialRefresh:'external', modelCatalog:[], proxyMode:'off', proxyUrl:'',
    shareImagegenWithOtherModels:false, imageGenerationModel:'gpt-image-2', reasoningSummary:'auto',
    useNativeCompaction:false, contextWindow:null, fastModeDefault:false,
  })
  const registry = createQuotaRegistry()
  try {
    const started = Promise.withResolvers()
    const resume = Promise.withResolvers()
    service.proxy.fetch = async (_url, options) => {
      const account = options.headers['chatgpt-account-id']
      if (account === 'late') { started.resolve(); await resume.promise }
      return Response.json({rate_limit:{primary_window:{
        used_percent:account === 'first' ? 17 : 74, limit_window_seconds:18000,
      }}})
    }
    registry.register(codexQuotaSource(service))
    const stats = createAccountService({
      getProviders: async () => [{id:'openai-codex'}],
      config: {monitors:{}, refresh:{enabled:false}},
      deps: { includeLegacyProviders:false, usageQuota:()=>registry },
    })
    const current = () => stats.get('openai-codex')
    await publish('first')
    assert.equal((await current()).windows[0].remainingPercent, 83)
    await publish('second')
    assert.equal((await current()).windows[0].remainingPercent, 26)
    await rm(credentialFile)
    assert.equal((await current()).status, 'not-configured')
    await publish('late')
    const pending = current()
    await started.promise
    await publish('first')
    assert.equal((await current()).windows[0].remainingPercent, 83)
    resume.resolve()
    assert.notEqual((await pending).status, 'ok')
    assert.equal((await current()).windows[0].remainingPercent, 83)
    console.log('PASS: external credential switch, logout and stale response isolation')
  } finally {
    registry.dispose()
    await service.dispose()
    await rm(dir,{recursive:true,force:true})
  }
}
