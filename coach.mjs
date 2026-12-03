import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { hashPassword, run, one } from "./db.mjs";
let hidden = false;
const output = new Writable({
  write(chunk, enc, done) {
    if (!hidden) process.stdout.write(chunk, enc);
    done();
  },
});
const input = createInterface({
  input: process.stdin,
  output,
  terminal: process.stdin.isTTY,
});
try {
  const name = (await input.question("Nome do coach: ")).trim();
  const email = (await input.question("E-mail: ")).trim().toLowerCase();
  process.stdout.write("Senha (mínimo de 12 caracteres): ");
  hidden = true;
  const password = await input.question("");
  hidden = false;
  console.log();
  if (
    !name ||
    name.length > 120 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 12 ||
    password.length > 256
  )
    throw Error("Confira nome, e-mail e senha.");
  if (one("SELECT id FROM users WHERE email=?", email))
    throw Error("E-mail já cadastrado.");
  run(
    "INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)",
    name,
    email,
    await hashPassword(password),
    "coach",
  );
  console.log("Coach cadastrado.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  input.close();
}
