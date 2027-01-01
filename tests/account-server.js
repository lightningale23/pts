// The account server's code (worker/presence/src/accounts.js) with Maps for Cloudflare's storage, for tests.
import { Directory, Account } from '../worker/presence/src/accounts.js';

const storage = () => {
  const m = new Map();
  return {
    m, get: async k => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); },
    delete: async k => m.delete(k), deleteAll: async () => m.clear(),
  };
};
export function server({ env = {}, now = () => Date.now(), getKeys, getPicture = async () => null } = {}) {
  const objects = new Map(), sent = [], closed = [];
  const account = uid => {
    if (!objects.has(uid)) {
      objects.set(uid, new Account({ storage: storage(), env, directory: () => dir, account, now, getKeys, getPicture,
        sockets: { send: (m, tab) => sent.push([uid, m, tab]), close: h => closed.push(h) } }));
    }
    return objects.get(uid);
  };
  const dir = new Directory({ storage: storage(), env, account, now, getKeys });
  const open = (what, body, from = {}) => dir.handle(`/account/${what}`, body, { ip: '1.1.1.1', ua: '', ...from });
  const mine = (token, what, body = {}) => account(token.split('.')[0]).handle(`/account/${what}`, { ...body, token });
  return { dir, account, objects, sent, closed, open, mine };
}
