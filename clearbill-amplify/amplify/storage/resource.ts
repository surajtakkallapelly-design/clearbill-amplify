import { defineStorage } from '@aws-amplify/backend';

export const storage = defineStorage({
  name: 'clearbillReceipts',
  access: (allow) => ({
    'private/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
    ],
    'public/samples/*': [
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
    ],
  }),
});
