import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  videoConfigured,
  createUpload,
  uploadTicket,
  playbackTicket,
  videoStatus,
} from "../video.mjs";
import { uploadVideo } from "../public/video.js";

const digest = (input) => createHash("sha256").update(input).digest("hex");

test("Criação, assinatura e processamento no adaptador Bunny", async (t) => {
  const id = randomUUID();
  const apiKey = randomUUID();
  const embedKey = randomUUID();
  const oldEnv = process.env;
  process.env = {
    ...oldEnv,
    BUNNY_LIBRARY_ID: "10",
    BUNNY_API_KEY: apiKey,
    BUNNY_EMBED_KEY: embedKey,
  };
  t.after(() => {
    process.env = oldEnv;
  });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.headers.AccessKey, apiKey);
    if (init.method === "POST") {
      assert.equal(JSON.parse(init.body).title, "Aula de teste");
      assert.equal(url, "https://video.bunnycdn.com/library/10/videos");
      return Response.json({ guid: id });
    }
    assert.equal(url, "https://video.bunnycdn.com/library/10/videos/" + id);
    return Response.json({ status: 3, encodeProgress: 100 });
  });
  assert.deepEqual(await createUpload("Aula de teste"), { id });
  const { headers } = uploadTicket(id);
  assert.equal(
    headers.AuthorizationSignature,
    digest("10" + apiKey + headers.AuthorizationExpire + id),
  );
  const url = new URL(playbackTicket(id).url);
  assert.equal(
    url.searchParams.get("token"),
    digest(embedKey + id + url.searchParams.get("expires")),
  );
  assert.deepEqual(await videoStatus(id), {
    ready: true,
    state: "Pronto",
    progress: 100,
  });
  delete process.env.BUNNY_EMBED_KEY;
  assert.equal(videoConfigured(), false);
  assert.throws(() => playbackTicket(id), { status: 503 });
});

test("Upload retoma no bloco confirmado após interrupção e nova seleção do arquivo", async (t) => {
  const cache = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      setItem: (k, v) => cache.set(k, v),
      getItem: (k) => cache.get(k),
      removeItem: (k) => cache.delete(k),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  const ticket = {
    endpoint: "https://video.bunnycdn.com/tusupload",
    headers: { LibraryId: "10", VideoId: randomUUID() },
  };
  const file = new File([new Uint8Array(10 * 1024 * 1024)], "sessão.mp4", {
    type: "video/mp4",
  });
  let creations = 0;
  let offset = 0;
  let resume = false;
  let lookups = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.headers["Tus-Resumable"], "1.0.0");
    if (init.method === "POST") {
      creations++;
      return new Response(null, {
        status: 201,
        headers: { Location: "/tusupload/test" },
      });
    }
    assert.equal(url, ticket.endpoint + "/test");
    if (init.method === "HEAD") {
      lookups++;
      return new Response(null, {
        headers: {
          "Upload-Offset": String(offset),
          "Upload-Length": String(file.size),
        },
      });
    }
    assert.equal(init.method, "PATCH");
    assert.equal(Number(init.headers["Upload-Offset"]), offset);
    if (offset && !resume) return new Response(null, { status: 401 });
    offset += init.body.size;
    return new Response(null, {
      status: 204,
      headers: { "Upload-Offset": String(offset) },
    });
  });
  await assert.rejects(uploadVideo(file, ticket), { status: 401 });
  assert.equal(cache.size, 1);
  assert.equal(offset, 8 * 1024 * 1024);
  await assert.rejects(
    uploadVideo(new File(["other"], "outro.mp4"), ticket),
    /arquivo original/,
  );
  resume = true;
  const progress = [];
  await uploadVideo(file, ticket, (p) => progress.push(p));
  assert.equal(creations, 1);
  assert.equal(lookups, 1);
  assert.equal(offset, file.size);
  assert.deepEqual(progress, [80, 100]);
  assert.equal(cache.size, 0);
});
