import assert from "node:assert/strict";
import { readPhoto, embed, byteCount } from "./exif.js";
const base = Buffer.from([
  255, 216, 255, 225, 0, 5, 88, 77, 80, 255, 218, 0, 2, 255, 217,
]).toString("base64");
const file = (b) => new Blob([Buffer.from(b, "base64")]);
const meta = {
  make: "LG",
  model: "E5",
  source: "EXIF",
  deviceSource: "EXIF kamera",
  date: "2026-01-01",
  time: "00:03:42",
  offset: "+08:00",
  orientation: 6,
};
const geo = { lat: -6.987654, lng: 107.123456, source: "MANUAL" };
const original = embed(base, meta, geo, true);
const tags = await readPhoto(file(original));
for (const key of ["make", "model", "date", "time", "offset", "orientation"])
  assert.equal(tags[key], meta[key]);
assert.equal((await readPhoto(file(embed(base, meta, geo)))).orientation, 1);
assert.deepEqual(await readPhoto(file(base)), {});
assert.equal(embed(original, meta, geo, true), original);
const bytes = Buffer.from(original, "base64");
assert(bytes.includes(Buffer.from("XMP")));
assert(bytes.includes(Buffer.from("2025:12:31")));
assert(bytes.includes(Buffer.from("MANUAL")));
assert.equal(bytes.toString("latin1").split("Exif\0\0").length, 2);
const next = embed(
  base,
  { ...meta, time: "23:44:09", date: "2024-02-29", offset: "-03:30" },
  { lat: 0, lng: 0, source: "GPS_REALTIME" },
);
assert(Buffer.from(next, "base64").includes(Buffer.from("2024:03:01")));
for (const size of [511998, 511999, 512000, 512001])
  assert.equal(byteCount(Buffer.alloc(size).toString("base64")), size);
assert.throws(() => embed(base, meta, { ...geo, lng: 181 }));
assert.throws(() => embed(base, { ...meta, date: "2025-02-29" }, geo));
await assert.rejects(readPhoto(file("/9j/4f//")));
console.log("EXIF P2K2 OK");
