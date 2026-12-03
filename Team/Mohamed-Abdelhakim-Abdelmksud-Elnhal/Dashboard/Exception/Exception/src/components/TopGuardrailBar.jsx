import { ShieldCheck, FlaskConical, RefreshCw, FileText } from 'lucide-react';

export default function TopGuardrailBar({
  settings,
  onRunReconciliation,
  refreshing,
  onSendDigest,
  sendingDigest,
}) {
  const mode = settings?.mode ?? 'unknown';
  const isLive = mode === 'live';
  const refundLimit = settings?.refund_auto_limit;
  const confidence = settings?.ai_min_confidence;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hull-700 bg-hull-900 px-6 py-3">
      <div className="flex items-center gap-5">
        <div
          title={
            isLive
              ? 'Approved actions write directly to your store tables'
              : 'Approved actions are logged only, nothing in the store changes'
          }
          className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium ${
            isLive
              ? 'border-signal-rose/40 bg-signal-rose/10 text-signal-rose'
              : 'border-signal-azure/40 bg-signal-azure/10 text-signal-azure'
          }`}
        >
          {isLive ? <ShieldCheck size={14} /> : <FlaskConical size={14} />}
          {isLive ? 'Live' : 'Dry-run'}
        </div>

        <div className="hidden items-center gap-4 text-sm text-hull-400 md:flex">
          <span>
            Auto-refund limit <b className="text-hull-300">{refundLimit ?? '—'} EGP</b>
          </span>
          <span className="h-3 w-px bg-hull-700" />
          <span>
            Min AI confidence{' '}
            <b className="text-hull-300">
              {confidence != null ? `${Math.round(confidence * 100)}%` : '—'}
            </b>
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {onSendDigest && (
          <button
            onClick={onSendDigest}
            disabled={sendingDigest}
            className="flex items-center gap-2 rounded-md bg-signal-violet/10 px-3 py-1.5 text-sm font-medium text-signal-violet ring-1 ring-signal-violet/30 transition hover:bg-signal-violet/20 disabled:opacity-50"
          >
            <FileText size={14} className={sendingDigest ? 'animate-pulse' : ''} />
            Send Daily Digest
          </button>
        )}

        <button
          onClick={onRunReconciliation}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-md bg-signal-mint/10 px-3 py-1.5 text-sm font-medium text-signal-mint ring-1 ring-signal-mint/30 transition hover:bg-signal-mint/20 disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          Run reconciliation
        </button>
      </div>
    </div>
  );
}
