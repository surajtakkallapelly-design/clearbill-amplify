import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { auditBill } from './functions/audit-bill/resource';

defineBackend({
  auth,
  data,
  storage,
  auditBill,
});
