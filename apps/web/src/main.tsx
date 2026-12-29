import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  HashRouter,
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import {
  decodeEventLog,
  isAddress,
  keccak256,
  stringToHex,
  type Address,
  type EIP1193Provider,
  type Hex,
} from 'viem'
import { registryAbi } from '../../../packages/protocol/src/abi'
import {
  commitment,
  configHash,
  entropy as protocolEntropy,
  select as protocolSelect,
  randomSecret,
  type Config,
} from '../../../packages/protocol/src/index'
import { proofSchema, verifyProof, type Proof } from '../../../packages/protocol/src/verify'
import {
  clientFor,
  exportChainProof,
  loadRound,
  networks,
  verifyChain,
  walletFor,
  type Network as Net,
  type Recovery,
} from './chain'
import { Button } from './components/ui/button'
import { fixtures, type DisplayRound } from './fixtures'
import './style.css'

const ParticipationTrend = React.lazy(() => import('./components/ParticipationTrend'))

const labels = ['Commit', 'Reveal', 'Awaiting finalization', 'Finalized', 'Failed']
const short = (s: string) => s.slice(0, 8) + '…' + s.slice(-4)
const download = (name: string, obj: unknown) => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}
type Injected = EIP1193Provider & { request: EIP1193Provider['request']; name?: string }
type ProviderWindow = Window & { ethereum?: Injected & { providers?: Injected[] } }
const demo = fixtures()
const nav = [
  ['Overview', '/', LayoutDashboard],
  ['Rounds', '/rounds', Layers],
  ['Verify proof', '/verify', FileCheck],
  ['Methodology', '/methodology', BookOpen],
  ['Security', '/security', ShieldCheck],
  ['Settings', '/settings', Settings],
] as const
function Badge({ phase }: { phase: number }) {
  return (
    <span className={'badge p' + phase}>
      <i />
      {labels[phase]}
    </span>
  )
}
function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 40 40" aria-hidden>
        <path d="M20 3 36 12v16L20 37 4 28V12Z" fill="none" stroke="currentColor" strokeWidth="2" />
        <path
          d="m4 12 16 9 16-9M20 21v16M12 8l16 9v15M12 32V17l16-9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <circle cx="20" cy="21" r="3" fill="currentColor" />
      </svg>
      <div>
        Sortition<span>VERIFIABLE WORKSPACE</span>
      </div>
    </div>
  )
}
function App() {
  const loc = useLocation(),
    [menu, setMenu] = useState(false),
    [collapsed, setCollapsed] = useState(false),
    [net, setNet] = useState(networks[0]),
    [contract, setContract] = useState<Address | undefined>(
      import.meta.env.VITE_LOCAL_REGISTRY as Address | undefined,
    ),
    [live, setLive] = useState(!!import.meta.env.VITE_LOCAL_REGISTRY)
  const [deployments, setDeployments] = useState<Record<number, { net: Net; contract: Address }>>(
    () =>
      import.meta.env.VITE_LOCAL_REGISTRY
        ? {
            [networks[0].id]: {
              net: networks[0],
              contract: import.meta.env.VITE_LOCAL_REGISTRY as Address,
            },
          }
        : {},
  )
  const configure = (network: Net, address: Address) => {
    setDeployments((old) => ({ ...old, [network.id]: { net: network, contract: address } }))
    setNet(network)
    setContract(address)
    setLive(true)
    setPage(0)
  }
  const selectDeployment = (id: number) => {
    const deployment = deployments[id]
    if (deployment) configure(deployment.net, deployment.contract)
  }
  const [account, setAccount] = useState<Address>(),
    [provider, setProvider] = useState<Injected>(),
    [notice, setNotice] = useState(''),
    [theme, setTheme] = useState('dark'),
    [walletOpen, setWalletOpen] = useState(false)
  const injected = (window as ProviderWindow).ethereum
  const providers = injected?.providers ?? (injected ? [injected] : [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  useEffect(() => {
    if (!provider) return
    const p = provider as unknown as {
      on?: (e: string, f: () => void) => void
      removeListener?: (e: string, f: () => void) => void
    }
    const reset = () => {
      setAccount(undefined)
      setProvider(undefined)
    }
    p.on?.('accountsChanged', reset)
    p.on?.('chainChanged', reset)
    return () => {
      p.removeListener?.('accountsChanged', reset)
      p.removeListener?.('chainChanged', reset)
    }
  }, [provider])
  const connect = async (p: Injected) => {
    try {
      const w = walletFor(p)
      const [a] = await w.requestAddresses()
      setAccount(a)
      setProvider(p)
      setWalletOpen(false)
      const id = await w.getChainId()
      if (id !== net.id) setNotice('Wallet is on a different network. Switch before submitting.')
    } catch (e) {
      setNotice(String(e))
    }
  }
  const switchNet = async () => {
    try {
      if (!provider) throw Error('Connect a wallet first')
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x' + net.id.toString(16) }],
      })
      setNotice('Network switched. Reconnect if requested.')
    } catch (e) {
      setNotice(String(e))
    }
  }
  const query = useQuery({
    queryKey: ['registry', net.id, net.rpc, contract],
    enabled: live && !!contract,
    refetchInterval: 15000,
    queryFn: async () => {
      const c = clientFor(net)
      if ((await c.getChainId()) !== net.id) throw Error('RPC chain mismatch')
      return await c.readContract({
        address: contract!,
        abi: registryAbi,
        functionName: 'getRoundCount',
      })
    },
  })
  const count = query.data ?? 0n
  const [page, setPage] = useState(0)
  const summary = (id: bigint) =>
    qc.fetchQuery({
      queryKey: ['round-summary', net.id, net.rpc, contract, String(id)],
      staleTime: 20000,
      queryFn: async () => fromChain(await loadRound(net, contract!, id, undefined, true)),
    })
  const roundsQ = useQuery({
    queryKey: ['rounds', net.id, net.rpc, contract, String(count), page],
    enabled: live && !!contract && count > 0n,
    refetchInterval: 15000,
    queryFn: async () => {
      const ids = Array.from(
        {
          length: Number(
            count > BigInt(page * 12)
              ? count - BigInt(page * 12) > 12n
                ? 12n
                : count - BigInt(page * 12)
              : 0n,
          ),
        },
        (_, i) => count - BigInt(page * 12 + i),
      )
      return Promise.all(ids.map(summary))
    },
  })
  const index = useQuery({
    queryKey: ['round-index', net.id, net.rpc, contract, String(count)],
    enabled:
      live && !!contract && count > 0n && (loc.pathname === '/' || loc.pathname === '/rounds'),
    refetchInterval: 30000,
    queryFn: async ({ signal }) => {
      const result: DisplayRound[] = []
      // Limit concurrent reads while building the registry index.
      for (let end = count; end > 0n; end -= 12n) {
        if (signal.aborted) throw Error('Registry scan cancelled')
        const size = Number(end > 12n ? 12n : end)
        result.push(
          ...(await Promise.all(Array.from({ length: size }, (_, i) => summary(end - BigInt(i))))),
        )
      }
      return result
    },
  })
  const rounds = live ? (roundsQ.data ?? []) : demo
  const ctx = {
    net,
    setNet,
    contract,
    setContract,
    live,
    setLive,
    deployments,
    configure,
    selectDeployment,
    account,
    provider,
    notice: setNotice,
    connect,
    switchNet,
    theme,
    setTheme,
    rounds,
    indexedRounds: live ? index.data : demo,
    indexLoading: live && index.isFetching,
    indexError: live ? index.error?.message : undefined,
    page,
    setPage,
    roundCount: live ? Number(count) : demo.length,
    loading: live && (query.isLoading || roundsQ.isLoading),
    error: live ? (query.error?.message ?? roundsQ.error?.message) : undefined,
  }
  const crumb = nav.find((n) => n[1] !== '/' && loc.pathname.startsWith(n[1]))?.[0] ?? 'Overview'
  return (
    <Context.Provider value={ctx}>
      <div className={collapsed ? 'shell collapsed' : 'shell'}>
        {menu && (
          <button className="scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />
        )}
        <aside className={menu ? 'open' : ''}>
          <Brand />
          <div className="navlabel">WORKSPACE</div>
          <nav>
            {nav.map(([name, path, Icon]) => (
              <Link
                key={path}
                onClick={() => {
                  setMenu(false)
                  setPage(0)
                }}
                className={
                  (path === '/' ? loc.pathname === '/' : loc.pathname.startsWith(path))
                    ? 'active'
                    : ''
                }
                to={path}
              >
                <Icon size={19} />
                <span>{name}</span>
              </Link>
            ))}
          </nav>
          <div className="sidefoot">
            <div className="sidecard">
              <div className="sideicon">
                <ShieldCheck size={19} />
              </div>
              <strong>Open verification</strong>
              <p>Public protocol. Independent results.</p>
              <Link to="/security" onClick={() => setMenu(false)}>
                Security model <ArrowRight size={14} />
              </Link>
            </div>
            <div className="version">
              <span className="dot" /> Protocol V1 <span>MIT</span>
            </div>
          </div>
        </aside>
        <div className="main">
          <header>
            <button className="mobile" aria-label="Open navigation" onClick={() => setMenu(true)}>
              <Menu size={20} />
            </button>
            <button
              className="collapsebtn"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <div className="crumb">
              Workspace <ChevronRight size={14} /> <b>{crumb}</b>
            </div>
            <div className="topactions">
              <Link className="networkbtn" to="/settings">
                <span className="dot" />
                {live ? net.name : 'Demo network'}
                <ChevronDown size={14} />
              </Link>
              <Button variant="outline" className="walletbtn" onClick={() => setWalletOpen(true)}>
                <Wallet size={17} />
                {account ? short(account) : 'Connect wallet'}
              </Button>
            </div>
          </header>
          {notice && (
            <div className="notice" role="status">
              {notice}
              <button onClick={() => setNotice('')} aria-label="Dismiss">
                <X size={16} />
              </button>
            </div>
          )}
          <main>
            <Routes>
              <Route path="/" element={<Overview />} />
              <Route path="/rounds" element={<Explorer />} />
              <Route path="/rounds/new" element={<Create />} />
              <Route path="/rounds/:id/*" element={<Workspace />} />
              <Route path="/verify" element={<Verify />} />
              <Route path="/methodology" element={<Info />} />
              <Route path="/security" element={<Info security />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Link to="/">Return to overview</Link>} />
            </Routes>
          </main>
        </div>
        {walletOpen && (
          <div className="overlay" onClick={() => setWalletOpen(false)}>
            <section
              className="dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Wallet connection"
              onClick={(e) => e.stopPropagation()}
            >
              <button className="close" onClick={() => setWalletOpen(false)} aria-label="Close">
                <X />
              </button>
              <h2>Connect wallet</h2>
              {account ? (
                <>
                  <p>{account}</p>
                  <button onClick={switchNet}>Switch to {net.name}</button>
                  <button
                    onClick={() => {
                      setAccount(undefined)
                      setProvider(undefined)
                      setWalletOpen(false)
                    }}
                  >
                    Disconnect
                  </button>
                </>
              ) : providers.length ? (
                providers.map((p, i) => (
                  <button key={i} onClick={() => connect(p)}>
                    {p.name ?? 'Injected wallet ' + (i + 1)}
                  </button>
                ))
              ) : (
                <p>
                  No injected wallet detected. Install an EIP-1193 browser wallet to submit
                  transactions.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </Context.Provider>
  )
}
type AppCtx = {
  net: Net
  setNet: React.Dispatch<React.SetStateAction<Net>>
  contract?: Address
  setContract: React.Dispatch<React.SetStateAction<Address | undefined>>
  live: boolean
  setLive: React.Dispatch<React.SetStateAction<boolean>>
  deployments: Record<number, { net: Net; contract: Address }>
  configure: (network: Net, address: Address) => void
  selectDeployment: (id: number) => void
  account?: Address
  provider?: Injected
  notice: (s: string) => void
  connect: (p: Injected) => Promise<void>
  switchNet: () => Promise<void>
  theme: string
  setTheme: React.Dispatch<React.SetStateAction<string>>
  rounds: DisplayRound[]
  indexedRounds?: DisplayRound[]
  indexLoading: boolean
  indexError?: string
  page: number
  setPage: React.Dispatch<React.SetStateAction<number>>
  roundCount: number
  loading: boolean
  error?: string
}
const Context = React.createContext<AppCtx>(null!)
const useApp = () => React.useContext(Context)
function fromChain(s: Awaited<ReturnType<typeof loadRound>>): DisplayRound {
  let metadata: { name?: string; purpose?: string } = {}
  try {
    if (keccak256(stringToHex(s.metadata)) === s.r.metadataHash) {
      const parsed = JSON.parse(s.metadata)
      if (parsed && typeof parsed === 'object') metadata = parsed
    }
  } catch {
    /* Hash-only rounds have no published metadata. */
  }
  return {
    id: s.proof.config.roundId,
    name: typeof metadata.name === 'string' ? metadata.name : 'Round #' + s.proof.config.roundId,
    purpose: typeof metadata.purpose === 'string' ? metadata.purpose : 'On-chain sortition round',
    phase: s.phase,
    roster: s.roster,
    commits: s.r.commits,
    reveals: s.r.reveals,
    panelSize: s.r.panelSize,
    deadline: Number(s.phase === 0 ? s.r.commitDeadline : s.r.revealDeadline),
    proof: s.proof,
    demo: false,
  }
}
function roundLink(r: DisplayRound) {
  return '/rounds/' + r.proof.config.chainId + '-' + r.proof.config.contract + '-' + r.id
}
function Heading({
  eyebrow,
  title,
  desc,
  action,
}: {
  eyebrow: string
  title: string
  desc: string
  action?: React.ReactNode
}) {
  return (
    <div className="heading">
      <div>
        <div className="eyebrow">
          <span /> {eyebrow}
        </div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {action}
    </div>
  )
}
function CreateLink() {
  return (
    <Link className="primary" to="/rounds/new">
      <Plus size={18} /> Create round
    </Link>
  )
}
function DemoNote() {
  const { live } = useApp()
  return !live ? (
    <div className="demo-note">
      <FlaskConical size={15} /> Synthetic demo data <span>·</span> No public transactions
    </div>
  ) : null
}
function RosterArt({
  n = 24,
  k = 5,
  selected = false,
}: {
  n?: number
  k?: number
  selected?: boolean
}) {
  const pts = Array.from({ length: Math.min(n, 40) }, (_, i) => {
    const ring = i < 8 ? 0 : i < 24 ? 1 : 2
    const pos = ring === 0 ? i : ring === 1 ? i - 8 : i - 24
    const total = ring === 0 ? 8 : ring === 1 ? 16 : Math.max(1, n - 24)
    const angle = (pos / total) * Math.PI * 2 - Math.PI / 2 + (ring === 1 ? 0.1 : 0)
    const rad = [43, 79, 113][ring]
    return { x: 140 + rad * Math.cos(angle), y: 133 + rad * Math.sin(angle), on: (i * 7) % n < k }
  })
  return (
    <svg
      className="rosterart"
      viewBox="0 0 280 266"
      role="img"
      aria-label={'Illustrative roster of ' + n + ' participants and ' + k + ' selection slots'}
    >
      <defs>
        <radialGradient id="halo">
          <stop stopColor="#5ce0c0" stopOpacity=".16" />
          <stop offset="1" stopColor="#5ce0c0" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="140" cy="133" r="126" fill="url(#halo)" />
      {[43, 79, 113].map((r) => (
        <circle
          key={r}
          cx="140"
          cy="133"
          r={r}
          fill="none"
          stroke="#34534e"
          strokeDasharray="3 5"
        />
      ))}
      {pts.map((p, i) => (
        <g key={i}>
          <line
            x1="140"
            y1="133"
            x2={p.x}
            y2={p.y}
            stroke={p.on ? '#5ce0c0' : '#31443f'}
            opacity={p.on ? 0.5 : 0.55}
          />
          <circle
            cx={p.x}
            cy={p.y}
            r={p.on ? 6 : 4.5}
            fill={p.on ? '#5ce0c0' : '#344b49'}
            stroke={p.on ? '#a7ffe8' : '#58716c'}
          />
        </g>
      ))}
      <path d="m140 116 15 9v17l-15 9-15-9v-17Z" fill="#173a34" stroke="#5ce0c0" strokeWidth="2" />
      <path d="m125 125 15 9 15-9m-15 9v17" fill="none" stroke="#5ce0c0" strokeWidth="1.5" />
      {selected && <title>Selected panel</title>}
    </svg>
  )
}
function Overview() {
  const {
    rounds: pageRounds,
    indexedRounds,
    roundCount,
    loading,
    error,
    live,
    indexLoading,
    indexError,
  } = useApp()
  const rounds = indexedRounds ?? pageRounds
  const stats = [
    ['Total rounds', roundCount, Layers],
    ['Commit phase', rounds.filter((r) => r.phase === 0).length, LockKeyhole],
    ['Reveal phase', rounds.filter((r) => r.phase === 1).length, Radio],
    ['Finalized', rounds.filter((r) => r.phase === 3).length, ShieldCheck],
    ['Failed', rounds.filter((r) => r.phase === 4).length, X],
  ] as const
  return (
    <>
      <Heading
        eyebrow="CIVIC WORKSPACE"
        title="Sortition overview"
        desc="Monitor rounds, participation, and verifiable selection outcomes."
        action={<CreateLink />}
      />
      <DemoNote />
      <div className="stats">
        {stats.map(([label, val, Icon], i) => (
          <div className="stat" key={label}>
            <div className={'staticon s' + i}>
              <Icon size={20} />
            </div>
            <div className="statvalue">{val}</div>
            <div className="statlabel">{label}</div>
          </div>
        ))}
      </div>
      {live && !indexedRounds && (
        <p className="scope-note">
          {indexError
            ? 'Registry indexing failed. Counts currently reflect the loaded page.'
            : indexLoading
              ? 'Indexing registry. Counts currently reflect the loaded page.'
              : 'Counts reflect the loaded page.'}
        </p>
      )}
      <div className="feature">
        <div className="featurecopy">
          <div className="eyebrow">
            <span /> PROTOCOL AT A GLANCE
          </div>
          <h2>From roster to panel</h2>
          <p>
            Participants commit to secrets, reveal them, and generate a reproducible selection.
            Every step can be checked independently.
          </p>
          <div className="steps">
            {['Roster', 'Commit', 'Reveal', 'Select'].map((s, i) => (
              <React.Fragment key={s}>
                <span>
                  <b>{i + 1}</b>
                  {s}
                </span>
                {i < 3 && <ChevronRight size={14} />}
              </React.Fragment>
            ))}
          </div>
          <Link className="textlink" to="/methodology">
            Explore the methodology <ArrowRight size={16} />
          </Link>
        </div>
        <RosterArt n={24} k={5} />
      </div>
      <section className="panel">
        <div className="sectionhead">
          <div>
            <div className="eyebrow">
              <span /> ACTIVITY
            </div>
            <h2>Recent rounds</h2>
          </div>
          <Link className="subbtn" to="/rounds">
            All rounds <ArrowRight size={15} />
          </Link>
        </div>
        {loading ? (
          <p>Loading registry…</p>
        ) : error ? (
          <p role="alert">{error}</p>
        ) : (
          <RoundTable rounds={rounds.slice(0, 5)} />
        )}
      </section>
      <React.Suspense fallback={<p>Loading participation trends…</p>}>
        <ParticipationTrend rounds={rounds} />
      </React.Suspense>
      <section className="panel">
        <h2>Upcoming deadlines</h2>
        {rounds
          .filter((r) => r.phase < 2)
          .sort((a, b) => a.deadline - b.deadline)
          .map((r) => (
            <div className="ledger" key={r.id}>
              <div>
                <Link to={roundLink(r)}>{r.name}</Link>
                <span>{new Date(r.deadline * 1000).toLocaleString()}</span>
              </div>
            </div>
          ))}
        {!rounds.some((r) => r.phase < 2) && <p>No active deadlines in this view.</p>}
      </section>
      <div className="footnote">
        <ShieldCheck size={16} /> Verifiable outcomes do not guarantee unbiased randomness.
      </div>
    </>
  )
}
function RoundTable({ rounds }: { rounds: DisplayRound[] }) {
  return (
    <div className="tablewrap">
      <table className="round-table">
        <thead>
          <tr>
            <th>Round</th>
            <th>Phase</th>
            <th>Roster</th>
            <th>Participation</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => (
            <tr key={r.id}>
              <td>
                <Link className="roundname" to={roundLink(r)}>
                  {r.name}
                </Link>
                <small>Round #{r.id.padStart(3, '0')}</small>
              </td>
              <td data-label="Phase">
                <Badge phase={r.phase} />
              </td>
              <td data-label="Roster">
                <span className="inline">
                  <Users size={15} />
                  {r.roster.length}
                </span>
              </td>
              <td data-label="Participation">
                <div className="progress">
                  <span style={{ width: (r.commits / r.roster.length) * 100 + '%' }} />
                </div>
                <small>
                  {r.commits} / {r.roster.length} committed
                </small>
              </td>
              <td>
                <Link className="arrow" aria-label={'Open ' + r.name} to={roundLink(r)}>
                  <ArrowUpRight size={18} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rounds.length && <p className="empty">No rounds found.</p>}
    </div>
  )
}
function Explorer() {
  const {
    rounds,
    indexedRounds,
    indexLoading,
    indexError,
    page,
    setPage,
    roundCount,
    loading,
    error,
    live,
    net,
    deployments,
    selectDeployment,
    setLive,
  } = useApp()
  const [q, setQ] = useState(''),
    [phase, setPhase] = useState('all'),
    [sort, setSort] = useState(false)
  const filtered = (indexedRounds ?? rounds)
    .filter(
      (r) =>
        r.name.toLowerCase().includes(q.toLowerCase()) &&
        (phase === 'all' || r.phase === Number(phase)),
    )
    .sort((a, b) => (sort ? Number(a.id) - Number(b.id) : Number(b.id) - Number(a.id)))
  const list = indexedRounds ? filtered.slice(page * 12, (page + 1) * 12) : filtered
  const total = indexedRounds ? filtered.length : roundCount
  return (
    <>
      <Heading
        eyebrow="REGISTRY"
        title="Rounds explorer"
        desc="Browse the public record of selection rounds."
        action={<CreateLink />}
      />
      <DemoNote />
      <section className="panel">
        <div className="filters">
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Search rounds"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setPage(0)
              }}
            />
          </label>
          <select
            aria-label="Filter network"
            value={live ? net.id : 'demo'}
            onChange={(e) => {
              if (e.target.value === 'demo') {
                setLive(false)
                setPage(0)
              } else selectDeployment(Number(e.target.value))
            }}
          >
            <option value="demo">Synthetic demo</option>
            {Object.values(deployments).map(({ net: n }) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter phase"
            value={phase}
            onChange={(e) => {
              setPhase(e.target.value)
              setPage(0)
            }}
          >
            <option value="all">All phases</option>
            {labels.map((l, i) => (
              <option value={i} key={l}>
                {l}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              setSort(!sort)
              setPage(0)
            }}
          >
            ID {sort ? '↑' : '↓'}
          </button>
        </div>
        {!indexedRounds && indexLoading && (
          <p role="status">Indexing registry for search and filters…</p>
        )}
        {indexError && (
          <p role="alert">Registry index unavailable. Search covers the loaded page.</p>
        )}
        {loading ? <p>Loading…</p> : error ? <p>{error}</p> : <RoundTable rounds={list} />}
        <div className="pagination">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={16} /> Previous
          </button>
          <span>Page {page + 1}</span>
          <button disabled={(page + 1) * 12 >= total} onClick={() => setPage(page + 1)}>
            Next <ChevronRight size={16} />
          </button>
        </div>
      </section>
    </>
  )
}
async function transact(
  ctx: AppCtx,
  fn: 'createRound' | 'createRoundWithMetadata' | 'commit' | 'reveal' | 'finalize',
  args: unknown[],
) {
  if (!ctx.contract || !ctx.provider || !ctx.account)
    throw Error('Configure a deployment and connect a wallet first')
  const client = clientFor(ctx.net),
    wallet = walletFor(ctx.provider)
  if ((await wallet.getChainId()) !== ctx.net.id || (await client.getChainId()) !== ctx.net.id)
    throw Error('Wrong network')
  if (fn === 'reveal') {
    // Validate against public state without disclosing the secret to the read RPC.
    const [id, secret] = args as [bigint, Hex]
    const blockNumber = await client.getBlockNumber({ cacheTime: 0 })
    const [round, phase, participant] = await Promise.all([
      client.readContract({
        address: ctx.contract,
        abi: registryAbi,
        functionName: 'getRound',
        args: [id],
        blockNumber,
      }),
      client.readContract({
        address: ctx.contract,
        abi: registryAbi,
        functionName: 'getPhase',
        args: [id],
        blockNumber,
      }),
      client.readContract({
        address: ctx.contract,
        abi: registryAbi,
        functionName: 'getParticipantState',
        args: [id, ctx.account],
        blockNumber,
      }),
    ])
    const expected = commitment(
      {
        chainId: String(ctx.net.id),
        contract: ctx.contract,
        roundId: String(id),
      } as Config,
      round.configHash,
      ctx.account,
      secret,
    )
    if (
      phase !== 1 ||
      !participant.committed ||
      participant.revealed ||
      expected.toLowerCase() !== participant.commitment.toLowerCase()
    )
      throw Error('Reveal preflight failed')
    // The measured reveal used 65,433 gas. Supply a limit so the wallet need
    // not estimate a transaction containing the secret through a public RPC.
    const tx = await wallet.writeContract({
      address: ctx.contract,
      abi: registryAbi,
      functionName: 'reveal',
      args: [id, secret],
      gas: 150000n,
      chain: client.chain,
      account: ctx.account,
    })
    const receipt = await client.waitForTransactionReceipt({ hash: tx })
    if (receipt.status !== 'success') throw Error('Transaction reverted')
    return tx
  }
  // The ABI is generated from the registry artifact; callers supply the corresponding arguments.
  const request = {
    address: ctx.contract,
    abi: registryAbi,
    functionName: fn,
    args,
    account: ctx.account,
  } as Parameters<typeof client.simulateContract>[0]
  const sim = await client.simulateContract(request)
  const gas = await client.estimateContractGas(
    request as Parameters<typeof client.estimateContractGas>[0],
  )
  const tx = await wallet.writeContract({
    ...sim.request,
    gas,
    chain: client.chain,
    account: ctx.account,
  } as Parameters<typeof wallet.writeContract>[0])
  const receipt = await client.waitForTransactionReceipt({ hash: tx })
  if (receipt.status !== 'success') throw Error('Transaction reverted')
  return tx
}
function Create() {
  const ctx = useApp(),
    navigate = useNavigate()
  const [name, setName] = useState(''),
    [purpose, setPurpose] = useState(''),
    [raw, setRaw] = useState(''),
    [size, setSize] = useState(3),
    [min, setMin] = useState(2),
    [cd, setCd] = useState(60),
    [rd, setRd] = useState(60),
    [ack, setAck] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const entries = raw.split(/[\s,;]+/).filter(Boolean),
    valid = entries.every((a) => isAddress(a, { strict: false })),
    unique = new Set(entries.map((a) => a.toLowerCase()))
  const roster = valid
    ? ([...entries].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)) as Address[])
    : []
  const good =
    valid &&
    unique.size === entries.length &&
    roster.length >= 2 &&
    roster.length <= 128 &&
    roster.every((a) => BigInt(a) > 0n) &&
    size >= 1 &&
    size <= Math.min(32, roster.length) &&
    min >= 2 &&
    min <= roster.length &&
    cd >= 1 &&
    cd <= 43200 &&
    rd >= 1 &&
    rd <= 43200
  const submit = async () => {
    setBusy(true)
    try {
      if (new TextEncoder().encode(JSON.stringify({ name, purpose })).length > 1024)
        throw Error('Metadata exceeds 1024 bytes')
      await transact(ctx, 'createRoundWithMetadata', [
        roster,
        JSON.stringify({ name, purpose }),
        size,
        min,
        cd * 60,
        rd * 60,
      ])
      ctx.notice('Round created. Open the rounds explorer to inspect it.')
      navigate('/rounds')
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Heading
        eyebrow="NEW ROUND"
        title="Create a sortition round"
        desc="Freeze an eligible roster and define the selection rules."
      />
      <section className="panel form">
        <h2>Round configuration</h2>
        <label>
          Round name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
        </label>
        <label>
          Purpose
          <textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={500} />
        </label>
        <label>
          Candidate addresses
          <textarea
            rows={5}
            placeholder="Paste addresses separated by commas or lines"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        </label>
        <label>
          Import CSV
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (f && f.size < 65536) setRaw(await f.text())
              else setError('CSV must be under 64 KiB')
            }}
          />
        </label>
        <p role="status">
          {raw && !valid
            ? 'Invalid address in roster'
            : unique.size !== entries.length
              ? 'Duplicate addresses'
              : roster.length + ' canonical addresses'}
        </p>
        <details>
          <summary>Canonical roster preview</summary>
          {roster.map((a) => (
            <div className="mono" key={a}>
              {a}
            </div>
          ))}
        </details>
        <div className="formgrid">
          {[
            ['Panel size', size, setSize],
            ['Minimum reveals', min, setMin],
            ['Commit duration (minutes)', cd, setCd],
            ['Reveal duration (minutes)', rd, setRd],
          ].map(([label, v, set]) => (
            <label key={String(label)}>
              {String(label)}
              <input
                type="number"
                value={Number(v)}
                onChange={(e) => (set as (n: number) => void)(Number(e.target.value))}
              />
            </label>
          ))}
        </div>
        <div className="warning">
          All eligible addresses can be selected, including those that do not reveal. Withholding
          can influence the outcome. The name and purpose are committed as a hash; retain the exact
          JSON to disclose them.
        </div>
        <label className="check">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I
          understand the fairness limitations and immutable configuration.
        </label>
        {(!ctx.live || !ctx.contract) && (
          <p>
            Configure a live deployment in <Link to="/settings">Settings</Link> to create a round.
          </p>
        )}
        <details>
          <summary>Transaction review</summary>
          <p>
            {roster.length} eligible · {size} seats · {min} minimum reveals · {ctx.net.name}
          </p>
          <p className="mono">{ctx.contract ?? 'No deployment'}</p>
          <p>Metadata: {keccak256(stringToHex(JSON.stringify({ name, purpose })))}</p>
        </details>
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={!good || !ack || !name || !ctx.live || busy || !ctx.account}
          onClick={submit}
        >
          {busy ? 'Submitting…' : 'Review and submit transaction'}
        </button>
      </section>
    </>
  )
}
function Workspace() {
  const { id, '*': sub } = useParams(),
    ctx = useApp()
  const match = id?.match(/^(\d+)-(0x[0-9a-fA-F]{40})-(\d+)$/)
  const fixture = ctx.rounds.find((r) => r.demo && roundLink(r).endsWith('/' + id))
  const q = useQuery({
    queryKey: ['detail', id, ctx.net.rpc],
    enabled: !!match && !fixture?.demo && Number(match?.[1]) === ctx.net.id,
    refetchInterval: 15000,
    queryFn: async () =>
      fromChain(await loadRound(ctx.net, match![2] as Address, BigInt(match![3]))),
  })
  const r = fixture ?? q.data
  if (!r)
    return (
      <>
        <Heading
          eyebrow="ROUND WORKSPACE"
          title="Round unavailable"
          desc={q.error?.message ?? 'Select the matching network and deployment in Settings.'}
        />
        <Link to="/settings">Network settings</Link>
      </>
    )
  const base = roundLink(r)
  return (
    <>
      <Heading
        eyebrow={'ROUND ' + r.id.padStart(3, '0')}
        title={r.name}
        desc={r.purpose}
        action={<Badge phase={r.phase} />}
      />
      {r.demo && <DemoNote />}
      <section className="panel">
        <h2>Round lifecycle</h2>
        <Countdown deadline={r.deadline} phase={r.phase} demo={r.demo} />
        <div className="timeline">
          {labels.slice(0, 4).map((l, i) => (
            <div className={r.phase === i ? 'current' : ''} key={l}>
              <b>{i + 1}</b>
              {l}
            </div>
          ))}
        </div>
        {r.phase === 4 && <div className="warning">Failed: reveal threshold was not met.</div>}
        <div className="metrics">
          <div>
            <small>Eligible roster</small>
            <strong>{r.roster.length}</strong>
          </div>
          <div>
            <small>Commitments</small>
            <strong>{r.commits}</strong>
          </div>
          <div>
            <small>Reveals</small>
            <strong>{r.reveals}</strong>
          </div>
          <div>
            <small>Panel size</small>
            <strong>{r.panelSize}</strong>
          </div>
        </div>
        <div className="participation-bars">
          <label>
            Commitments <progress value={r.commits} max={r.roster.length} /> {r.commits}/
            {r.roster.length}
          </label>
          <label>
            Reveals <progress value={r.reveals} max={r.roster.length} /> {r.reveals}/
            {r.roster.length}
          </label>
        </div>
        <div className="actions">
          {r.phase === 0 && (
            <Link className="primary" to={base + '/commit'}>
              Commit
            </Link>
          )}
          {r.phase === 1 && (
            <Link className="primary" to={base + '/reveal'}>
              Reveal
            </Link>
          )}
          {r.phase !== 0 && (
            <Link className="subbtn" to={base + '/commit'}>
              Commit
            </Link>
          )}
          {r.phase !== 1 && (
            <Link className="subbtn" to={base + '/reveal'}>
              Reveal
            </Link>
          )}
          <Link className="primary" to={base + '/proof'}>
            Inspect proof <ArrowRight size={16} />
          </Link>
          {!r.demo && r.phase === 2 && (
            <button
              onClick={() =>
                transact({ ...ctx, contract: r.proof.config.contract }, 'finalize', [BigInt(r.id)])
                  .then(() => ctx.notice('Finalized. Refresh to view result.'))
                  .catch((e) => ctx.notice(String(e)))
              }
            >
              Finalize
            </button>
          )}
        </div>
      </section>
      {sub === 'commit' || sub === 'reveal' ? (
        <ParticipantFlow key={sub + id} r={r} mode={sub} />
      ) : null}
      {sub === 'proof' && <ProofView proof={r.proof} demo={r.demo} />}
      {!r.demo && <ActivityLedger round={r} />}
      {r.phase === 3 && (
        <section className="panel">
          <h2>Selected panel</h2>
          <div className="matrix">
            {r.proof.panel.map((a, i) => (
              <div className="chosen" key={a}>
                <small>Draw {i + 1}</small>
                <span className="mono">{a}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel">
        <h2>Eligible roster</h2>
        <p>Selection eligibility is independent of participation.</p>
        <div className="matrix">
          {r.proof.participants.map((p) => (
            <details key={p.address} className={r.proof.panel.includes(p.address) ? 'chosen' : ''}>
              <summary>
                <span className="mono">{short(p.address)}</span>
                <small>{p.secret ? 'Revealed' : p.commitment ? 'Committed' : 'Eligible'}</small>
              </summary>
              <p className="mono">{p.address}</p>
              {p.commitment && <p className="mono">Commitment {p.commitment}</p>}
              {p.secret && <p className="mono">Revealed secret {p.secret}</p>}
            </details>
          ))}
        </div>
      </section>
    </>
  )
}
function Countdown({ deadline, phase, demo }: { deadline: number; phase: number; demo: boolean }) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  if (phase > 1)
    return (
      <p className="inline">
        <Clock size={16} /> Phase closed
      </p>
    )
  const seconds = Math.max(0, deadline - now)
  return (
    <p className="inline">
      <Clock size={16} /> {demo ? 'Synthetic deadline' : 'Estimated time remaining'} ·{' '}
      {Math.floor(seconds / 3600)}h {Math.floor((seconds % 3600) / 60)}m {seconds % 60}s
    </p>
  )
}
function ActivityLedger({ round }: { round: DisplayRound }) {
  const { net } = useApp(),
    [page, setPage] = useState(0)
  const top = BigInt(round.proof.block!.number),
    end = top - BigInt(page * 500),
    start = end > 499n ? end - 499n : 0n
  const q = useQuery({
    queryKey: [
      'ledger',
      net.rpc,
      round.id,
      round.proof.config.contract,
      String(start),
      String(end),
    ],
    enabled: end >= 0n,
    queryFn: async () => {
      const logs = await clientFor(net).getLogs({
        address: round.proof.config.contract,
        fromBlock: start,
        toBlock: end,
      })
      return logs
        .filter((l) => l.topics[1] && BigInt(l.topics[1]) === BigInt(round.id))
        .map((l) => {
          let name = 'Registry event'
          try {
            name = decodeEventLog({ abi: registryAbi, data: l.data, topics: l.topics }).eventName
          } catch {
            /* Unknown event */
          }
          return { name, hash: l.transactionHash, block: String(l.blockNumber) }
        })
        .reverse()
    },
  })
  const explorer =
    net.id === 11155111
      ? 'https://sepolia.etherscan.io'
      : net.id === 84532
        ? 'https://sepolia.basescan.org'
        : null
  return (
    <section className="panel">
      <h2>Transaction activity</h2>
      <p>
        Blocks {String(start)}–{String(end)}
      </p>
      {q.isLoading ? (
        <p>Loading events…</p>
      ) : q.error ? (
        <p role="alert">{q.error.message}</p>
      ) : q.data?.length ? (
        <div className="ledger">
          {q.data.map((v, i) => (
            <div key={v.hash + ':' + i}>
              <span>
                {v.name} <small>Block {v.block}</small>
              </span>
              {explorer ? (
                <a
                  className="mono"
                  href={explorer + '/tx/' + v.hash}
                  target="_blank"
                  rel="noreferrer"
                >
                  {short(v.hash!)} ↗
                </a>
              ) : (
                <span className="mono">{short(v.hash!)}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p>No events in this block range.</p>
      )}
      <div className="pagination">
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>
          Newer
        </button>
        <button disabled={start === 0n} onClick={() => setPage(page + 1)}>
          Older
        </button>
      </div>
    </section>
  )
}
function ParticipantFlow({ r, mode }: { r: DisplayRound; mode: 'commit' | 'reveal' }) {
  const ctx = useApp(),
    [secret, setSecret] = useState<Hex | ''>(''),
    [exported, setExported] = useState(false),
    [ack, setAck] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const c = r.proof.config,
    eligible = !!ctx.account && r.roster.some((a) => a.toLowerCase() === ctx.account!.toLowerCase())
  const cfg = configHash(c, r.roster),
    value =
      /^0x[0-9a-fA-F]{64}$/.test(secret) && ctx.account
        ? commitment(c, cfg, ctx.account, secret as Hex)
        : undefined
  const importFile = async (f?: File) => {
    try {
      if (!f || f.size > 4096) throw Error('Invalid recovery file')
      const v = JSON.parse(await f.text()) as Recovery
      if (
        v.version !== 1 ||
        v.chainId !== c.chainId ||
        v.contract.toLowerCase() !== c.contract.toLowerCase() ||
        v.roundId !== c.roundId ||
        v.participant.toLowerCase() !== ctx.account?.toLowerCase() ||
        !/^0x[0-9a-fA-F]{64}$/.test(v.secret)
      )
        throw Error('Recovery context mismatch')
      setSecret(v.secret)
      setError('')
    } catch {
      setError('Invalid recovery file or context mismatch.')
    }
  }
  const send = async () => {
    setBusy(true)
    try {
      if (!secret || !ctx.account || !eligible) throw Error('Eligible wallet and secret required')
      if (
        mode === 'reveal' &&
        r.proof.participants.find((p) => p.address.toLowerCase() === ctx.account!.toLowerCase())
          ?.commitment !== value
      )
        throw Error('Secret does not match recorded commitment')
      await transact({ ...ctx, contract: c.contract }, mode, [
        BigInt(c.roundId),
        mode === 'commit' ? value : secret,
      ])
      setSecret('')
      ctx.notice('Transaction confirmed.')
    } catch (e) {
      setError(
        mode === 'reveal'
          ? 'Reveal transaction failed. Check wallet, network and phase before retrying.'
          : String(e),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel form">
      <h2>{mode === 'commit' ? 'Submit commitment' : 'Reveal secret'}</h2>
      {r.demo ? (
        <p>Demo rounds are synthetic. Configure a deployment to participate.</p>
      ) : (
        <>
          {!eligible && <p>Connect an eligible wallet to continue.</p>}
          {mode === 'commit' ? (
            <>
              <button
                disabled={!eligible || r.phase !== 0}
                onClick={() => {
                  setSecret(randomSecret())
                  setExported(false)
                  setAck(false)
                }}
              >
                Generate private secret
              </button>
              {value && (
                <>
                  <p className="mono">Commitment: {value}</p>
                  <button
                    onClick={() => {
                      setExported(true)
                      download('PRIVATE-recovery.json', {
                        version: 1,
                        chainId: c.chainId,
                        contract: c.contract,
                        roundId: c.roundId,
                        participant: ctx.account,
                        secret,
                      })
                    }}
                  >
                    <ArrowDownToLine size={16} /> Export private recovery file
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <label>
                Import private recovery file
                <input
                  type="file"
                  accept=".json"
                  disabled={!eligible}
                  onChange={(e) => importFile(e.target.files?.[0])}
                />
              </label>
              <label>
                Secret
                <input
                  type="password"
                  disabled={!eligible}
                  value={secret}
                  onChange={(e) => setSecret(e.target.value as Hex)}
                />
              </label>
            </>
          )}
          <label className="check">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            {mode === 'commit'
              ? 'I saved my secret securely. Losing it prevents revelation.'
              : 'I understand the wallet will broadcast my secret publicly.'}
          </label>
          <button
            className="primary"
            disabled={
              !ack ||
              (mode === 'commit' && !exported) ||
              !eligible ||
              !value ||
              busy ||
              (mode === 'commit' ? r.phase !== 0 : r.phase !== 1)
            }
            onClick={send}
          >
            Simulate and submit
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
function ProofView({ proof, demo = false }: { proof: Proof; demo?: boolean }) {
  const result = verifyProof(proof)
  const secrets = new Map(
    proof.participants
      .filter((p) => p.secret !== null)
      .map((p) => [p.address.toLowerCase(), p.secret!]),
  )
  const derivation = protocolEntropy(proof.configHash, proof.roster, secrets)
  const stages: [string, unknown][] = [
    ['Immutable roster', proof.roster],
    [
      'Commitments',
      proof.participants.map((p) => ({ address: p.address, commitment: p.commitment })),
    ],
    ['Valid reveals', proof.participants.filter((p) => p.secret !== null)],
    ['Entropy seed', derivation],
    ['Deterministic draws', result.draws],
    ['Selected panel', proof.panel],
  ]
  const explorer =
    proof.config.chainId === '11155111'
      ? 'https://sepolia.etherscan.io'
      : proof.config.chainId === '84532'
        ? 'https://sepolia.basescan.org'
        : null
  const ctx = useApp(),
    [exporting, setExporting] = useState(false)
  const exportProof = async () => {
    setExporting(true)
    try {
      const output = demo ? proof : await exportChainProof(proof, ctx.net)
      download('public-proof.json', output)
    } catch (e) {
      ctx.notice(String(e))
    } finally {
      setExporting(false)
    }
  }
  return (
    <section className="panel">
      <div className="sectionhead">
        <h2>Selection proof</h2>
        <button
          onClick={exportProof}
          disabled={exporting || result.status !== 'Mathematically consistent'}
        >
          <ArrowDownToLine size={16} /> Export JSON
        </button>
      </div>
      {demo && <p className="warning">Synthetic educational proof. Not a public chain record.</p>}
      <div className="proofsteps">
        {stages.map(([s, data], i) => (
          <details key={s}>
            <summary>
              <b>{i + 1}</b>
              {s}
            </summary>
            <pre>{JSON.stringify(data, null, 2)}</pre>
          </details>
        ))}
      </div>
      <p>{result.status}</p>
      {explorer && !demo && proof.block && (
        <a href={explorer + '/block/' + proof.block.number} target="_blank" rel="noreferrer">
          Inspect block on explorer <ArrowUpRight size={15} />
        </a>
      )}
      <details>
        <summary>Inspect hashes and transcript</summary>
        <pre>{JSON.stringify({ proof, draws: result.draws, checks: result.checks }, null, 2)}</pre>
      </details>
      <div className="matrix">
        {proof.panel.map((a, i) => (
          <div className="chosen" key={a}>
            <small>Draw {i + 1}</small>
            <span className="mono">{short(a)}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
function Verify() {
  const ctx = useApp(),
    [raw, setRaw] = useState(''),
    [result, setResult] = useState(''),
    [proof, setProof] = useState<Proof>(),
    [busy, setBusy] = useState(false),
    [id, setId] = useState('')
  const check = () => {
    try {
      if (raw.length > 1000000) throw Error('Proof too large')
      const v = JSON.parse(raw),
        p = proofSchema.parse(v),
        res = verifyProof(p)
      setProof(p)
      setResult(res.status + '\n' + res.checks.join('\n'))
    } catch (e) {
      setProof(undefined)
      setResult(String(e))
    }
  }
  const onchain = async () => {
    if (!proof) return
    setBusy(true)
    try {
      setResult(await verifyChain(proof, ctx.net))
    } catch (e) {
      const message = String(e)
      setResult(
        /HttpRequestError|TimeoutError|NetworkError|fetch failed|Failed to fetch/i.test(message)
          ? 'Network unavailable: ' + message
          : 'Invalid: ' + message,
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Heading
        eyebrow="INDEPENDENT VERIFICATION"
        title="Verify a selection proof"
        desc="Recompute the protocol locally without connecting a wallet."
      />
      <section className="panel form">
        <label>
          Import proof JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (f && f.size <= 1000000) setRaw(await f.text())
              else setResult('File too large')
            }}
          />
        </label>
        <label>
          Proof JSON
          <textarea
            rows={10}
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value)
              setProof(undefined)
            }}
          />
        </label>
        <button className="primary" onClick={check}>
          Verify locally
        </button>
        <label>
          Load round ID from configured deployment
          <input value={id} onChange={(e) => setId(e.target.value)} />
        </label>
        <button
          disabled={!ctx.contract || !/^\d+$/.test(id)}
          onClick={async () => {
            try {
              const round = await loadRound(ctx.net, ctx.contract!, BigInt(id))
              if (round.phase !== 3)
                throw Error('A finalized round is required to load a selection proof.')
              const p = await exportChainProof(round.proof, ctx.net)
              setRaw(JSON.stringify(p, null, 2))
              setProof(undefined)
              setResult('Loaded. Verify locally or against chain after local verification.')
            } catch (e) {
              setResult(String(e))
            }
          }}
        >
          Load on-chain round
        </button>
        <button disabled={!proof || busy} onClick={onchain}>
          Verify against {ctx.net.name}
        </button>
        {result && (
          <>
            <pre role="status">{result}</pre>
            <button
              onClick={() =>
                download('verification-report.json', {
                  result,
                  checkedAt: new Date().toISOString(),
                })
              }
            >
              Download report
            </button>
          </>
        )}
        <p>
          Offline consistency does not authenticate a transcript. On-chain verification compares
          pinned state and requires 12 subsequent blocks.
        </p>
      </section>
    </>
  )
}
function SettingsPage() {
  const ctx = useApp(),
    [addr, setAddr] = useState(ctx.contract ?? ''),
    [networkId, setNetworkId] = useState(ctx.net.id),
    [rpc, setRpc] = useState(ctx.net.rpc),
    [error, setError] = useState('')
  return (
    <>
      <Heading
        eyebrow="WORKSPACE"
        title="Network settings"
        desc="Choose a deployment and public RPC endpoint."
      />
      <section className="panel form">
        <label>
          Appearance
          <select value={ctx.theme} onChange={(e) => ctx.setTheme(e.target.value)}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label>
          Network
          <select
            value={networkId}
            onChange={(e) => {
              const n = networks.find((x) => x.id === Number(e.target.value))!
              setNetworkId(n.id)
              setRpc(ctx.deployments[n.id]?.net.rpc ?? n.rpc)
              setAddr(ctx.deployments[n.id]?.contract ?? '')
            }}
          >
            {networks.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          RPC endpoint
          <input value={rpc} onChange={(e) => setRpc(e.target.value)} />
        </label>
        <label>
          Registry contract address
          <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x…" />
        </label>
        <button
          className="primary"
          onClick={() => {
            try {
              if (!isAddress(addr, { strict: false })) throw Error('Enter a valid contract address')
              const u = new URL(rpc)
              if (!['https:', 'http:'].includes(u.protocol)) throw Error('Invalid RPC URL')
              const network = networks.find((n) => n.id === networkId)!
              ctx.configure({ ...network, rpc }, addr as Address)
              ctx.notice('Live deployment selected.')
              setError('')
            } catch (e) {
              setError(String(e))
            }
          }}
        >
          Use live deployment
        </button>
        <button onClick={() => ctx.setLive(false)}>Use synthetic demo</button>
        {error && <p role="alert">{error}</p>}
      </section>
    </>
  )
}
function Info({ security = false }: { security?: boolean }) {
  const [choice, setChoice] = useState(false)
  return (
    <>
      <Heading
        eyebrow="PROTOCOL V1"
        title={security ? 'Security & fairness' : 'Methodology'}
        desc={
          security
            ? 'Understand the limits of public commit reveal selection.'
            : 'Follow the deterministic path from a frozen roster to a selected panel.'
        }
      />
      <section className="panel">
        <div className="proofsteps">
          {['Freeze roster', 'Commit secrets', 'Reveal secrets', 'Derive seed', 'Sample panel'].map(
            (s, i) => (
              <div key={s}>
                <b>{i + 1}</b>
                {s}
              </div>
            ),
          )}
        </div>
        <p>
          Commitments bind each secret to its participant, round, contract and chain. Reveals are
          processed in roster order. A partial Fisher Yates shuffle selects without replacement.
        </p>
      </section>
      <section className="panel">
        <h2>Last revealer bias</h2>
        <div className="warning">
          A participant can compare outcomes before deciding whether to reveal. A minimum threshold
          cannot eliminate this choice.
        </div>
        <p>
          Explore this synthetic example with a threshold of two: two participants already revealed.
          The last participant can add their secret or withhold it.
        </p>
        <button onClick={() => setChoice(!choice)}>
          {choice ? 'Withhold final secret' : 'Reveal final secret'}
        </button>
        <Bias reveal={choice} />
      </section>
      <section className="panel">
        <h2>Threats and limits</h2>
        {[
          'Collusion and Sybil identities can dominate a roster.',
          'Creators can manipulate eligibility or selectively publish rounds.',
          'Weak or leaked secrets allow prediction; copied commitments are bound to their sender.',
          'Front running and censorship can prevent timely reveals.',
          'Timestamps have uncertainty; reorganizations can change observed state.',
          'A dishonest RPC can misreport history. Compare independent nodes.',
          'Withholding can fail a round and deny service. Failed rounds remain visible.',
        ].map((t) => (
          <p key={t}>
            <ShieldCheck size={16} /> {t}
          </p>
        ))}
        <p>Protocol consistency does not establish unbiased entropy or unique human identities.</p>
      </section>
    </>
  )
}
function Bias({ reveal }: { reveal: boolean }) {
  const r = demo[0],
    ps = r.proof.participants.slice(0, reveal ? 3 : 2)
  const result = computeBias(
    r,
    ps.map((p) => p.address),
  )
  return (
    <div className="bias">
      <p>{reveal ? 'Three' : 'Two'} reveals · synthetic selected panel</p>
      <div className="matrix">
        {result.panel.map((a) => (
          <div className="chosen" key={a}>
            {short(a)}
          </div>
        ))}
      </div>
      <small>Both outcomes can be computed before the last reveal.</small>
    </div>
  )
}
function computeBias(r: DisplayRound, addresses: Address[]) {
  const secrets = new Map(
    r.proof.participants
      .filter((p) => addresses.includes(p.address) && p.secret)
      .map((p) => [p.address.toLowerCase(), p.secret!]),
  )
  return protocolSelect(
    r.roster,
    r.panelSize,
    protocolEntropy(configHash({ ...r.proof.config, minReveals: 2 }, r.roster), r.roster, secrets)
      .seed,
  )
}
const Router = import.meta.env.VITE_IPFS ? HashRouter : BrowserRouter
const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10000 } } })
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={qc}>
    <Router>
      <App />
    </Router>
  </QueryClientProvider>,
)
