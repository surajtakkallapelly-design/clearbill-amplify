import { useEffect, useState } from 'react';
import { generateClient } from 'aws-amplify/data';
import { uploadData } from 'aws-amplify/storage';
import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import type { Schema } from '../amplify/data/resource';
import { SAMPLE_BILLS } from './lib/sampleBills';

const client = generateClient<Schema>();

interface LineItem {
  lineNumber: number;
  description: string;
  code: string;
  billed: number;
  fairEstimate: number;
  savings: number;
  status: 'OK' | 'FLAGGED';
  flagReason?: string;
}

interface AuditResult {
  id?: string;
  providerName: string;
  billCategory: 'MEDICAL' | 'UTILITY' | 'INSURANCE' | 'TELECOM';
  totalBilled: number;
  fairEstimate: number;
  potentialSavings: number;
  flaggedCount: number;
  lineItems: LineItem[];
  disputeLetter: string;
  status?: string;
}

function ClearBillWorkspace({ user, signOut }: { user?: { signInDetails?: { loginId?: string } }; signOut?: () => void }) {
  const [providerName, setProviderName] = useState(SAMPLE_BILLS[0].providerName);
  const [billCategory, setBillCategory] = useState<'MEDICAL' | 'UTILITY' | 'INSURANCE' | 'TELECOM'>('MEDICAL');
  const [statedTotal, setStatedTotal] = useState(String(SAMPLE_BILLS[0].statedTotal));
  const [billText, setBillText] = useState(SAMPLE_BILLS[0].billText);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [history, setHistory] = useState<Array<Schema['BillAudit']['type']>>([]);

  const loadHistory = async () => {
    try {
      const { data } = await client.models.BillAudit.list();
      setHistory([...(data ?? [])].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')));
    } catch {
      // Ignore initial load error if unauthenticated/offline
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const handleLoadSample = (id: string) => {
    const sample = SAMPLE_BILLS.find((s) => s.id === id);
    if (!sample) return;
    setProviderName(sample.providerName);
    setBillCategory(sample.billCategory);
    setStatedTotal(String(sample.statedTotal));
    setBillText(sample.billText);
    setError(null);
  };

  const handleFilePick = async (file: File | null) => {
    setReceiptFile(file);
    if (!file) return;
    if (file.type.startsWith('text/') || file.name.endsWith('.csv') || file.name.endsWith('.txt')) {
      const txt = await file.text();
      setBillText(txt);
    }
  };

  const runAudit = async () => {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      let receiptPath: string | undefined;
      if (receiptFile && user) {
        const key = `private/${user.signInDetails?.loginId ?? 'user'}/${Date.now()}-${receiptFile.name}`;
        await uploadData({ path: key, data: receiptFile }).result;
        receiptPath = key;
      }

      const parsedTotal = parseFloat(statedTotal);
      const { data, errors } = await client.queries.auditBill({
        providerName: providerName.trim() || 'Billing Provider',
        billCategory,
        billText,
        statedTotal: Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : undefined,
      });

      if (errors?.length || !data) {
        throw new Error(errors?.[0]?.message || 'Audit Lambda returned no data');
      }

      const lineItems: LineItem[] = JSON.parse(data.lineItemsJson);
      const saved = await client.models.BillAudit.create({
        providerName: providerName.trim() || 'Billing Provider',
        billCategory,
        totalBilled: data.totalBilled,
        fairEstimate: data.fairEstimate,
        potentialSavings: data.potentialSavings,
        flaggedCount: data.flaggedCount,
        status: 'DISPUTE_DRAFTED',
        lineItemsJson: data.lineItemsJson,
        disputeLetter: data.disputeLetter,
        receiptPath,
      });

      setResult({
        id: saved.data?.id,
        providerName,
        billCategory,
        totalBilled: data.totalBilled,
        fairEstimate: data.fairEstimate,
        potentialSavings: data.potentialSavings,
        flaggedCount: data.flaggedCount,
        lineItems,
        disputeLetter: data.disputeLetter,
        status: 'DISPUTE_DRAFTED',
      });
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run audit');
    } finally {
      setLoading(false);
    }
  };

  const copyLetter = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.disputeLetter);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadLetter = () => {
    if (!result) return;
    const blob = new Blob([result.disputeLetter], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clearbill-dispute-${result.providerName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalRecovered = history.reduce((acc, item) => acc + (item.potentialSavings ?? 0), 0);
  const totalAuditedBilled = history.reduce((acc, item) => acc + (item.totalBilled ?? 0), 0);
  const avgSavingsPct = totalAuditedBilled > 0 ? Math.round((totalRecovered / totalAuditedBilled) * 100) : 0;

  const markSubmitted = async (id?: string) => {
    if (!id) return;
    await client.models.BillAudit.update({ id, status: 'SUBMITTED' });
    if (result?.id === id) setResult({ ...result, status: 'SUBMITTED' });
    await loadHistory();
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">CB</div>
          <div>
            <h1>ClearBill</h1>
            <p>Itemized Bill Auditor &amp; Dispute Assistant · Powered by AWS Amplify Gen2</p>
          </div>
        </div>
        <div className="auth-bar">
          <span className="pill">
            {user ? `Signed in: ${user.signInDetails?.loginId}` : 'Public Demo Mode (Live DynamoDB + Lambda)'}
          </span>
          {signOut && (
            <button className="btn" onClick={signOut}>
              Sign out
            </button>
          )}
        </div>
      </header>

      {history.length > 0 && (
        <div className="kpi-grid" style={{ marginBottom: 20 }}>
          <div className="kpi">
            <div className="kpi-label">Bills Audited (DynamoDB)</div>
            <div className="kpi-val">{history.length}</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">Total Overcharges Caught</div>
            <div className="kpi-val savings">${totalRecovered.toFixed(2)}</div>
          </div>
          <div className="kpi">
            <div className="kpi-label">Average Savings Rate</div>
            <div className="kpi-val">{avgSavingsPct}%</div>
          </div>
        </div>
      )}

      <div className="grid-main">
        <section className="card">
          <h2>
            <span>1. Paste or Load a Bill</span>
          </h2>
          <div className="samples-row">
            {SAMPLE_BILLS.map((s) => (
              <button key={s.id} className="btn" type="button" onClick={() => handleLoadSample(s.id)}>
                {s.label}
              </button>
            ))}
          </div>

          <div className="form-row">
            <div>
              <label htmlFor="provider">Provider Name</label>
              <input id="provider" value={providerName} onChange={(e) => setProviderName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="category">Category</label>
              <select
                id="category"
                value={billCategory}
                onChange={(e) => setBillCategory(e.target.value as typeof billCategory)}
              >
                <option value="MEDICAL">Medical</option>
                <option value="TELECOM">Telecom</option>
                <option value="UTILITY">Utility</option>
                <option value="INSURANCE">Insurance</option>
              </select>
            </div>
            <div>
              <label htmlFor="total">Stated Total ($)</label>
              <input
                id="total"
                type="number"
                step="0.01"
                value={statedTotal}
                onChange={(e) => setStatedTotal(e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label htmlFor="billText">Itemized Bill Lines (Description + $Amount per line)</label>
            <textarea id="billText" value={billText} onChange={(e) => setBillText(e.target.value)} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <input
              type="file"
              accept=".txt,.csv,.pdf,.png,.jpg"
              onChange={(e) => void handleFilePick(e.target.files?.[0] ?? null)}
              style={{ maxWidth: 260 }}
            />
            <button className="btn btn-primary" onClick={() => void runAudit()} disabled={loading}>
              {loading ? 'Auditing on AWS Lambda...' : 'Audit Bill & Draft Dispute'}
            </button>
          </div>
          {error && <p style={{ color: '#fca5a5', fontSize: 13, marginTop: 10 }}>{error}</p>}
        </section>

        <section className="card">
          <h2>
            <span>2. Audit Breakdown &amp; Dispute Letter</span>
            {result && (
              <span className="pill">
                {result.flaggedCount} Flagged · {result.status}
              </span>
            )}
          </h2>

          {!result ? (
            <p style={{ color: 'var(--muted)', fontSize: 14 }}>
              Pick a sample bill or paste your own line items and click <strong>Audit Bill &amp; Draft Dispute</strong>{' '}
              to run the AWS Lambda audit engine, detect overcharges, and save to DynamoDB.
            </p>
          ) : (
            <>
              <div className="kpi-grid">
                <div className="kpi">
                  <div className="kpi-label">Total Billed</div>
                  <div className="kpi-val">${result.totalBilled.toFixed(2)}</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">Fair Estimate</div>
                  <div className="kpi-val">${result.fairEstimate.toFixed(2)}</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">Potential Savings</div>
                  <div className="kpi-val savings">${result.potentialSavings.toFixed(2)}</div>
                </div>
              </div>

              {result.totalBilled > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginBottom: 5 }}>
                    <span>Fair Benchmark ({Math.round((result.fairEstimate / result.totalBilled) * 100)}%)</span>
                    <span>Flagged Overcharges ({Math.round((result.potentialSavings / result.totalBilled) * 100)}%)</span>
                  </div>
                  <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', background: 'var(--bg)', border: '1px solid var(--border)' }}>
                    <div style={{ width: `${Math.min(100, (result.fairEstimate / result.totalBilled) * 100)}%`, background: 'var(--accent)' }} />
                    <div style={{ width: `${Math.min(100, (result.potentialSavings / result.totalBilled) * 100)}%`, background: 'var(--green)' }} />
                  </div>
                </div>
              )}

              <div className="line-list">
                {result.lineItems.map((item) => (
                  <div key={item.lineNumber} className={`line-item ${item.status === 'FLAGGED' ? 'flagged' : ''}`}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        {item.code} · {item.description}
                      </div>
                      {item.flagReason && <div className="flag-reason">{item.flagReason}</div>}
                    </div>
                    <div style={{ textAlign: 'right', minWidth: 95 }}>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>${item.billed.toFixed(2)}</div>
                      <span className={item.status === 'FLAGGED' ? 'badge-flag' : 'badge-ok'}>
                        {item.status === 'FLAGGED' ? `Save $${item.savings.toFixed(2)}` : 'OK'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="letter-box">{result.disputeLetter}</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="btn btn-success" onClick={() => void copyLetter()}>
                  {copied ? 'Copied!' : 'Copy Dispute Letter'}
                </button>
                <button className="btn" onClick={downloadLetter}>
                  Download .txt
                </button>
                <button className="btn" onClick={() => window.print()}>
                  Print / Save PDF
                </button>
                {result.id && result.status !== 'SUBMITTED' && (
                  <button className="btn" onClick={() => void markSubmitted(result.id)}>
                    Mark Dispute Submitted
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 24 }}>
        <h2>
          <span>3. Saved Bill Audits (Amazon DynamoDB via AppSync)</span>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{history.length} saved</span>
        </h2>
        {history.length === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>No saved audits yet. Run your first audit above!</p>
        ) : (
          <div className="history-grid">
            {history.slice(0, 6).map((item) => (
              <div key={item.id} className="history-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 14 }}>{item.providerName}</strong>
                  <span className="badge-ok">{item.status}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {item.billCategory} · Billed ${item.totalBilled.toFixed(2)} · {item.flaggedCount} issues
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--green)', marginTop: 6 }}>
                  Savings: ${item.potentialSavings.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="cost-banner">
        <div>
          <strong>AWS Architecture &amp; Running Cost:</strong> Amplify Hosting + Cognito + AppSync + DynamoDB +
          S3 + Lambda
        </div>
        <div>
          <strong>Monthly Cost (Amplify Free Tier):</strong> <span style={{ color: 'var(--green)' }}>$0.00 / month</span>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [useAccount, setUseAccount] = useState(false);

  if (useAccount) {
    return (
      <Authenticator>
        {({ signOut, user }) => <ClearBillWorkspace user={user} signOut={signOut} />}
      </Authenticator>
    );
  }

  return (
    <div>
      <div style={{ background: '#172554', padding: '8px 20px', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Viewing ClearBill in instant Public Demo Mode (no sign-up required for judges).</span>
        <button className="btn" onClick={() => setUseAccount(true)}>
          Sign In / Save Private Receipts (Cognito)
        </button>
      </div>
      <ClearBillWorkspace />
    </div>
  );
}
