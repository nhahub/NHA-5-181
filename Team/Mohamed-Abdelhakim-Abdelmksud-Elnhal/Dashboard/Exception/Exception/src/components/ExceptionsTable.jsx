import { useMemo, useState } from 'react';
import { Clock, CheckCircle2, AlertTriangle, CircleDot } from 'lucide-react';

const STEPS = ['new', 'analyzing', 'awaiting_approval', 'resolved'];
const STEP_LABELS = ['Detected', 'Triaged', 'Governance', 'Verified'];

function stepIndex(status) {
  if (status === 'resolved' || status === 'verifying') return 3;
  if (status === 'awaiting_approval' || status === 'executing') return 2;
  if (status === 'analyzing') return 1;
  return 0; // new, needs_human, rejected, failed all show at step 0 context via badge color
}

function LifecycleStepper({ status }) {
  const idx = stepIndex(status);
  const problem = status === 'needs_human' || status === 'rejected' || status === 'failed';
  return (
    <div className="flex items-center gap-1">
      {STEPS.map((_, i) => (
        <span
          key={i}
          title={STEP_LABELS[i]}
          className={`h-1.5 w-6 rounded-full ${
            problem && i === idx
              ? 'bg-signal-rose'
              : i <= idx
              ? status === 'resolved'
                ? 'bg-signal-mint'
                : 'bg-signal-amber'
              : 'bg-hull-700'
          }`}
        />
      ))}
    </div>
  );
}

function StatusBadge({ status }) {
  const map = {
    new: ['bg-signal-azure/10 text-signal-azure ring-signal-azure/30', <CircleDot size={12} key="i" className="pulse-dot" />],
    analyzing: ['bg-signal-azure/10 text-signal-azure ring-signal-azure/30', <CircleDot size={12} key="i" className="pulse-dot" />],
    awaiting_approval: ['bg-signal-amber/10 text-signal-amber ring-signal-amber/30', <Clock size={12} key="i" />],
    resolved: ['bg-signal-mint/10 text-signal-mint ring-signal-mint/30', <CheckCircle2 size={12} key="i" />],
    needs_human: ['bg-signal-rose/10 text-signal-rose ring-signal-rose/30', <AlertTriangle size={12} key="i" />],
    failed: ['bg-signal-rose/10 text-signal-rose ring-signal-rose/30', <AlertTriangle size={12} key="i" />],
    rejected: ['bg-hull-700 text-hull-400 ring-hull-600', <AlertTriangle size={12} key="i" />],
  };
  const [cls, icon] = map[status] ?? ['bg-hull-700 text-hull-400 ring-hull-600', null];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${cls}`}>
      {icon}
      {status}
    </span>
  );
}

function ConfidenceBar({ confidence, threshold = 0.8 }) {
  if (confidence == null) return <span className="text-hull-500">—</span>;
  const pct = Math.round(confidence * 100);
  const ok = confidence >= threshold;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-hull-700">
        <div
          className={`h-full ${ok ? 'bg-signal-mint' : 'bg-signal-amber'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs text-hull-400">{pct}%</span>
    </div>
  );
}

const SEVERITY_COLOR = { high: 'bg-signal-rose', medium: 'bg-signal-amber', low: 'bg-signal-azure' };

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'awaiting_approval', label: 'Needs approval' },
  { key: 'needs_human', label: 'Needs human' },
  { key: 'resolved', label: 'Resolved' },
];

export default function ExceptionsTable({ exceptions, onSelect, selectedId }) {
  const [tab, setTab] = useState('all');

  const filtered = useMemo(() => {
    if (tab === 'all') return exceptions;
    return exceptions.filter((e) => e.status === tab);
  }, [exceptions, tab]);

  return (
    <div className="mx-6 mt-6 overflow-hidden rounded-lg border border-hull-700 bg-hull-900 shadow-panel">
      <div className="flex items-center gap-1 border-b border-hull-700 px-3 py-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              tab === t.key ? 'bg-hull-800 text-hull-300' : 'text-hull-500 hover:text-hull-400'
            }`}
          >
            {t.label}
          </button>
        ))}
        <span className="ml-auto pr-2 text-xs text-hull-500">{filtered.length} cases</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-hull-500">
              <th className="px-4 py-2 font-medium">Type</th>
              <th className="px-4 py-2 font-medium">Ref</th>
              <th className="px-4 py-2 font-medium">Pipeline</th>
              <th className="px-4 py-2 font-medium">Confidence</th>
              <th className="px-4 py-2 font-medium">Amount</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((e) => (
              <tr
                key={e.id}
                onClick={() => onSelect(e.id)}
                className={`cursor-pointer border-t border-hull-800 transition hover:bg-hull-800/60 ${
                  selectedId === e.id ? 'bg-hull-800' : ''
                }`}
              >
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2 font-medium text-hull-300">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${SEVERITY_COLOR[e.severity] ?? 'bg-hull-600'}`}
                      title={`${e.severity} severity`}
                    />
                    {e.type}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-hull-500">{e.ref_key}</td>
                <td className="px-4 py-3">
                  <LifecycleStepper status={e.status} />
                </td>
                <td className="px-4 py-3">
                  <ConfidenceBar confidence={e.confidence} />
                </td>
                <td className="tabular-figures px-4 py-3 font-mono font-semibold text-hull-300">
                  {Number(e.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })} EGP
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={e.status} />
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-hull-500">
                  No cases in this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
