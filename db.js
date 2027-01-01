// db.js — the ONLY file that talks to Firebase.
//
// index.html never imports Firebase; it calls the functions on window.DB below.
// This file is an ES module, so it can't be seen by index.html's inline onclick
// handlers directly — it publishes its API as window.DB and fires a "db-ready"
// event once loaded.
//
// Firestore layout (see firestore.rules for who may write what):
//   config/app                                { activeEraNumber, activeSeasonNumber }  (the rules use these)
//   config/colours                            { colours: { playerName: colourId } }  chip colour per player
//   eras/{eraId}                              { name, number }          the highest number is the live chapter, the rest are archived
//   eras/{eraId}/seasons/s{n}                 { name, number, system }  system: leftover field, not used by
//                                             the app; firestore.rules still require "pnl" on new seasons
//   eras/{eraId}/seasons/s{n}/sessions/{id}   { seq, name, date, results:[{player,buyin,final}], deleted? }
//                                             deleted:true = "deleted" in the app; kept so it can be restored
//   players/{name}                            { name }

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, writeBatch, updateDoc, setDoc, deleteField,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Public web config — safe to publish; access is controlled by firestore.rules.
const firebaseConfig = {
  apiKey: "AIzaSyDoIwut-FYHuSq_xm1iBNiu7T25uaU8AeI",
  authDomain: "poker-dashboard-bf0db.firebaseapp.com",
  projectId: "poker-dashboard-bf0db",
  storageBucket: "poker-dashboard-bf0db.firebasestorage.app",
  messagingSenderId: "369133846377",
  appId: "1:369133846377:web:6307c18dfc9d76fef747f8",
};

const db = getFirestore(initializeApp(firebaseConfig));
let LIVE_ERA = null; // the newest era, set by loadAll(): the only one the app ever writes to

// ── Reads ────────────────────────────────────────────────────────────────

// Sessions of one season, in play order, split into the live ones and the ones marked deleted.
async function loadSessions(eraId, seasonId) {
  const snap = await getDocs(collection(db, "eras", eraId, "seasons", seasonId, "sessions"));
  const all = snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id));
  return { sessions: all.filter(s => s.deleted !== true), deleted: all.filter(s => s.deleted === true) };
}

// Sessions of one season, in play order. Sessions marked deleted are left out.
async function loadSeason(eraId, seasonId) {
  return (await loadSessions(eraId, seasonId)).sessions;
}

// One era with all its seasons and their sessions. Each season also gets `deleted`: its sessions
// marked deleted (for More → Recently deleted).
async function loadEra(eraId) {
  const [eraSnap, seasonsSnap] = await Promise.all([
    getDoc(doc(db, "eras", eraId)),
    getDocs(collection(db, "eras", eraId, "seasons")),
  ]);
  if (!eraSnap.exists()) throw new Error(`Era ${eraId} not found`);
  const seasons = await Promise.all(seasonsSnap.docs.map(async s => ({
    id: s.id, ...s.data(), ...await loadSessions(eraId, s.id),
  })));
  seasons.sort((a, b) => a.number - b.number);
  return { id: eraId, ...eraSnap.data(), seasons };
}

// Every era, oldest first, as { "era-1": {...}, "era-2": {...}, … }. The newest becomes the live one.
async function loadEras() {
  const snap = await getDocs(collection(db, "eras"));
  const ids = snap.docs.sort((a, b) => a.data().number - b.data().number).map(d => d.id);
  if (!ids.length) throw new Error("No eras found in Firestore");
  const eras = await Promise.all(ids.map(loadEra));
  LIVE_ERA = ids.at(-1);
  return Object.fromEntries(ids.map((id, i) => [id, eras[i]]));
}

