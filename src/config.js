import 'dotenv/config';

const owner = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');

export const config = {
  botName: process.env.BOT_NAME || 'SPECTER-BOT',
  ownerNumber: owner,
  ownerName: process.env.OWNER_NAME || 'Owner',
  
  groupId: process.env.GROUP_ID || '',
  sessionDir: 'sessions',
  usersDb: 'src/database/users.json'
};
