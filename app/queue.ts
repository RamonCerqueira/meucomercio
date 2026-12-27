export type Ticket = {
  key: string;
  owner: string;
  encoded: string;
  when: number;
  amount: number;
  opening: number;
};
async function transaction<T>(
  access: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("mc-pdv", 1);
    r.onupgradeneeded = () => {
      r.result
        .createObjectStore("tickets", { keyPath: "key" })
        .createIndex("owner", "owner");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("tickets", "readwrite");
      const result = access(tx.objectStore("tickets"));
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export const list = (owner: string): Promise<Ticket[]> =>
  transaction((s) => s.index("owner").getAll(owner)).then((a) =>
    a.sort((x, y) => x.when - y.when),
  );
export const enqueue = (t: Ticket) => transaction((s) => s.put(t));
export const remove = (key: string) => transaction((s) => s.delete(key));
