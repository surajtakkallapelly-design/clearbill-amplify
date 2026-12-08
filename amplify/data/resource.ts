import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { auditBill } from '../functions/audit-bill/resource';

const schema = a.schema({
  BillAudit: a
    .model({
      providerName: a.string().required(),
      billCategory: a.enum(['MEDICAL', 'UTILITY', 'INSURANCE', 'TELECOM']),
      totalBilled: a.float().required(),
      fairEstimate: a.float().required(),
      potentialSavings: a.float().required(),
      flaggedCount: a.integer().required(),
      status: a.enum(['AUDITED', 'DISPUTE_DRAFTED', 'SUBMITTED', 'RESOLVED']),
      lineItemsJson: a.string().required(),
      disputeLetter: a.string().required(),
      receiptPath: a.string(),
    })
    .authorization((allow) => [
      allow.owner(),
      allow.publicApiKey().to(['read', 'create', 'update', 'delete']),
    ]),

  auditBill: a
    .query()
    .arguments({
      providerName: a.string().required(),
      billCategory: a.string().required(),
      billText: a.string().required(),
      statedTotal: a.float(),
    })
    .returns(
      a.customType({
        totalBilled: a.float().required(),
        fairEstimate: a.float().required(),
        potentialSavings: a.float().required(),
        flaggedCount: a.integer().required(),
        lineItemsJson: a.string().required(),
        disputeLetter: a.string().required(),
      })
    )
    .handler(a.handler.function(auditBill))
    .authorization((allow) => [allow.publicApiKey(), allow.authenticated()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'apiKey',
    apiKeyAuthorizationMode: {
      expiresInDays: 365,
    },
  },
});
