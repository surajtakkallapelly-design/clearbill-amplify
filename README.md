# ClearBill — Itemized Bill Auditor & Dispute Assistant

Built for the **AWS Amplify your Ideas Competition** (`#daily-life-enhancement`).

ClearBill helps everyday consumers audit medical, telecom, utility, and insurance bills in seconds—detecting duplicate charges, unexplained invoice math discrepancies, junk administrative fees, 2.2x+ CPT benchmark markups, and potential *No Surprises Act* balance-billing issues—then generates a ready-to-send formal dispute letter and saves audits to Amazon DynamoDB.

## AWS Amplify Gen2 Architecture

- **Frontend:** React + TypeScript + Vite (`src/App.tsx`), hosted on **AWS Amplify Hosting**
- **Authentication:** **Amazon Cognito** (`amplify/auth/resource.ts`) with email/password sign-in + instant Public Demo Mode
- **Data & API:** **AWS AppSync (GraphQL)** + **Amazon DynamoDB** (`amplify/data/resource.ts`) storing `BillAudit` records with dual authorization (`allow.owner()` + `allow.publicApiKey()`)
- **Audit Engine:** **AWS Lambda** (`amplify/functions/audit-bill/handler.ts`) exposed as a typed AppSync custom query (`auditBill`)
- **Storage:** **Amazon S3** (`amplify/storage/resource.ts`) for per-user private receipt uploads (`private/{entity_id}/*`)

## Run Locally

### Prerequisites
- Node.js `>= 20.x` and npm `>= 10.x`
- AWS CLI v2 authenticated (`aws login` or `aws configure`)

### Steps
```bash
git clone https://github.com/surajtakkallapelly-design/clearbill-amplify.git
cd clearbill-amplify
npm install

# Deploy personal Amplify Gen2 sandbox & generate amplify_outputs.json
npx ampx sandbox --once

# Start local dev server
npm run dev
```

*(Note: If running on Node.js 25+, set `NODE_OPTIONS="--no-experimental-webstorage"` when running `npx ampx`.)*

## Deploy to AWS Amplify Hosting

1. Connect this GitHub repository in the **AWS Amplify Console** (`Create new app` -> `GitHub`).
2. Amplify automatically uses `amplify.yml` to run `npx ampx pipeline-deploy` and `npm run build`, serving `dist/`.

## Estimated Running Cost (Amplify Free Tier)

- **Amplify Hosting, Cognito, AppSync, DynamoDB, Lambda, S3:** **$0.00 / month** within AWS Free Tier limits (~$0.50–$2.00/month at ~10,000 bill audits/month).

## License

MIT-0 (see [LICENSE](./LICENSE)).
