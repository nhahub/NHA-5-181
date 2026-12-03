import { Wallet, ShieldAlert, Gauge } from 'lucide-react';

function fmtEgp(n) {
  if (n == null) return '—';
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function StatChip({ icon: Icon, label, value, accent, note }) {
  return (
    <div className="flex items-start gap-3">
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-hull-800 ${accent}`}>
        <Icon size={15} />
      </span>
      <div>
        <div className="text-sm font-medium text-hull-400">{label}</div>
        <div className="tabular-figures font-mono text-xl font-semibold text-hull-200">{value}</div>
        {note && <div className="mt-0.5 text-[11px] text-hull-500">{note}</div>}
      </div>
    </div>
  );
}

// Reads from system.dashboard_kpis if that view exists; otherwise falls back
// to numbers computed client-side from the exceptions already on screen.
// "Auto-fix rate" is a provisional formula — flagged until the team signs
// off on how it's officially defined.
export default function KpiCards({ kpis, fallback, exceptions }) {
  const source = kpis ?? fallback;
  if (!source) return null;

  const atRisk = exceptions
    .filter((e) => ['new', 'analyzing', 'awaiting_approval', 'needs_human'].includes(e.status))
    .reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="mx-6 mt-6 rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="text-sm font-medium text-hull-400">Money waiting on a decision right now</div>
          <div className="tabular-figures mt-1 font-mono text-4xl font-semibold text-hull-100">
            {fmtEgp(atRisk)} <span className="text-lg font-normal text-hull-500">EGP</span>
          </div>
          <div className="mt-1 text-xs text-hull-500">
            {source.action_required ?? 0} open case{(source.action_required ?? 0) === 1 ? '' : 's'} across new, in
            review and awaiting approval
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 lg:gap-8">
          <StatChip
            icon={Wallet}
            label="Revenue recovered"
            value={`${fmtEgp(source.revenue_recovered_egp)} EGP`}
            accent="text-signal-mint"
            note="from orphaned payments, resolved"
          />
          <StatChip
            icon={ShieldAlert}
            label="Losses prevented"
            value={`${fmtEgp(source.losses_prevented_egp)} EGP`}
            accent="text-signal-amber"
            note="oversells and duplicates, resolved"
          />
          <StatChip
            icon={Gauge}
            label="Auto-fix rate"
            value={source.auto_resolution_rate_pct != null ? `${source.auto_resolution_rate_pct}%` : '—'}
            accent="text-signal-azure"
            note={kpis ? 'resolved without a human step' : 'provisional, not signed off yet'}
          />
        </div>
      </div>
    </div>
  );
}