// Everything the app needs at start-up.
async function loadAll() {
  const [cfgSnap, eras, players, coloursSnap] = await Promise.all([
    getDoc(doc(db, "config", "app")),
    loadEras(),
    loadPlayers(),
    getDoc(doc(db, "config", "colours")),
  ]);
  if (!cfgSnap.exists()) throw new Error("config/app not found in Firestore");
  const colours = coloursSnap.exists() ? (coloursSnap.data().colours || {}) : {};
  return { activeSeasonNumber: cfgSnap.data().activeSeasonNumber, eras, players, colours };
}

async function loadPlayers() {
  const snap = await getDocs(collection(db, "players"));
  return snap.docs.map(d => d.id).sort((a, b) => a.localeCompare(b));
}

// ── Writes (live era only) ──────────────────────────────────────────────────

// Add (no session.id) or overwrite (session.id set) a session in a season of the live era.
// Also records any new player names, and if `colours` is given saves the full
// player→colour map in the same write (used when a new player joins). Returns the session's id.
async function saveSession(seasonId, session, colours) {
  const sessions = collection(db, "eras", LIVE_ERA, "seasons", seasonId, "sessions");
  const ref = session.id ? doc(sessions, session.id) : doc(sessions); // doc(sessions) = new random id
  const data = {
    seq: session.seq,
    name: session.name,
    date: session.date,
    results: session.results.map(r => ({ player: r.player, buyin: r.buyin, final: r.final })),
  };
  const batch = writeBatch(db);
  batch.set(ref, data);
  for (const r of data.results) batch.set(doc(db, "players", r.player), { name: r.player });
  if (colours) batch.set(doc(db, "config", "colours"), { colours });
  await batch.commit();
  return ref.id;
}

// "Delete" only marks the session deleted: the app stops showing it, but it stays in
// Firestore so it can be restored (More → Recently deleted, which calls restoreSession).
async function deleteSession(seasonId, sessionId) {
  await updateDoc(doc(db, "eras", LIVE_ERA, "seasons", seasonId, "sessions", sessionId), { deleted: true });
}

// Undo a delete: remove the `deleted` mark so the session shows again.
async function restoreSession(seasonId, sessionId) {
  await updateDoc(doc(db, "eras", LIVE_ERA, "seasons", seasonId, "sessions", sessionId), { deleted: deleteField() });
}

// Save the whole player→colour-id map (the rules check every id is a palette colour and none repeat).
async function saveColours(colours) {
  await setDoc(doc(db, "config", "colours"), { colours });
}

// Start the live era's season number currentNumber+1 and make it the active one, in one atomic write.
async function startNewSeason(currentNumber) {
  const number = currentNumber + 1;
  const season = { name: `Season ${number}`, number, system: "pnl" };
  const batch = writeBatch(db);
  batch.set(doc(db, "eras", LIVE_ERA, "seasons", `s${number}`), season);
  batch.update(doc(db, "config", "app"), { activeSeasonNumber: number });
  await batch.commit();
  return { id: `s${number}`, ...season, sessions: [], deleted: [] };
}

// Start era number currentNumber+1 with an empty Season 1 and make it the live one, in one atomic
// write. The era before it can't be written to any more (firestore.rules).
async function startNewChapter(currentNumber) {
  const number = currentNumber + 1, id = `era-${number}`;
  const era = { name: `Era ${number}`, number };
  const season = { name: "Season 1", number: 1, system: "pnl" };
  const batch = writeBatch(db);
  batch.set(doc(db, "eras", id), era);
  batch.set(doc(db, "eras", id, "seasons", "s1"), season);
  batch.update(doc(db, "config", "app"), { activeEraNumber: number, activeSeasonNumber: 1 });
  await batch.commit();
  LIVE_ERA = id;
  return { id, ...era, seasons: [{ id: "s1", ...season, sessions: [], deleted: [] }] };
}

window.DB = { loadAll, loadEra, loadSeason, loadPlayers, saveSession, deleteSession, restoreSession, startNewSeason, startNewChapter, saveColours };
window.dispatchEvent(new Event("db-ready"));
