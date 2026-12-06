import { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
  Check,
  RotateCcw,
  Receipt,
  PackageX,
  Copy,
  AlertOctagon,
} from 'lucide-react';
import { supabase, storeDb, systemDb, TENANT_ID } from '../lib/supabase';
import { sendApprovalDecision } from '../lib/n8nClient';
import { approveAndExecute, rejectException, retryResolution, markManuallyResolved } from '../lib/simulatorEngine';

const ACTOR_ICON = {
  rules: [ShieldCheck, 'text-signal-azure'],
  ai: [Sparkles, 'text-signal-violet'],
  human: [UserCheck, 'text-signal-amber'],
  tool: [Wrench, 'text-signal-mint'],
};

const TYPE_ICON = {
  payment_without_order: [Receipt, 'text-signal-azure', 'bg-signal-azure/10'],
  oversell: [PackageX, 'text-signal-rose', 'bg-signal-rose/10'],
  duplicate_order: [Copy, 'text-signal-amber', 'bg-signal-amber/10'],
  api_dead_letter: [AlertOctagon, 'text-signal-violet', 'bg-signal-violet/10'],
};

export default function CaseDrawer({ exception, onClose, onChanged }) {
  const [stock, setStock] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!exception) return;
    setError(null);

    const productId = exception.payload?.product_id;
    if (productId) {
      storeDb()
        .from('stock')
        .select('*')
        .eq('product_id', productId)
        .maybeSingle()
        .then(({ data }) => setStock(data));
    } else {
      setStock(null);
    }

    const loadLedger = () =>
      systemDb()
        .from('decision_ledger')
        .select('*')
        .eq('exception_id', exception.id)
        .order('created_at', { ascending: true })
        .then(({ data }) => setLedger(data ?? []));

    loadLedger();

    const channel = supabase
      .channel(`ledger-${exception.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'system', table: 'decision_ledger', filter: `exception_id=eq.${exception.id}` },
        loadLedger
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [exception?.id]);

  if (!exception) return null;

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      await action(exception);
      onChanged?.();
    } catch (e) {
      setError(e.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative flex h-full w-[520px] max-w-full flex-col overflow-y-auto border-l border-hull-700 bg-hull-900">
        <div className="flex items-start justify-between border-b border-hull-700 p-5">
          <div className="flex items-start gap-3">
            {(() => {
              const [Icon, color, bg] = TYPE_ICON[exception.type] ?? [Receipt, 'text-hull-400', 'bg-hull-800'];
              return (
                <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${bg} ${color}`}>
                  <Icon size={18} />
                </span>
              );
            })()}
            <div>
              <div className="font-mono text-xs text-hull-500">{exception.id}</div>
              <div className="mt-0.5 text-base font-semibold text-hull-200">{exception.type}</div>
              <div className="tabular-figures mt-1 font-mono text-2xl font-semibold text-hull-100">
                {Number(exception.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}{' '}
                <span className="text-sm font-normal text-hull-500">EGP</span>
              </div>
              <div className="mt-1 text-xs text-hull-500">Currently {exception.status.replace(/_/g, ' ')}</div>
            </div>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-hull-500 hover:bg-hull-800 hover:text-hull-300">
            <X size={18} />
          </button>
        </div>

        {stock && (
          <div className="mx-5 mt-4 rounded-md border border-hull-700 bg-hull-850 p-3 text-sm">
            <div className="text-sm font-medium text-hull-400">Live store context</div>
            <div className="mt-1 flex items-center justify-between text-hull-300">
              <span>{stock.name}</span>
              <span
                className={
                  stock.qty < 0 ? 'text-signal-rose' : stock.qty === 0 ? 'text-signal-amber' : 'text-signal-mint'
                }
              >
                qty: {stock.qty}
              </span>
            </div>
          </div>
        )}

        {exception.payload?.ai_reasoning && (
          <div className="mx-5 mt-4 rounded-md border border-hull-700 bg-hull-850 p-3 text-sm text-hull-300">
            <div className="text-sm font-medium text-hull-400">AI reasoning</div>
            <p className="mt-1">{exception.payload.ai_reasoning}</p>
          </div>
        )}

        {exception.payload?.customer_message && (
          <div className="mx-5 mt-4 rounded-md border border-signal-azure/30 bg-signal-azure/5 p-3" dir="rtl">
            <div className="text-right text-sm font-medium text-hull-400" dir="ltr">
              Customer Telegram message
            </div>
            <p className="mt-1 text-right text-sm text-hull-300">{exception.payload.customer_message}</p>
          </div>
        )}

        <div className="mx-5 mt-4 flex flex-wrap gap-2">
          {exception.status === 'awaiting_approval' && (
            <>
              <button
                disabled={busy}
                onClick={() =>
                  run((ex) =>
                    sendApprovalDecision(
                      {
                        tenant_id: TENANT_ID,
                        exception_id: ex.id,
                        type: ex.type,
                        ref_key: ex.ref_key,
                        decision: 'approved',
                        recommended_action: ex.recommended_action,
                        amount: ex.amount,
                        decided_by: 'Admin (Web Dashboard)',
                      },
                      () => approveAndExecute(ex)
                    )
                  )
                }
                className="flex items-center gap-1.5 rounded-md bg-signal-mint/10 px-3 py-1.5 text-sm font-medium text-signal-mint ring-1 ring-signal-mint/30 hover:bg-signal-mint/20 disabled:opacity-50"
              >
                <Check size={14} /> Approve & execute
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run((ex) =>
                    sendApprovalDecision(
                      {
                        tenant_id: TENANT_ID,
                        exception_id: ex.id,
                        type: ex.type,
                        ref_key: ex.ref_key,
                        decision: 'rejected',
                        recommended_action: ex.recommended_action,
                        amount: ex.amount,
                        decided_by: 'Admin (Web Dashboard)',
                      },
                      () => rejectException(ex)
                    )
                  )
                }
                className="flex items-center gap-1.5 rounded-md bg-signal-rose/10 px-3 py-1.5 text-sm font-medium text-signal-rose ring-1 ring-signal-rose/30 hover:bg-signal-rose/20 disabled:opacity-50"
              >
                <X size={14} /> Reject
              </button>
            </>
          )}
          {(exception.status === 'needs_human' || exception.status === 'failed') && (
            <>
              <button
                disabled={busy}
                onClick={() => run(retryResolution)}
                className="flex items-center gap-1.5 rounded-md bg-signal-azure/10 px-3 py-1.5 text-sm font-medium text-signal-azure ring-1 ring-signal-azure/30 hover:bg-signal-azure/20 disabled:opacity-50"
              >
                <RotateCcw size={14} /> Retry resolution
              </button>
              <button
                disabled={busy}
                onClick={() => run(markManuallyResolved)}
                className="flex items-center gap-1.5 rounded-md bg-signal-mint/10 px-3 py-1.5 text-sm font-medium text-signal-mint ring-1 ring-signal-mint/30 hover:bg-signal-mint/20 disabled:opacity-50"
              >
                <Check size={14} /> Mark manually resolved
              </button>
            </>
          )}
        </div>
        {error && <div className="mx-5 mt-2 text-xs text-signal-rose">{error}</div>}

        <div className="mx-5 mb-6 mt-5">
          <div className="text-sm font-medium text-hull-400">Decision ledger</div>
          <div className="mt-3 space-y-3 border-l border-hull-700 pl-4">
            {ledger.map((row) => {
              const [Icon, color] = ACTOR_ICON[row.actor] ?? [ShieldCheck, 'text-hull-400'];
              return (
                <div key={row.id} className="relative">
                  <span className={`absolute -left-[22px] flex h-4 w-4 items-center justify-center rounded-full bg-hull-900 ${color}`}>
                    <Icon size={12} />
                  </span>
                  <div className="text-sm text-hull-300">{row.summary}</div>
                  {row.reason && <div className="text-xs text-hull-500">{row.reason}</div>}
                  <div className="text-[11px] text-hull-600">{new Date(row.created_at).toLocaleString()}</div>
                </div>
              );
            })}
            {ledger.length === 0 && <div className="text-sm text-hull-500">No ledger entries yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
