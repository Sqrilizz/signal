importScripts("vendor/fflate.js", "aggregate.js");

function send(type, payload) {
  self.postMessage(Object.assign({ type }, payload));
}

function progress(stage, value) {
  send("progress", { stage, value });
}

function unzipBuffer(bytes) {
  return new Promise((resolve, reject) => {
    fflate.unzip(bytes, (error, files) => {
      if (error) reject(error);
      else resolve(files);
    });
  });
}

function decode(bytes) {
  return new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function merge(target, source) {
  Object.keys(source).forEach((key) => {
    const value = source[key];
    if (Array.isArray(value)) {
      target[key] = Array.isArray(target[key]) ? target[key].concat(value) : value.slice();
    } else if (isObject(value)) {
      target[key] = merge(isObject(target[key]) ? target[key] : {}, value);
    } else if (target[key] === undefined) {
      target[key] = value;
    }
  });
  return target;
}

function isTikTokExport(value) {
  if (!isObject(value)) return false;
  return ["Your Activity", "Likes and Favorites", "Profile And Settings", "Comment", "Direct Message", "Post", "TikTok Live"].some((key) => isObject(value[key]));
}

function collectJsonFiles(files) {
  return Object.entries(files)
    .filter(([name, bytes]) => /\.json$/i.test(name) && bytes && bytes.length > 2)
    .sort((left, right) => right[1].length - left[1].length);
}

function finish(raw) {
  progress("aggregate", 82);
  const report = self.aggregateTikTok(raw);
  progress("done", 100);
  send("result", { report });
}

self.onmessage = async (event) => {
  const message = event.data;
  if (!message) return;
  try {
    if (message.type === "parseJson") {
      progress("read", 10);
      const raw = JSON.parse(decode(new Uint8Array(message.buffer)));
      if (!isTikTokExport(raw)) {
        send("error", { code: "NO_JSON" });
        return;
      }
      finish(raw);
      return;
    }
    if (message.type !== "parseZip") return;
    progress("read", 5);
    const bytes = new Uint8Array(message.buffer);
    progress("unzip", 15);
    const files = await unzipBuffer(bytes);
    progress("find", 45);
    const jsonFiles = collectJsonFiles(files);
    if (!jsonFiles.length) {
      send("error", { code: "NO_JSON" });
      return;
    }
    const main = jsonFiles.find(([name]) => /(^|\/)user_data_tiktok\.json$/i.test(name));
    progress("parse", 60);
    let raw;
    if (main) {
      raw = JSON.parse(decode(main[1]));
    } else {
      raw = {};
      for (const [, content] of jsonFiles) {
        const parsed = JSON.parse(decode(content));
        if (isObject(parsed)) merge(raw, parsed);
      }
    }
    if (!isTikTokExport(raw)) {
      send("error", { code: "NO_JSON" });
      return;
    }
    finish(raw);
  } catch (error) {
    send("error", { code: "PARSE_ERROR", message: String(error && error.message ? error.message : error) });
  }
};
