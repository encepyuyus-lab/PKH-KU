import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const source = readFileSync(new URL("./drive.gs", import.meta.url), "utf8");
const payloadBytes = Buffer.from("fresh-evidence-image-bytes");
const payload = "data:image/jpeg;base64," + payloadBytes.toString("base64");
const id = "36f08ceb-416f-4043-a895-5014685f2896";
const fileName = "uji-" + id + ".jpeg";
const sha = bytes => createHash("sha256").update(Buffer.from(bytes)).digest("hex");
const iterator = items => {
  let i = 0;
  return { hasNext: () => i < items.length, next: () => items[i++] };
};

class FakeFile {
  constructor(name, bytes, fileId) {
    this.name = name;
    this.bytes = Buffer.from(bytes);
    this.id = fileId;
    this.trashed = false;
  }
  getName() { return this.name; }
  getId() { return this.id; }
  getSize() { return this.bytes.length; }
  setName(name) { this.name = name; return this; }
  isTrashed() { return this.trashed; }
  setTrashed(value) { this.trashed = value; }
  getBlob() { return { getBytes: () => Buffer.from(this.bytes) }; }
}
class FakeFolder {
  constructor(name, folderId = name) {
    this.name = name;
    this.id = folderId;
    this.folders = [];
    this.files = [];
  }
  getId() { return this.id; }
  isTrashed() { return false; }
  getOwner() { return { getEmail: () => "owner@example.invalid" }; }
  getFoldersByName(name) { return iterator(this.folders.filter(x => x.name === name)); }
  createFolder(name) {
    const folder = new FakeFolder(name, "folder-" + (this.folders.length + 1));
    this.folders.push(folder);
    return folder;
  }
  getFilesByName(name) { return iterator(this.files.filter(x => x.name === name && !x.trashed)); }
  createFile(blob) {
    const file = new FakeFile(blob.name, blob.bytes, "drive-file-" + (this.files.length + 1));
    this.files.push(file);
    return file;
  }
}
function setup({ existing = [], ackSequence = [true] } = {}) {
  const root = new FakeFolder("root", "root-folder");
  const evidenceFolder = root.createFolder("UJI KONEKSI PKH-KU");
  evidenceFolder.files.push(...existing);
  const props = {
    folder: "root-folder",
    kunci: "kunci-uji",
    jwt: "jwt-uji",
    exp: String(Date.now() + 600000),
    getProperty(key) { return this[key] ?? null; },
    setProperty(key, value) { this[key] = value; },
    setProperties(values) { Object.assign(this, values); },
  };
  const calls = { uploads: 0, acks: 0, failed: false, acked: false, ackFiles: [] };
  const context = {
    console,
    Date,
    JSON,
    Error,
    LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    PropertiesService: { getUserProperties: () => props },
    Session: { getEffectiveUser: () => ({ getEmail: () => "owner@example.invalid" }) },
    DriveApp: { getFolderById: folderId => {
      if (folderId === "root-folder") return root;
      throw new Error("Unknown folder " + folderId);
    }},
    Utilities: {
      DigestAlgorithm: { SHA_256: "SHA-256" },
      base64Decode: value => Buffer.from(value, "base64"),
      newBlob: (bytes, mime, name) => ({ bytes: Buffer.from(bytes), mime, name }),
      computeDigest: (_algorithm, bytes) => [...createHash("sha256").update(Buffer.from(bytes)).digest()],
    },
    UrlFetchApp: {
      fetch: (_url, options) => {
        const request = JSON.parse(options.payload);
        const opts = request.opsi;
        let result = {}, responseCode = 200;
        if (opts.gagal) {
          calls.failed = true;
        } else if (opts.id) {
          calls.acks++;
          calls.ackFiles.push(opts.file);
          const file = evidenceFolder.files.find(x => x.id === opts.file && !x.trashed);
          const ok = !!file && opts.sha === sha(payloadBytes) && sha(file.bytes) === sha(payloadBytes);
          const next = ackSequence[Math.min(calls.acks - 1, ackSequence.length - 1)];
          result = { ok: ok && next === true };
          if (result.ok) calls.acked = true;
          else responseCode = 400;
        } else if (!calls.acked) {
          result = {
            id,
            jenis: "uji",
            folder: null,
            jalur: ["UJI KONEKSI PKH-KU"],
            isi: payload,
          };
        }
        return {
          getResponseCode: () => responseCode,
          getContentText: () => JSON.stringify(result),
        };
      },
    },
  };
  const code = source.replace("const SETELAN = __SETELAN__;", 'const SETELAN = {url:"https://example.invalid",api:"public-test-key"};');
  vm.runInNewContext(code, context);
  return { run: () => context.sinkron(), root, evidenceFolder, calls };
}

