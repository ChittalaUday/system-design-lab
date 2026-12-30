import { useEffect, useRef, useState } from 'react'
import ArchCanvas from '@/components/architecture/ArchCanvas'
import Inspector from '@/components/architecture/Inspector'
import TrafficDock, { openedTrace } from '@/components/simulation/TrafficDock'
import Transport from '@/components/simulation/Transport'
import Frame from '@/components/workspace/Frame'
import Mission, { type MissionDef } from '@/components/workspace/Mission'
import type { LabProps } from '@/components/workspace/Chapter'
import { SolutionTable, Tests, Written, type Question, type Test } from '@/components/challenges/Challenge'
import { award } from '@/lib/progress'
import { cost, heal, type Graph } from '@/simulation/traffic'
import { gradeGraph, lab, useTraffic } from '@/simulation/traffic-store'
import { LB_BUDGET, LB_CASES, fleet } from './scenario'

const layout = (g: Graph) => {
  const servers = g.nodes.filter(n => n.kind === 'server')
  return Object.fromEntries([['c', { x: 0, y: 140 }], ['lb', { x: 230, y: 140 }], ...servers.map((s, i) => [s.id, { x: 480, y: 140 + (i - (servers.length - 1) / 2) * 136 }])])
}
const load = (g: Graph) => { lab.load(g, layout(g)); openedTrace.any = openedTrace.failed = false }

const QUESTIONS: Question[] = [
  { kind: 'number', ask: 'A server has 8 workers and each request takes 40 ms. How many requests can it finish per second, at most?', unit: 'requests/s', answer: 200, within: 0, right: 'Each worker finishes 1000 ÷ 40 = 25 a second, and there are 8 of them.', wrong: 'Work out one worker first: how many 40 ms jobs fit in a second? Then multiply by 8.' },
  { kind: 'number', ask: 'Traffic is 900 requests/s and each server finishes 200/s. How many servers do you need so that losing one still leaves every survivor at 75% load or less?', unit: 'servers', answer: 7, within: 0, right: '900 ÷ (200 × 0.75) = 6 survivors, plus the one you can afford to lose.', wrong: 'First find how many survivors keep load at 75%: 900 ÷ (200 × 0.75). Then add the one that died.' },
  { kind: 'choice', ask: 'One server starts returning errors in 2 ms. Health checks are off. Which routing rule makes this worst?', options: [
    { text: 'In turn, because it ignores how servers are doing', why: 'It ignores them, so the damage stays at an even share: one server in four fails a quarter of requests.' },
    { text: 'Least busy, because failing fast looks like being free', right: true, why: 'The broken server never has work in progress, so it always looks least busy and attracts most of the traffic.' },
    { text: 'Random, because it may pick the same server repeatedly', why: 'Over many requests random settles at an even share, just like taking turns.' }] },
  { kind: 'choice', ask: 'A server is alive but 8 times slower. Your health check calls a tiny /health page. What happens?', options: [
    { text: 'The check fails and the server is removed', why: 'A tiny page still answers well inside the check’s limit, so the check passes.' },
    { text: 'The check passes, so only a load-aware routing rule protects users', right: true, why: 'Health checks answer “is it alive?”. Counting requests in progress answers “is it keeping up?”. You need both.' },
    { text: 'The load balancer lowers its weight automatically', why: 'Weights here are fixed numbers you set. Some balancers can adapt them, but that is a feature you have to choose.' }] },
]

