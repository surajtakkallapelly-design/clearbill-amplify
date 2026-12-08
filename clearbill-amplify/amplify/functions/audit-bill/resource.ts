import { defineFunction } from '@aws-amplify/backend';

export const auditBill = defineFunction({
  name: 'audit-bill',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 256,
});
