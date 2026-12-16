/*
 * Storage. Both stores share one shape:
 *   { [personId]: { name, e: { [entryId]: {a: paise, n, d, t} | null } } }
 * Inside Claude the data syncs across devices. Anywhere else it stays in this browser.
 */
(function (root) {
'use strict';

const KEY = 'pricelog.v1';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function localStore() {
  let data = {}, notify = () => {};
  const read = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const emit = () => notify(Object.entries(data).map(([id, p]) => ({ id, ...p })), 'Saved on this device');
  /* Re-read before every change so a second open tab is not overwritten. */
  const change = async fn => { const next = read(); fn(next); localStorage.setItem(KEY, JSON.stringify(next)); data = next; emit(); };
  return {
    subscribe(onData, onError) {
      notify = onData;
      try { data = read(); } catch (e) { return onError('This browser will not let the app read its saved data.'); }
      emit();
      root.addEventListener('storage', e => { if (e.key === KEY) { data = read(); emit(); } });
    },
    addPerson(name, entries) { const id = newId(); return { id, done: change(d => { d[id] = { name, e: entries }; }) }; },
    setEntry(pid, eid, entry) { return change(d => { if (d[pid]) d[pid].e[eid] = entry; }); },
    setPhone(pid, ph) { return change(d => { if (d[pid]) d[pid].ph = ph; }); },
    setDue(pid, due) { return change(d => { if (d[pid]) d[pid].due = due; }); },
    removePerson(pid) { return change(d => { delete d[pid]; }); },
  };
}

async function cloudStore() {
  const [db, user] = await Promise.all([root.claude.use('db'), root.claude.use('user')]);
  const uid = user && await user.id();
  if (!db || !uid) throw new Error('signed-out');
  const col = db.collection('data/users/' + uid);
  const queue = {};
  /* One write at a time per person. */
  const chain = (id, fn) => {
    const next = (queue[id] || Promise.resolve()).then(fn);
    queue[id] = next.catch(() => {});
    return next;
  };
  return {
    subscribe(onData, onError) {
      col.onSnapshot(snap => {
        const people = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (snap.metadata.fromCache && !people.length) return;
        onData(people, snap.metadata.hasPendingWrites ? 'Saving…' : snap.metadata.fromCache ? 'Not synced' : 'Synced');
      }, e => onError('Your data could not be loaded (' + e.code + '). Reload the page.'));
    },
    addPerson(name, entries) { const ref = col.doc(); return { id: ref.id, done: chain(ref.id, () => ref.set({ name, e: entries })) }; },
    setEntry(pid, eid, entry) { return chain(pid, () => col.doc(pid).update({ e: { [eid]: entry } })); },
    setPhone(pid, ph) { return chain(pid, () => col.doc(pid).update({ ph })); },
    setDue(pid, due) { return chain(pid, () => col.doc(pid).update({ due })); },
    removePerson(pid) { return chain(pid, () => col.doc(pid).delete()); },
  };
}

root.PriceLog = Object.assign(root.PriceLog || {}, {
  newId,
  openStore: async () => root.claude ? cloudStore() : localStore(),
});
})(window);
