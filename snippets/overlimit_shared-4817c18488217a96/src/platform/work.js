// Other copies of the game in web workers, for work.rs: each is sent one piece of work at a time (which function, and
// its input as bytes) and sends back the result's bytes. They're made as they're needed, and go when there's been
// nothing to do for a while (each has its own memory).

export const isWorker = () => typeof document === "undefined";

const IDLE = 5_000;
const most = isWorker() ? 0 : Math.min(Math.max((navigator.hardwareConcurrency ?? 4) - 2, 2), window.isTouch ? 2 : 6);

const waiting = [], works = new Map(), workers = [];
let next = 1;

const source = `
  let game;
  onmessage = async ({ data }) => {
    try {
      if (data.glue) {
        game = import(data.glue).then(async (glue) => { await glue.default({ module_or_path: data.module }); return glue; });
        return;
      }
      const out = (await game).overlimit_work(data.runner, data.f, data.input);
      postMessage({ out }, [out.buffer]);
    } catch (e) {
      postMessage({ failed: String(e?.stack ?? e) });
    }
  };`;

// The game's script with the ones it imports, kept by the page: a worker made later needs nothing from the server, which
// may be gone by then.
const copies = new Map();
const kept = (url) => copies.get(url) ?? copies.set(url, copy(url)).get(url);
const copy = async (url) => {
  let text = await (await fetch(url)).text();
  for (const [all, before, from] of [...text.matchAll(/(from\s*|import\s*)["'](\.[^"']+)["']/g)]) {
    text = text.replace(all, `${before}"${await kept(new URL(from, url).href)}"`);
  }
  return URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
};
const glue = isWorker() ? null : kept(document.querySelector("link[rel=modulepreload]").href);

function hire(module) {
  const worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })), { type: "module" });
  let sent = glue.then((glue) => worker.postMessage({ glue, module }));
  const send = (...it) => { sent = sent.then(() => worker.postMessage(...it)); };
  const at = { worker, work: null, send };
  worker.onmessage = ({ data }) => {
    const work = at.work;
    at.work = null;
    if (data.failed) {
      console.error("work failed:", data.failed);
      work.state = 2;
      work.done();
      leave(at); // (whatever state it's in, it's not to be used again)
    } else {
      work.state = 1;
      work.out = data.out;
      work.done();
    }
    hand(module);
  };
  worker.onerror = (e) => {
    console.error("a worker failed:", e.message);
    if (at.work) { at.work.state = 2; at.work.done(); }
    leave(at);
  };
  workers.push(at);
  return at;
}

function leave(at) {
  at.worker.terminate();
  const k = workers.indexOf(at);
  if (k >= 0) workers.splice(k, 1);
}

function hand(module) {
  while (waiting.length) {
    const at = workers.find((w) => !w.work) ?? (workers.length < most ? hire(module) : null);
    if (!at) return;
    clearTimeout(at.idle);
    const work = waiting.shift();
    at.work = work;
    const { asked } = work;
    at.send(asked, [asked.input.buffer]);
    work.asked = null;
  }
  for (const at of workers) {
    if (at.work) continue;
    clearTimeout(at.idle);
    at.idle = setTimeout(() => { if (!at.work) leave(at); }, IDLE);
  }
}

export function begin(module, runner, f, input, quiet) {
  const work = { state: 0, quiet, asked: { runner, f, input } };
  const id = next++;
  works.set(id, work);
  work.settled = new Promise((done) => { work.done = done; });
  const k = quiet ? -1 : waiting.findIndex((w) => w.quiet);
  k < 0 ? waiting.push(work) : waiting.splice(k, 0, work);
  hand(module);
  return id;
}

export const state = (id) => works.get(id)?.state ?? 2;
export const settled = (id) => works.get(id)?.settled ?? Promise.resolve();
export const take = (id) => works.get(id)?.out;
export const forget = (id) => { works.delete(id); };