export default function LoadBalancingLab({ step, go, complete }: LabProps) {
  const s = useTraffic(), [tab, setTab] = useState('metrics')
  const [results, setResults] = useState<Test[] | null>(null), [graded, setGraded] = useState<Graph | null>(null), [busy, setBusy] = useState(false), [answered, setAnswered] = useState(false)
  const hinted = useRef(false), started = useRef(false)

  // Each step opens on the setup it talks about. Fix and Prove carry on with the learner's own system.
  useEffect(() => {
    const hurt = useTraffic.getState().graph.nodes.some(n => n.fault)
    if (step === 0) return lab.play(false)
    if (step === 1 || step === 2 || step === 3 || !started.current) load(fleet(3, step === 4 ? { down: 2 } : {}))
    else if (step === 4 && !hurt) load(fleet(3, { down: 2 }))
    else if (step === 5) lab.heal()
    started.current = true
    lab.play(true)
    setTab('metrics')
    return () => lab.play(false)
  }, [step])
  useEffect(() => { const h = () => document.hidden && lab.play(false); document.addEventListener('visibilitychange', h); return () => document.removeEventListener('visibilitychange', h) }, [])

  const servers = s.graph.nodes.filter(n => n.kind === 'server'), lb = s.graph.nodes.find(n => n.kind === 'lb'), client = s.graph.nodes.find(n => n.kind === 'client')
  const last = s.series.at(-1), recent = s.series.slice(-12), rps = +(client?.cfg.rps ?? 0), dead = servers.some(n => n.fault === 'down')
  const calm = recent.length === 12 && recent.every(p => p.err < 1 && p.p99 > 0 && p.p99 < 250)
  const pushed = useRef(false)
  if (step !== 2) pushed.current = false; else if ((last?.p99 ?? 0) > 250) pushed.current = true
  useEffect(() => { if ((last?.err ?? 0) > 40 && lb?.cfg.algorithm === 'least-connections' && servers.some(n => n.fault === 'errors')) award('black-hole') }, [last])

  const test = async () => {
    setBusy(true)
    const g = heal(s.graph), r = await gradeGraph(g, LB_CASES), price = cost(g)
    const out: Test[] = [...r.map((x, i) => ({ id: x.id, name: x.name, pass: x.pass, detail: x.rps ? `${x.err.toFixed(1)}% errors and p99 ${x.p99.toFixed(0)} ms at worst. Limits: 1% and ${LB_CASES[i].maxP99} ms.` : 'No request was answered.' })), { id: 'cost', name: `Costs $${LB_BUDGET} a month or less`, pass: price <= LB_BUDGET, detail: `Yours is $${price}.` }]
    setResults(out); setGraded(s.graph); setBusy(false)
    if (out.every(x => x.pass) && !hinted.current) award('unaided')
  }
  const passed = !!results?.every(r => r.pass)
  useEffect(() => { if (passed && answered) complete(5) }, [passed, answered])

  const MISSIONS: Record<number, MissionDef> = {
    1: { title: 'Get to know the parts', body: <p>Dots are real requests. Lit slots are busy workers, and plates on top of a server are requests waiting in line.</p>,
      tasks: [{ text: 'Select the load balancer and change its routing rule', done: s.log.some(l => l.text.includes('routing rule')) }, { text: 'Add a server, or change how many workers one has', done: servers.length > 3 || servers.some(n => n.cfg.workers !== 8) }, { text: 'Open the Requests tab and choose a request to see where its time went', done: openedTrace.any && s.traces.length > 0 }],
      learned: <p>Almost all of a healthy request’s time is work on the server. The balancer itself adds a few milliseconds.</p> },
    2: { title: 'Find the limit', body: <><p>One server has 8 workers at 40 ms each, so it finishes about 200 requests a second. Three should manage 600.</p><p>Select Users and raise the traffic. Watch what p99 does before you reach 600.</p></>,
      tasks: [{ text: 'Push p99 latency above 250 ms', done: pushed.current }, { text: 'Serve 600/s or more with p99 back under 250 ms for 3 seconds', done: pushed.current && rps >= 600 && calm }],
      hints: ['Latency climbs before capacity runs out, because requests arrive in clumps.', 'You need spare capacity. Add a server, or give servers more workers.'],
      learned: <p>Queues form well before 100% load. Aim for around 70 to 75% so that bursts have somewhere to go.</p> },
    3: { title: 'Lose a server', body: <><p>Three servers, 450/s, and a balancer that never checks on them. Select a server and set its condition to Crash.</p><p>It simply stops answering, as a machine that loses power would.</p></>,
      tasks: [{ text: 'Crash a server', done: dead }, { text: 'Watch the error rate pass 1%', done: servers.some(n => n.fault) && (last?.err ?? 0) > 1 }, { text: 'Open a failed request and read why it failed', done: openedTrace.failed }],
      hints: ['The Requests tab has a Failed filter.'],
      learned: <p>A third of users wait a full second and then get an error. The balancer has no idea. Before you fix it, try the Errors condition with “Least busy” routing.</p> },
    4: { title: 'Survive it', body: <><p>Leave the crashed server crashed. Bring the service back without it.</p><p>The first fix most people try helps, and still isn’t enough. Watch both charts.</p></>,
      tasks: [{ text: 'Get errors under 1% with a server still down', done: dead && !!last && last.t > 3 && recent.length === 12 && recent.every(p => p.err < 1) && rps >= 450 }, { text: 'Also hold p99 under 250 ms at 450/s for 3 seconds', done: dead && calm && rps >= 450 }],
      hints: ['How would the balancer find out that a server is gone? Select it and look.', 'Two servers finish 400/s. You are sending 450/s.', 'Turn on health checks and add a server.'],
      learned: <p>Two separate problems, two fixes. Health checks <em>detect</em> the loss; a spare server <em>absorbs</em> it.</p> },
    5: { title: 'Design it to last', body: <><p>Your system is repaired. Now change it so it survives accidents you haven’t seen, for ${LB_BUDGET} a month or less.</p><p>Each test runs your design five times with different random traffic.</p></>, extra: <Tests run={test} results={results} busy={busy} stale={graded !== s.graph} />,
      hints: ['One test slows a server down without killing it. Health checks won’t notice.', 'Which routing rule reacts to a server that isn’t keeping up?', 'Four servers, health checks on, least busy.'], tasks: [] },
  }
  const def = MISSIONS[step]
  if (!def) return null
  return (
    <Frame
      stage={<ArchCanvas kinds={['server', 'cache', 'db', 'lb']} />}
      transport={<Transport t={s.t} horizon={s.horizon} playing={s.playing} speed={s.speed} speeds={[0.1, 0.5, 1, 2, 5, 10]} onSpeed={lab.speed} onPlay={() => lab.play()} onStep={lab.step} onReset={() => { lab.reset(); lab.play(true) }} onSeek={lab.seek} marks={s.log} note={s.info?.text} />}
      dock={<TrafficDock cases={LB_CASES} tab={tab} onTab={setTab} />}
      side={<><Mission step={step} def={{ ...def, onHint: () => { if (step === 5) hinted.current = true } }} go={go} complete={complete} /><Inspector budget={step === 5 ? LB_BUDGET : undefined} /></>}
      below={step === 5 && <Written slug="load-balancing" questions={QUESTIONS} onAll={() => setAnswered(true)}
        model={<p>We run four servers behind one balancer, with health checks and least-busy routing. At 450/s that is 56% load, and 75% after losing one server, so queues stay short in both cases. Health checks remove crashed and failing servers within two probes. Least-busy routing covers servers that are alive but slow, which probes can’t see. We turned down a fifth server because nothing we test needs it. What remains: the balancer itself is a single point of failure, and errors continue for the two seconds before a dead server is removed.</p>}
        checklist={['Give the load per server before and after a failure?', 'Say which accident each setting protects against?', 'Name something you considered and rejected?', 'Admit what can still go wrong?']}
        solution={<SolutionTable head={['Design', 'Cost', 'Crash', 'Slow server', 'Instant errors']} rows={[['3 servers, in turn', '$200', '33% errors', '33% errors', '33% errors'], ['3 servers, health checks', '$200', '12% errors', '33% errors', '12% errors'], ['4 servers, least busy, no checks', '$260', '2% errors', 'passes', '66% errors'], [<strong key="s">4 servers, least busy, checks</strong>, '$260', 'passes', 'passes', 'passes']]} />} />}
    />
  )
}
