/** Cross-repository regression using the actual Cordis lifecycle and synthetic provider responses. */
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { createQuotaRegistry } from '../lib/quota.js'
import { createAccountService } from '../lib/accounts.js'
import { installCodexQuota } from '../../dsh-codex/src/usage-quota.ts'
import { installGoQuota } from '../../dsh-opencode-go/src/host/usage-quota.ts'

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
      return { source: 'private-source', rolling: sample(ref === 'SECOND' ? 55 : 18), weekly: sample(40), monthly: sample(7) }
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
