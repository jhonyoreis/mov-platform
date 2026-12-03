import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const dir = await mkdtemp(join(tmpdir(), "mov-test-"));
process.env.MOV_DB = join(dir, "test.sqlite");
const { run, db, hashPassword } = await import("../db.mjs");
const pass = randomUUID();
let base, child;
before(async () => {
  for (const email of ["coach@test.invalid", "other@test.invalid"])
    run(
      "INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)",
      "Coach",
      email,
      await hashPassword(pass),
      "coach",
    );
  child = spawn(process.execPath, ["server.mjs"], {
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  base = (await once(child.stdout, "data"))[0]
    .toString()
    .match(/http:\/\/\S+/)[0];
});
after(async () => {
  if (child) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
  db.close();
  await rm(dir, { recursive: true, force: true });
});
async function api(action, body = {}, cookie = "", expected = 200) {
  const r = await fetch(base + "/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  assert.equal(r.status, expected, action + " " + JSON.stringify(d));
  return { d, cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
test("Coach, convite individual, publicação, encontros, materiais, conversa, progresso e isolamento", async () => {
  await api("me", {}, "", 401);
  const coach = (
    await api("login", { email: "coach@test.invalid", password: pass })
  ).cookie;
  const other = (
    await api("login", { email: "other@test.invalid", password: pass })
  ).cookie;
  const g = (await api("createGroup", { name: "Grupo A" }, coach)).d.id;
  const h = (await api("createGroup", { name: "Grupo B" }, other)).d.id;
  const A = (a, b = {}, s = coach, code = 200) =>
    api(a, { gid: g, ...b }, s, code);
  const mail = "aluno@test.invalid";
  const { code } = (await A("invite", { email: mail })).d;
  const account = { name: "Aluno", email: mail, password: pass, token: code };
  await api("accept", { ...account, email: "wrong@test.invalid" }, "", 400);
  const student = (await api("accept", account)).cookie;
  const outsiderEmail = "outra-aluna@test.invalid";
  const secondInvite = (
    await api("invite", { gid: h, email: outsiderEmail }, other)
  ).d.code;
  const outsider = (
    await api("accept", {
      ...account,
      email: outsiderEmail,
      token: secondInvite,
    })
  ).cookie;
  await A("board", {}, outsider, 404);
  await api("accept", account, "", 400);
  const lesson = (
    await A("saveLesson", {
      title: "Atenção",
      module: "Foco",
      description: "",
      chapters: [{ seconds: 21600, title: "Final" }],
    })
  ).d.id;
  await A("attach", {
    lesson,
    name: "leitura.txt",
    data: Buffer.from("texto").toString("base64"),
  });
  const file = (await A("detail", { lesson })).d.files[0];
  const download = (s) =>
    fetch(base + "/file/" + file.id, { headers: { Cookie: s } });
  await A("detail", { lesson }, student, 404);
  assert.equal((await download(student)).status, 404);
  await A("publish", { lesson, publish: true });
  assert.equal(
    (await A("detail", { lesson }, student)).d.chapters[0].seconds,
    21600,
  );
  assert.equal(await (await download(student)).text(), "texto");
  await A("event", {
    title: "Ao vivo",
    url: "https://example.org/sala",
    starts: Date.now() + 3000,
    lesson,
  });
  assert.equal((await A("board", {}, student)).d.events[0].lesson, lesson);
  await A("progress", { lesson, seconds: 14567 }, student);
  const device = (await api("login", { email: mail, password: pass })).cookie;
  assert.equal((await A("detail", { lesson }, device)).d.seconds, 14567);
  await A("post", { body: "Olá!" }, student);
  await A("post", { lesson, seconds: 123, body: "Como praticar?" }, student);
  const [q] = (await A("posts", { pending: true })).d;
  assert.equal(q.seconds, 123);
  await A("answer", { post: q.id, answer: "Experimente hoje." });
  assert.equal((await A("posts", { pending: true })).d.length, 0);
  assert.equal(
    (await A("posts", {}, student)).d[0].answer,
    "Experimente hoje.",
  );
  for (const [action, body] of [
    ["board", {}],
    ["posts", {}],
    ["detail", { lesson }],
    ["play", { lesson }],
    ["progress", { lesson, seconds: 3 }],
    ["upload", { lesson }],
    ["roster", {}],
  ])
    await A(action, body, other, 404);
  for (const action of ["detail", "play", "upload", "status"])
    await api(action, { gid: h, lesson }, other, 404);
  assert.equal((await download(other)).status, 404);
  assert.equal((await download(outsider)).status, 404);
  for (const action of [
    "detail",
    "play",
    "status",
    "progress",
    "posts",
    "post",
  ])
    await A(action, { lesson, body: "Teste", seconds: 3 }, outsider, 404);
  await A("publish", { lesson, publish: false }, student, 403);
  await A("upload", { lesson }, student, 403);
  await api("createGroup", { name: "X" }, student, 403);
  await A("publish", { lesson, publish: false });
  assert.equal((await A("posts", {}, student)).d.length, 1);
  assert.equal((await A("board", {}, student)).d.events[0].lesson, null);
  const [{ id: user }] = (await A("roster")).d.members;
  await A("remove", { user });
  await A("board", {}, device, 404);
  assert.equal((await download(student)).status, 404);
  await api("logout", {}, student);
  await api("me", {}, student, 401);
});
