import { createHash } from "node:crypto";

const api = "https://video.bunnycdn.com";
const hash = (value) => createHash("sha256").update(value).digest("hex");
const expiresIn = (seconds) => String(Math.floor(Date.now() / 1000) + seconds);
const videoError = (status, message) =>
  Object.assign(new Error(message), { status });

export function videoConfigured() {
  return (
    /^\d+$/.test(process.env.BUNNY_LIBRARY_ID || "") &&
    Boolean(process.env.BUNNY_API_KEY && process.env.BUNNY_EMBED_KEY)
  );
}

function settings() {
  if (!videoConfigured())
    throw videoError(503, "Configure o Bunny Stream para usar o vídeo.");
  return {
    library: process.env.BUNNY_LIBRARY_ID,
    key: process.env.BUNNY_API_KEY,
    embed: process.env.BUNNY_EMBED_KEY,
  };
}

function verifyId(id) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    throw videoError(
      502,
      "O serviço retornou um identificador de vídeo inválido.",
    );
  }
}

async function request(path, options = {}) {
  const { library, key } = settings();
  try {
    const response = await fetch(`${api}/library/${library}/videos${path}`, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        AccessKey: key,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    });
    if (response.ok) return await response.json();
  } catch {
    // Provider errors can contain signed URLs. Return only the local error below.
  }
  throw videoError(
    502,
    "Falha na comunicação com o Bunny Stream. Verifique a configuração e tente novamente.",
  );
}

export async function createUpload(title) {
  const video = await request("", {
    method: "POST",
    body: JSON.stringify({ title }),
  });
  verifyId(video.guid);
  return { id: video.guid };
}

export function uploadTicket(id) {
  verifyId(id);
  const { library, key } = settings();
  const expiry = expiresIn(24 * 3600);
  return {
    endpoint: api + "/tusupload",
    headers: {
      LibraryId: library,
      VideoId: id,
      AuthorizationExpire: expiry,
      AuthorizationSignature: hash(library + key + expiry + id),
    },
  };
}

const states = [
  "Aguardando envio ou processamento",
  "Analisando vídeo",
  "Codificando",
  "Pronto",
  "Resolução disponível",
  "Falha na codificação",
  "Enviando",
  "Envio concluído",
  "Falha no envio",
];

export async function videoStatus(id) {
  verifyId(id);
  const video = await request("/" + id);
  return {
    ready: video.status === 3 || video.status === 4,
    state: states[video.status] ?? "Aguardando atualização",
    progress: Math.max(0, Math.min(100, Number(video.encodeProgress) || 0)),
  };
}

export function playbackTicket(id) {
  verifyId(id);
  const { library, embed } = settings();
  const expiry = expiresIn(10 * 60);
  const url = new URL(
    `https://player.mediadelivery.net/embed/${library}/${id}`,
  );
  url.search = new URLSearchParams({
    token: hash(embed + id + expiry),
    expires: expiry,
    autoplay: "false",
    preload: "metadata",
  });
  return { url: url.href };
}