{
  // A same-size but different hash must never be accepted.
  // The original is preserved, and an unambiguous recovery file is created.
  const stale = new FakeFile(fileName, Buffer.alloc(payloadBytes.length, 65), "old-file");
  const state = setup({ existing: [stale] });
  state.run();
  const live = state.evidenceFolder.files.filter(x => !x.trashed);
  assert.equal(stale.trashed, false, "a non-empty original must remain intact");
  assert.equal(live.length, 2, "one original and one verified recovery file");
  assert.match(live[1].name, /-recovery-[a-f0-9]{64}\.jpeg$/);
  assert.deepEqual(live[1].bytes, payloadBytes);
  assert.equal(state.calls.acks, 1);
  assert.equal(state.calls.acked, true);
  assert.equal(state.calls.failed, false);
  // Repeating exactly the same item must reuse the recovered file.
  state.calls.acked = false;
  state.run();
  assert.equal(state.evidenceFolder.files.length, 2);
  assert.equal(state.calls.ackFiles[0], state.calls.ackFiles[1]);
}

{
  // Correct files are reused, with no new duplicate or destructive cleanup.
  const correct = new FakeFile(fileName, payloadBytes, "correct-file");
  const stale = new FakeFile(fileName, Buffer.from("duplicate-stale"), "duplicate-file");
  const state = setup({ existing: [correct, stale] });
  state.run();
  assert.equal(correct.trashed, false);
  assert.equal(stale.trashed, false);
  assert.equal(state.evidenceFolder.files.length, 2);
  assert.equal(state.calls.acks, 1);
  assert.deepEqual(state.calls.ackFiles, ["correct-file"]);
}

{
  // Empty placeholders are renamed only after the valid payload is acknowledged.
  const empty = new FakeFile(fileName, Buffer.alloc(0), "empty-file");
  const state = setup({ existing: [empty], ackSequence: [false, true] });
  assert.throws(() => state.run(), /Sinkronisasi ditolak/);
  assert.equal(state.calls.failed, true);
  assert.equal(empty.name, fileName, "no cleanup before successful ACK");
  assert.equal(state.evidenceFolder.files.length, 2);
  state.run();
  assert.equal(state.calls.acked, true);
  assert.equal(state.calls.acks, 2);
  assert.equal(state.evidenceFolder.files.length, 2);
  assert.equal(empty.name, fileName + ".INVALID-EMPTY-empty-file");
  assert.equal(empty.trashed, false);
  assert.equal(state.calls.ackFiles[0], state.calls.ackFiles[1]);
}

{
  // A negative HTTP ACK (as returned by the RPC on verification failure) leaves
  // the file intact; a retry must reuse it rather than creating a duplicate.
  const state = setup({ ackSequence: [false, true] });
  assert.throws(() => state.run(), /Sinkronisasi ditolak/);
  assert.equal(state.calls.failed, true);
  assert.equal(state.calls.acked, false);
  assert.equal(state.evidenceFolder.files.length, 1);
  state.run();
  assert.equal(state.calls.acks, 2);
  assert.equal(state.calls.acked, true);
  assert.equal(state.evidenceFolder.files.length, 1);
}

console.log("Drive sync OK • SHA-256 recovery, original preserved, empty file quarantine, ACK retry without duplication");
