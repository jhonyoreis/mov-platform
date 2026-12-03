import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

const file = process.env.MOV_DB || "data/mov.sqlite";
mkdirSync(dirname(file), { recursive: true });
export const db = new DatabaseSync(file);
db.exec(`
PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL,role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS groups(id INTEGER PRIMARY KEY,name TEXT NOT NULL,owner INTEGER REFERENCES users(id));
CREATE TABLE IF NOT EXISTS members(gid INTEGER REFERENCES groups(id),user INTEGER REFERENCES users(id),PRIMARY KEY(gid,user));
CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY,gid INTEGER REFERENCES groups(id),email TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY,gid INTEGER REFERENCES groups(id),title TEXT NOT NULL,module TEXT NOT NULL,description TEXT NOT NULL,chapters TEXT NOT NULL,published INTEGER DEFAULT 0, publishedAt INTEGER, video TEXT);
CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY,lesson INTEGER REFERENCES lessons(id),name TEXT NOT NULL,bytes BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,gid INTEGER REFERENCES groups(id),title TEXT NOT NULL,starts INTEGER NOT NULL,url TEXT NOT NULL,lesson INTEGER REFERENCES lessons(id));
CREATE TABLE IF NOT EXISTS progress(user INTEGER REFERENCES users(id),lesson INTEGER REFERENCES lessons(id),seconds REAL NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(user,lesson));
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY,gid INTEGER REFERENCES groups(id),user INTEGER REFERENCES users(id),body TEXT NOT NULL,created INTEGER NOT NULL,lesson INTEGER REFERENCES lessons(id),seconds REAL,answer TEXT);
CREATE INDEX IF NOT EXISTS posts_by_group ON posts(gid,id);
`);
export const one = (sql, ...args) => db.prepare(sql).get(...args);
export const all = (sql, ...args) => db.prepare(sql).all(...args);
export const run = (sql, ...args) => db.prepare(sql).run(...args);
export const token = () => randomBytes(32).toString("hex");
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
const derive = promisify(scrypt);
export async function hashPassword(
  password,
  salt = randomBytes(16).toString("hex"),
) {
  const key = await derive(password, salt, 64);
  return salt + "." + key.toString("hex");
}
export async function matches(password, hash) {
  const actual = await hashPassword(password, hash.split(".")[0]);
  return timingSafeEqual(Buffer.from(actual), Buffer.from(hash));
}
export function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
