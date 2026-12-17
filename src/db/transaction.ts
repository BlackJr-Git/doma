import type { Db } from "./driver";

const files = new WeakMap<Db, Promise<unknown>>();
const contextes = new WeakSet<Db>();

export async function atomique<T>(db: Db, action: (transaction: Db) => Promise<T>): Promise<T> {
  if (contextes.has(db)) return action(db);
  const avant = files.get(db) ?? Promise.resolve();
  const operation = avant.catch(() => undefined).then(async () => {
    let resultat!: T;
    const transaction: Db = {
      execAsync: db.execAsync.bind(db),
      runAsync: db.runAsync.bind(db),
      getAllAsync: db.getAllAsync.bind(db),
      getFirstAsync: db.getFirstAsync.bind(db),
      withTransactionAsync: async (fn) => fn(),
    };
    contextes.add(transaction);
    await db.withTransactionAsync(async () => { resultat = await action(transaction); });
    return resultat;
  });
  files.set(db, operation);
  try { return await operation; }
  finally { if (files.get(db) === operation) files.delete(db); }
}

export function commande<A extends unknown[], T>(action: (db: Db, ...args: A) => Promise<T>) {
  return (db: Db, ...args: A): Promise<T> => atomique(db, (transaction) => action(transaction, ...args));
}
