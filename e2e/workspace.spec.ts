import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
test('dashboard, navigation and accessibility', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sortition overview' })).toBeVisible()
  await expect(page.getByText('Recent rounds')).toBeVisible()
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(results.violations).toEqual([])
  await page.getByRole('link', { name: 'Rounds', exact: true }).click()
  await page.getByPlaceholder('Search rounds').fill('Community')
  await expect(
    page.getByRole('link', { name: 'Community Advisory Panel', exact: true }),
  ).toBeVisible()
})
test('mobile navigation and theme', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Network settings' })).toBeVisible()
  await page.getByLabel('Appearance').selectOption('light')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})
test('offline verification rejects tampering', async ({ page }) => {
  await page.goto('/verify')
  const valid = await import('../fixtures/proofs/valid.json', { with: { type: 'json' } })
  const corrupt = await import('../fixtures/proofs/corrupt.json', { with: { type: 'json' } })
  await page
    .getByRole('textbox', { name: 'Proof JSON', exact: true })
    .fill(JSON.stringify(valid.default))
  await page.getByRole('button', { name: 'Verify locally' }).click()
  await expect(page.getByRole('status')).toContainText('Mathematically consistent')
  await page
    .getByRole('textbox', { name: 'Proof JSON', exact: true })
    .fill(JSON.stringify(corrupt.default))
  await page.getByRole('button', { name: 'Verify locally' }).click()
  await expect(page.getByRole('status')).toContainText('Invalid')
})

