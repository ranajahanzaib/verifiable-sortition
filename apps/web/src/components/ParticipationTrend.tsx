import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { DisplayRound } from '../fixtures'

export default function ParticipationTrend({ rounds }: { rounds: DisplayRound[] }) {
  const data = [...rounds]
    .sort((a, b) => Number(b.id) - Number(a.id))
    .slice(0, 12)
    .reverse()
    .map((r) => ({
      round: r.id,
      committed: Math.round((100 * r.commits) / r.roster.length),
      revealed: Math.round((100 * r.reveals) / r.roster.length),
    }))
  return (
    <section className="panel">
      <h2>Participation trends</h2>
      <p>Share of eligible participants per round, in creation order.</p>
      {data.length ? (
        <>
          <div className="trend-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data}
                accessibilityLayer={false}
                role="img"
                aria-label="Commitment and reveal percentages by round"
                tabIndex={-1}
              >
                <CartesianGrid stroke="var(--border)" />
                <XAxis dataKey="round" stroke="var(--muted)" />
                <YAxis domain={[0, 100]} stroke="var(--muted)" unit="%" />
                <Tooltip />
                <Line
                  dataKey="committed"
                  stroke="#5ce0c0"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="revealed"
                  stroke="#eab65f"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p>Teal shows commitments. Gold shows reveals.</p>
          <details>
            <summary>Participation data</summary>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Round</th>
                    <th>Committed</th>
                    <th>Revealed</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((d) => (
                    <tr key={d.round}>
                      <td>{d.round}</td>
                      <td>{d.committed}%</td>
                      <td>{d.revealed}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p>No rounds available.</p>
      )}
    </section>
  )
}
