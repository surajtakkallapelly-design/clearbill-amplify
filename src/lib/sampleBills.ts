export interface SampleBill {
  id: string;
  label: string;
  providerName: string;
  billCategory: 'MEDICAL' | 'TELECOM' | 'UTILITY' | 'INSURANCE';
  statedTotal: number;
  billText: string;
}

export const SAMPLE_BILLS: SampleBill[] = [
  {
    id: 'medical-er',
    label: 'Medical — ER Visit ($2,485)',
    providerName: 'City General Medical Center',
    billCategory: 'MEDICAL',
    statedTotal: 2485.0,
    billText: `99284 Emergency Room Visit Level 4 - $1450.00
71046 Chest X-Ray 2 Views - $280.00
71046 Chest X-Ray 2 Views - $280.00
80053 Comprehensive Metabolic Panel - $85.00
82947 Glucose Quantitative (Unbundled) - $42.00
Out-of-Network Physician Balance Fee - $283.00
Hospital Facility Surcharge - $65.00`,
  },
  {
    id: 'telecom-fiber',
    label: 'Telecom — Fiber & Mobile ($214.95)',
    providerName: 'MetroNet Fiber & Wireless',
    billCategory: 'TELECOM',
    statedTotal: 214.95,
    billText: `Gigabit Fiber Internet Monthly Plan - $79.00
5G Unlimited Mobile Line - $55.00
5G Unlimited Mobile Line - $55.00
Administrative Convenience Fee - $14.95
Paper Statement Fee - $5.00`,
  },
  {
    id: 'utility-electric',
    label: 'Utility — Electric & Gas ($342.50)',
    providerName: 'NorthStar Energy Co.',
    billCategory: 'UTILITY',
    statedTotal: 342.5,
    billText: `Residential Electric Usage 940 kWh - $168.00
Natural Gas Delivery & Supply - $94.50
Regulatory Recovery Fee - $35.00
Account Maintenance Fee - $18.00`,
  },
];
