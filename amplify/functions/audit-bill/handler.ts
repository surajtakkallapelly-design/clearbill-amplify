export interface LineItemResult {
  lineNumber: number;
  description: string;
  code: string;
  billed: number;
  fairEstimate: number;
  savings: number;
  status: 'OK' | 'FLAGGED';
  flagReason?: string;
}

const REFERENCE_BENCHMARKS: Record<string, { fair: number; label: string }> = {
  '99213': { fair: 95, label: 'Office Visit Level 3' },
  '99214': { fair: 135, label: 'Office Visit Level 4' },
  '99283': { fair: 220, label: 'ER Visit Level 3' },
  '99284': { fair: 360, label: 'ER Visit Level 4' },
  '99285': { fair: 520, label: 'ER Visit Level 5' },
  '71046': { fair: 95, label: 'Chest X-Ray 2 Views' },
  '70450': { fair: 240, label: 'CT Head/Brain without Contrast' },
  '74177': { fair: 410, label: 'CT Abdomen & Pelvis with Contrast' },
  '80053': { fair: 45, label: 'Comprehensive Metabolic Panel (CMP)' },
  '82947': { fair: 12, label: 'Glucose Quantitative' },
  '84132': { fair: 14, label: 'Serum Potassium' },
  '85025': { fair: 28, label: 'Complete Blood Count (CBC)' },
  '85007': { fair: 15, label: 'Manual Blood Smear Differential' },
  '93000': { fair: 55, label: 'Electrocardiogram (ECG)' },
  '36415': { fair: 12, label: 'Routine Venipuncture' },
  'J1100': { fair: 18, label: 'Dexamethasone Injection' },
};

// Bundled parent CPT -> component codes that must NOT be billed separately on the same encounter
const UNBUNDLED_PAIRS: Record<string, { parent: string; label: string }> = {
  '82947': { parent: '80053', label: 'Glucose (82947) is already included in CMP (80053)' },
  '84132': { parent: '80053', label: 'Potassium (84132) is already included in CMP (80053)' },
  '85007': { parent: '85025', label: 'Blood smear (85007) is already included in CBC (85025)' },
};

const JUNK_FEE_KEYWORDS = [
  'convenience fee',
  'administrative fee',
  'paper statement',
  'facility surcharge',
  'stat processing',
  'billing fee',
  'account maintenance',
  'regulatory recovery',
];

