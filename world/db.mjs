import postgres from 'postgres';
const { DATABASE_URL } = process.env;
// Some hosts give a socket folder in ?host= and no host name, which new URL() refuses, printing the address and its password. So the address is taken apart with care and never shown.
const socket = decodeURIComponent(/[?&]host=(\/[^&]*)/.exec(DATABASE_URL || '')?.[1] || '');
/** The database, or null if no address is set. */
export const sql = DATABASE_URL ? postgres(DATABASE_URL, { max: 4, connect_timeout: 10, idle_timeout: 60, onnotice() {}, ...(socket ? { path: socket + '/.s.PGSQL.5432' } : {}) }) : null;