test('wallet network can be switched', async ({ page }) => {
  await page.addInitScript(() => {
    let chain = '0x1'
    const w = window as unknown as { ethereum: unknown }
    w.ethereum = {
      request: async ({ method, params }: { method: string; params?: { chainId: string }[] }) => {
        if (method === 'eth_requestAccounts' || method === 'eth_accounts')
          return ['0x0000000000000000000000000000000000000001']
        if (method === 'eth_chainId') return chain
        if (method === 'wallet_switchEthereumChain') {
          chain = params![0].chainId
          return null
        }
        throw Error('Unsupported test wallet method')
      },
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Connect wallet' }).click()
  await page.getByRole('button', { name: 'Injected wallet 1' }).click()
  await expect(
    page.getByText('Wallet is on a different network. Switch before submitting.'),
  ).toBeVisible()
  await page.getByRole('button', { name: /0x000000/ }).click()
  await page.getByRole('button', { name: 'Switch to Local Anvil' }).click()
  await expect(page.getByText('Network switched. Reconnect if requested.')).toBeVisible()
})

test('failed round stays visible and keyboard navigation works', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Rounds', exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.getByPlaceholder('Search rounds').fill('Open Source Maintainer Committee')
  await page.getByRole('link', { name: 'Open Source Maintainer Committee', exact: true }).click()
  await expect(page.getByText('Failed: reveal threshold was not met.')).toBeVisible()
})

test('unavailable RPC is reported', async ({ page }) => {
  const port = process.env.E2E_RPC_PORT ?? '28546'
  await page.route('http://127.0.0.1:' + port + '/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert').first()).toBeVisible()
})

import { readFileSync } from 'node:fs'
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Hex,
} from 'viem'
import { registryAbi } from '../packages/protocol/src/abi'
import { commitment, type Config } from '../packages/protocol/src/index'
test('real Anvil round through browser wallet and proof', async ({ page }) => {
  const rpc = 'http://127.0.0.1:' + (process.env.E2E_RPC_PORT ?? '28546')
  const publicRequests: string[] = []
  await page.route(rpc + '/**', async (route) => {
    publicRequests.push(route.request().postData() ?? '')
    await route.continue()
  })
  const chain = defineChain({
    id: 31337,
    name: 'Anvil',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  })
  const client = createPublicClient({ chain, transport: http(rpc) })
  const wallet = createWalletClient({ chain, transport: http(rpc) })
  const accounts = await wallet.getAddresses()
  const contract = JSON.parse(readFileSync('deployments/local/registry.json', 'utf8'))
    .address as Address
  const rpcCall = async (method: string, params: unknown[] = []) => {
    const res = await fetch(rpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    const j = (await res.json()) as { result: unknown; error?: { message: string } }
    if (j.error) throw Error(j.error.message)
    return j.result
  }
  await page.exposeFunction(
    'testWalletRequest',
    async (req: { method: string; params?: unknown[] }) =>
      rpcCall(req.method === 'eth_requestAccounts' ? 'eth_accounts' : req.method, req.params),
  )
  await page.addInitScript(() => {
    const w = window as unknown as {
      ethereum: unknown
      testWalletRequest: (r: unknown) => Promise<unknown>
    }
    w.ethereum = { request: (r: unknown) => w.testWalletRequest(r) }
  })
  const connect = async () => {
    await page.getByRole('button', { name: 'Connect wallet' }).click()
    await page.getByRole('button', { name: 'Injected wallet 1' }).click()
    await expect(
      page.getByRole('button', { name: new RegExp('^' + accounts[0].slice(0, 8), 'i') }),
    ).toBeVisible()
  }
  await page.goto('/')
  await connect()
  await page.getByRole('link', { name: 'Create round' }).click()
  await page.getByLabel('Round name').fill('Browser test round')
  await page.getByLabel('Purpose').fill('Local test')
  await page.getByLabel('Candidate addresses').fill(accounts.slice(0, 3).join('\n'))
  await page.getByLabel('I understand the fairness limitations').check()
  const old = await client.readContract({
    address: contract,
    abi: registryAbi,
    functionName: 'getRoundCount',
  })
  await page.getByRole('button', { name: 'Review and submit transaction' }).click()
  await expect(
    page.getByText('Round created. Open the rounds explorer to inspect it.'),
  ).toBeVisible()
  const id = old + 1n
  const base = '/rounds/31337-' + contract + '-' + id
  await page.goto(base + '/commit')
  await connect()
  await page.getByRole('button', { name: 'Generate private secret' }).click()
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export private recovery file' }).click()
  const file = await downloadEvent
  const recovery = JSON.parse(readFileSync((await file.path())!, 'utf8')) as { secret: Hex }
  await page.getByLabel('I saved my secret securely').check()
  await page.getByRole('button', { name: 'Simulate and submit' }).click()
  await expect(page.getByText('Transaction confirmed.', { exact: true })).toBeVisible()
  const r = await client.readContract({
    address: contract,
    abi: registryAbi,
    functionName: 'getRound',
    args: [id],
  })
  const cfg = { chainId: '31337', contract, roundId: String(id) } as Config
  const secret = ('0x' + '11'.repeat(32)) as Hex
  const tx = await wallet.writeContract({
    account: accounts[1],
    address: contract,
    abi: registryAbi,
    functionName: 'commit',
    args: [id, commitment(cfg, r.configHash, accounts[1], secret)],
  })
  await client.waitForTransactionReceipt({ hash: tx })
  await rpcCall('evm_setNextBlockTimestamp', [Number(r.commitDeadline)])
  await rpcCall('evm_mine')
  await page.goto(base + '/reveal')
  await connect()
  await page.getByLabel('Import private recovery file').setInputFiles({
    name: 'PRIVATE-recovery.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        chainId: '31337',
        contract,
        roundId: String(id),
        participant: accounts[0],
        secret: recovery.secret,
      }),
    ),
  })
  await page.getByLabel('I understand the wallet will broadcast my secret publicly').check()
  await page.getByRole('button', { name: 'Simulate and submit' }).click()
  await expect(page.getByText('Transaction confirmed.', { exact: true })).toBeVisible()
  expect(publicRequests.some((body) => body.includes(recovery.secret.slice(2)))).toBe(false)
  const reveal = await wallet.writeContract({
    account: accounts[1],
    address: contract,
    abi: registryAbi,
    functionName: 'reveal',
    args: [id, secret],
  })
  await client.waitForTransactionReceipt({ hash: reveal })
  await rpcCall('evm_setNextBlockTimestamp', [Number(r.revealDeadline)])
  await rpcCall('evm_mine')
  await page.goto(base)
  await connect()
  await page.getByRole('button', { name: 'Finalize' }).click()
  await expect(page.getByText('Finalized. Refresh to view result.')).toBeVisible()
  await page.goto(base + '/proof')
  await expect(page.getByText('Mathematically consistent', { exact: true })).toBeVisible()
  const proofDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  const exported = await proofDownload
  const proofText = readFileSync((await exported.path())!, 'utf8')
  expect(JSON.parse(proofText).transactions.length).toBeGreaterThan(0)
  await page.getByRole('link', { name: 'Verify proof', exact: true }).click()
  await page.getByRole('textbox', { name: 'Proof JSON', exact: true }).fill(proofText)
  await page.getByRole('button', { name: 'Verify locally' }).click()
  await page.getByRole('button', { name: 'Verify against Local Anvil' }).click()
  await expect(page.getByRole('status')).toContainText('Awaiting confirmation')
})