export const handler = async (event: {
  arguments: {
    providerName: string;
    billCategory: string;
    billText: string;
    statedTotal?: number | null;
  };
}) => {
  const { providerName, billCategory, billText, statedTotal } = event.arguments;
  const lines = billText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seenCodes = new Map<string, number>();
  const allCodes = new Set<string>();
  const parsedLines: Array<{ descPart: string; code: string; billed: number; idx: number }> = [];

  lines.forEach((raw, idx) => {
    const amountMatch = raw.match(/\$?\s*(-?\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)\s*$/);
    if (!amountMatch) return;
    const billed = parseFloat(amountMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(billed) || billed <= 0) return;

    const descPart = raw.slice(0, amountMatch.index).replace(/[-–:|,\t]+$/, '').trim();
    const codeMatch = descPart.match(/\b([A-Z]?\d{4,5})\b/);
    const code = codeMatch ? codeMatch[1] : `ITEM-${idx + 1}`;
    allCodes.add(code);
    parsedLines.push({ descPart, code, billed, idx });
  });

  const items: LineItemResult[] = [];
  let sumBilled = 0;

  for (const { descPart, code, billed, idx } of parsedLines) {
    sumBilled += billed;
    let status: 'OK' | 'FLAGGED' = 'OK';
    let fair = billed;
    const reasons: string[] = [];

    // 1. Duplicate charge detection
    const key = `${code.toLowerCase()}::${descPart.toLowerCase().slice(0, 28)}`;
    const prevCount = seenCodes.get(key) ?? 0;
    seenCodes.set(key, prevCount + 1);
    if (prevCount >= 1) {
      status = 'FLAGGED';
      fair = 0;
      reasons.push('Duplicate line item billed more than once');
    }

    // 2. CPT Unbundling check
    const unbundled = UNBUNDLED_PAIRS[code];
    if (unbundled && allCodes.has(unbundled.parent)) {
      status = 'FLAGGED';
      fair = 0;
      reasons.push(`Unbundled CPT charge: ${unbundled.label}`);
    }

    // 3. Junk / phantom surcharge check
    const lowerDesc = descPart.toLowerCase();
    if (JUNK_FEE_KEYWORDS.some((kw) => lowerDesc.includes(kw))) {
      status = 'FLAGGED';
      fair = 0;
      reasons.push('Disputable administrative / junk surcharge');
    }

    // 4. Benchmark markup check (> 2.2x reference rate)
    const ref = REFERENCE_BENCHMARKS[code];
    if (ref && billed > ref.fair * 2.2 && status === 'OK') {
      status = 'FLAGGED';
      fair = ref.fair;
      reasons.push(`Billed ${(billed / ref.fair).toFixed(1)}x above $${ref.fair} benchmark (${ref.label})`);
    }

    // 5. Out-of-network emergency surprise check
    if (
      billCategory === 'MEDICAL' &&
      (lowerDesc.includes('out-of-network') || lowerDesc.includes('out of network'))
    ) {
      status = 'FLAGGED';
      fair = Math.round(billed * 0.4 * 100) / 100;
      reasons.push('Potential No Surprises Act balance-billing violation');
    }

    const savings = Math.max(0, Math.round((billed - fair) * 100) / 100);
    items.push({
      lineNumber: items.length + 1,
      description: descPart || `Line ${idx + 1}`,
      code,
      billed,
      fairEstimate: fair,
      savings,
      status,
      flagReason: reasons.length > 0 ? reasons.join('; ') : undefined,
    });
  }

  const effectiveTotal = statedTotal && statedTotal > 0 ? statedTotal : Math.round(sumBilled * 100) / 100;
  const mathDelta = Math.round((effectiveTotal - sumBilled) * 100) / 100;
  if (Math.abs(mathDelta) > 0.01 && items.length > 0 && mathDelta > 0) {
    items.push({
      lineNumber: items.length + 1,
      description: 'Unexplained Invoice Math Discrepancy (Stated Total > Sum of Lines)',
      code: 'MATH-ERR',
      billed: mathDelta,
      fairEstimate: 0,
      savings: mathDelta,
      status: 'FLAGGED',
      flagReason: `Invoice total ($${effectiveTotal.toFixed(2)}) exceeds sum of line items ($${sumBilled.toFixed(2)}) by $${mathDelta.toFixed(2)}`,
    });
  }

  const flaggedItems = items.filter((i) => i.status === 'FLAGGED');
  const potentialSavings = Math.round(items.reduce((acc, i) => acc + i.savings, 0) * 100) / 100;
  const fairEstimate = Math.max(0, Math.round((effectiveTotal - potentialSavings) * 100) / 100);

  const bulletList = flaggedItems.length
    ? flaggedItems
        .map(
          (f) =>
            `- Line ${f.lineNumber} (${f.code} — ${f.description}): Billed $${f.billed.toFixed(2)} | Fair/Expected $${f.fairEstimate.toFixed(2)} | Reason: ${f.flagReason}`
        )
        .join('\n')
    : '- No billing discrepancies detected; requesting standard itemized CPT/rate verification.';

  const protectionNote =
    billCategory === 'MEDICAL'
      ? 'Under the federal No Surprises Act and standard itemized billing rules, please pause collections and issue a corrected itemized statement.'
      : 'Under the Fair Credit Billing Act and consumer billing transparency standards, please audit these charges and credit the overbilled amount.';

  const disputeLetter = [
    `Date: ${new Date().toISOString().slice(0, 10)}`,
    `To: Billing & Dispute Resolution Department — ${providerName}`,
    `Subject: Formal Billing Dispute & Request for Itemized Adjustment`,
    '',
    `Dear ${providerName} Billing Team,`,
    '',
    `I am writing to formally dispute charges totaling $${potentialSavings.toFixed(2)} on my recent statement (total billed: $${effectiveTotal.toFixed(2)}). After an itemized audit, the following ${flaggedItems.length} charge(s) require review and adjustment:`,
    '',
    bulletList,
    '',
    protectionNote,
    `Requested Adjusted Balance: $${fairEstimate.toFixed(2)} (Savings/Credit Requested: $${potentialSavings.toFixed(2)}).`,
    '',
    'Please respond in writing within 30 days with an updated statement.',
    '',
    'Sincerely,',
    '[Your Name / Account Holder]',
  ].join('\n');

  return {
    totalBilled: effectiveTotal,
    fairEstimate,
    potentialSavings,
    flaggedCount: flaggedItems.length,
    lineItemsJson: JSON.stringify(items),
    disputeLetter,
  };
};
