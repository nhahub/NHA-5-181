import { useMemo } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis } from 'recharts';

const TYPE_COLORS = {
  payment_without_order: '#4fa8e0',
  oversell: '#ef5a6f',
  duplicate_order: '#f0a33c',
  api_dead_letter: '#8d7bf0',
};

const STATUS_COLORS = {
  new: '#4fa8e0',
  analyzing: '#4fa8e0',
  awaiting_approval: '#f0a33c',
  needs_human: '#ef5a6f',
  resolved: '#35d9a8',
  rejected: '#4a5a70',
  failed: '#ef5a6f',
};

function groupCount(items, key) {
  const out = {};
  for (const item of items) {
    out[item[key]] = (out[item[key]] ?? 0) + 1;
  }
  return out;
}

export default function ExceptionsInsights({ exceptions }) {
  const byType = useMemo(() => {
    const counts = groupCount(exceptions, 'type');
    return Object.entries(counts).map(([type, value]) => ({ name: type, value }));
  }, [exceptions]);

  const byStatus = useMemo(() => {
    const counts = groupCount(exceptions, 'status');
    const order = ['new', 'analyzing', 'awaiting_approval', 'needs_human', 'resolved', 'rejected', 'failed'];
    return order.filter((s) => counts[s]).map((status) => ({ status, value: counts[status] }));
  }, [exceptions]);

  if (exceptions.length === 0) return null;

  return (
    <div className="mx-6 mt-6 grid grid-cols-1 gap-3 lg:grid-cols-5">
      <div className="rounded-lg border border-hull-700 bg-hull-900 p-4 shadow-panel lg:col-span-2">
        <div className="text-sm font-medium text-hull-400">What kind of exceptions are these</div>
        <div className="mt-1 flex items-center gap-4">
          <div className="h-32 w-32 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={byType}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={34}
                  outerRadius={54}
                  paddingAngle={3}
                  stroke="none"
                >
                  {byType.map((entry) => (
                    <Cell key={entry.name} fill={TYPE_COLORS[entry.name] ?? '#4a5a70'} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: '#141a23', border: '1px solid #232c39', borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: '#a3b2c4' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex-1 space-y-1.5">
            {byType.map((t) => (
              <div key={t.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-hull-400">
                  <span className="h-2 w-2 rounded-full" style={{ background: TYPE_COLORS[t.name] ?? '#4a5a70' }} />
                  {t.name}
                </span>
                <span className="font-mono text-hull-300">{t.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-hull-700 bg-hull-900 p-4 shadow-panel lg:col-span-3">
        <div className="text-sm font-medium text-hull-400">Where each case is in the pipeline</div>
        <div className="mt-2 h-32">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={byStatus} layout="vertical" margin={{ left: 8, right: 16 }}>
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="status"
                width={110}
                tick={{ fill: '#7688a0', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                contentStyle={{ background: '#141a23', border: '1px solid #232c39', borderRadius: 8, fontSize: 12 }}
                labelStyle={{ color: '#a3b2c4' }}
              />
              <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={14}>
                {byStatus.map((entry) => (
                  <Cell key={entry.status} fill={STATUS_COLORS[entry.status] ?? '#4a5a70'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
