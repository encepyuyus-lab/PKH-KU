// JPEG APP1 / TIFF. Never scan entropy-coded pixels for metadata markers.
const signature = [69, 120, 105, 102, 0, 0];
function segments(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 4 || view.getUint16(0) !== 0xffd8)
    throw Error("Berkas JPEG tidak valid.");
  const exif = [];
  for (let p = 2; p + 1 < bytes.length;) {
    if (bytes[p] !== 255) break;
    while (bytes[p + 1] === 255) p++;
    const marker = bytes[p + 1];
    if (marker === 0xda || marker === 0xd9) break;
    if (p + 4 > bytes.length) throw Error("Header JPEG terpotong.");
    const length = view.getUint16(p + 2),
      end = p + 2 + length;
    if (length < 2 || end > bytes.length)
      throw Error("Panjang segmen JPEG tidak valid.");
    if (
      marker === 225 &&
      length >= 16 &&
      signature.every((b, i) => bytes[p + 4 + i] === b)
    )
      exif.push([p, end]);
    p = end;
  }
  return exif;
}
const offsetPattern = /^[+-](?:0\d|1[0-4]):[0-5]\d$/;
function validTime(date, time) {
  const iso = date + "T" + time + "Z";
  const t = new Date(iso);
  return (
    Number.isFinite(t.getTime()) &&
    t.toISOString().slice(0, 19) === iso.slice(0, -1)
  );
}
function parseTiff(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const le = view.getUint16(0) === 0x4949;
  const short = (i) => view.getUint16(i, le),
    long = (i) => view.getUint32(i, le);
  if ((!le && short(0) !== 0x4d4d) || short(2) !== 42)
    throw Error("Header TIFF tidak valid.");
  function fields(pos) {
    const tags = new Map();
    if (!pos) return tags;
    const count = short(pos);
    if (pos < 8 || pos + 2 + 12 * count > bytes.length)
      throw Error("Direktori EXIF terpotong.");
    for (let i = 0; i < count; i++) {
      const e = pos + 2 + i * 12,
        tag = short(e),
        type = short(e + 2),
        n = long(e + 4);
      const unit = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8][type];
      if (!unit || !n) continue;
      const size = n * unit,
        start = size <= 4 ? e + 8 : long(e + 8);
      if (start + size > bytes.length) continue;
      tags.set(tag, { type, n, start, size });
    }
    return tags;
  }
  const root = fields(long(4)),
    pointer = root.get(0x8769);
  const ex = fields(pointer?.type === 4 ? long(pointer.start) : 0);
  const text = (map, id) => {
    const field = map.get(id);
    if (field?.type !== 2) return "";
    const { start, size } = field;
    return String.fromCharCode(
      ...bytes.subarray(start, start + Math.min(size, 256)),
    )
      .split("\0")[0]
      .trim();
  };
  const orientation = root.get(0x112);
  const result = {
    make: text(root, 271),
    model: text(root, 272),
    orientation: orientation?.type === 3 ? short(orientation.start) : 1,
    camera: [],
  };
  for (const [field, offset] of [
    [0x9003, 0x9011],
    [0x9004, 0x9012],
    [0x132, 0x9010],
  ]) {
    const s = text(field === 0x132 ? root : ex, field);
    const date = s.slice(0, 10).replaceAll(":", "-"),
      time = s.slice(11, 19);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !/^\d\d:\d\d:\d\d$/.test(time) ||
      !validTime(date, time)
    )
      continue;
    const zone = text(ex, offset) || text(ex, 0x9010);
    Object.assign(result, {
      date,
      time,
      offset: offsetPattern.test(zone) ? zone : null,
    });
    break;
  }
  // Preserve exposure, ISO, optics and fractional seconds, excluding serial numbers and thumbnails.
  for (const tag of [
    0x829a, 0x829d, 0x8822, 0x8827, 0x9201, 0x9202, 0x9204, 0x9207, 0x9209,
    0x920a, 0x9291, 0xa403, 0xa405, 0xa432, 0xa433, 0xa434,
  ]) {
    const f = ex.get(tag);
    if (!f || f.size > 256 || ![2, 3, 4, 5, 10].includes(f.type)) continue;
    const raw = bytes.slice(f.start, f.start + f.size);
    const step = f.type === 2 ? 1 : f.type === 3 ? 2 : 4;
    if (!le)
      for (let i = 0; i < raw.length; i += step)
        raw.subarray(i, i + step).reverse();
    result.camera.push([tag, f.type, f.n, raw]);
  }
  return result;
}
export async function readPhoto(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 255 || bytes[1] !== 216) return {};
  const list = segments(bytes);
  for (const [start, end] of list.slice().reverse()) {
    try {
      return parseTiff(bytes.subarray(start + 10, end));
    } catch {
      /* Try another camera segment. */
    }
  }
  if (list.length)
    throw Error(
      "EXIF tidak dapat dibaca. Pilih kembali foto asli dari kamera.",
    );
  return {};
}
function number(n, len = 4) {
  return Array.from({ length: len }, (_, i) => (n >>> (8 * i)) & 255);
}
function ascii(tag, value) {
  const data = [...String(value).replace(/[^ -~]/g, "?")]
    .map((c) => c.charCodeAt(0))
    .concat(0);
  return [tag, 2, data.length, data];
}
function rationals(tag, ...values) {
  return [
    tag,
    5,
    values.length,
    values.flatMap(([v, d = 1]) => [...number(v), ...number(d)]),
  ];
}
function degrees(tag, value) {
  const ticks = Math.round(Math.abs(value) * 36000000);
  return rationals(
    tag,
    [Math.floor(ticks / 36000000)],
    [Math.floor(ticks / 600000) % 60],
    [ticks % 600000, 10000],
  );
}
function segment(meta, geo, original) {
  const { date, time, offset, make, model } = meta;
  if (!validTime(date, time) || !offsetPattern.test(offset))
    throw Error("Periksa jam dan zona waktu foto.");
  if (!make || !model || make.length > 255 || model.length > 255)
    throw Error("Periksa merek dan model perangkat.");
  const { lat, lng } = geo;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  )
    throw Error("Koordinat tidak valid.");
  const utc = new Date(date + "T" + time + offset);
  const dt = date.replaceAll("-", ":") + " " + time;
  const orientation =
    original && meta.orientation >= 1 && meta.orientation <= 8
      ? meta.orientation
      : 1;
  const ex = [
    ascii(0x9003, dt),
    ascii(0x9004, dt),
    ascii(0x9010, offset),
    ascii(0x9011, offset),
    ascii(0x9012, offset),
    ...(meta.camera || []).filter(
      ([tag]) => tag !== 0x9291 || meta.source.startsWith("EXIF"),
    ),
  ];
  const gps = [
    [0, 1, 4, [2, 3, 0, 0]],
    ascii(1, lat < 0 ? "S" : "N"),
    degrees(2, lat),
    ascii(3, lng < 0 ? "W" : "E"),
    degrees(4, lng),
    rationals(
      7,
      [utc.getUTCHours()],
      [utc.getUTCMinutes()],
      [utc.getUTCSeconds()],
    ),
    ascii(0x1d, utc.toISOString().slice(0, 10).replaceAll("-", ":")),
  ];
  const method = [
    65,
    83,
    67,
    73,
    73,
    0,
    0,
    0,
    ...ascii(0, geo.source === "MANUAL" ? "MANUAL" : "GPS")[3],
  ];
  gps.push([0x1b, 7, method.length, method]);
  const root = [
    ascii(271, make),
    ascii(272, model),
    [274, 3, 1, number(orientation, 2)],
    ascii(306, dt),
    ascii(
      270,
      "PKH-KU P2K2 | time: " +
        meta.source +
        " | device: " +
        meta.deviceSource +
        " | location: " +
        geo.source +
        (meta.cameraTime ? " | camera original: " + meta.cameraTime : ""),
    ),
  ];
  const exStart = 8 + 6 + 12 * (root.length + 2),
    gpsStart = exStart + 6 + 12 * ex.length;
  root.push([0x8769, 4, 1, number(exStart)], [0x8825, 4, 1, number(gpsStart)]);
  const dataStart = gpsStart + 6 + 12 * gps.length;
  const header = [73, 73, 42, 0, 8, 0, 0, 0],
    tail = [];
  for (const fields of [root, ex, gps]) {
    header.push(...number(fields.length, 2));
    for (const [tag, type, count, bytes] of fields.sort(
      (a, b) => a[0] - b[0],
    )) {
      header.push(...number(tag, 2), ...number(type, 2), ...number(count));
      if (bytes.length <= 4)
        header.push(...bytes, ...Array(4 - bytes.length).fill(0));
      else {
        header.push(...number(dataStart + tail.length));
        tail.push(...bytes);
        if (tail.length % 2) tail.push(0);
      }
    }
    header.push(0, 0, 0, 0);
  }
  const size = 2 + signature.length + header.length + tail.length;
  if (size > 65535) throw Error("Metadata EXIF terlalu besar.");
  return new Uint8Array([
    255,
    225,
    size >> 8,
    size & 255,
    ...signature,
    ...header,
    ...tail,
  ]);
}
export function embed(base64, meta, geo, original = false) {
  const raw = atob(base64),
    bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const old = segments(bytes),
    app = segment(meta, geo, original);
  const out = new Uint8Array(
    bytes.length + app.length - old.reduce((n, [a, b]) => n + b - a, 0),
  );
  out.set([255, 216]);
  out.set(app, 2);
  let dest = 2 + app.length,
    src = 2;
  for (const [start, end] of old) {
    out.set(bytes.subarray(src, start), dest);
    dest += start - src;
    src = end;
  }
  out.set(bytes.subarray(src), dest);
  const chunks = [];
  for (let i = 0; i < out.length; i += 32768)
    chunks.push(String.fromCharCode(...out.subarray(i, i + 32768)));
  return btoa(chunks.join(""));
}
export function byteCount(s) {
  return (
    Math.floor((s.length * 3) / 4) -
    (s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0)
  );
}

// Jam HP dibekukan saat foto dipilih. Waktu kamera sumber tetap dicatat terpisah.
export function photoTime(mode, phone, fileTime, original) {
  const cameraTime = original.date
    ? [original.date, original.time, original.offset].filter(Boolean).join(" ")
    : "";
  if (mode === "phone")
    return { ...phone, source: "Jam HP saat dipilih", cameraTime };
  if (cameraTime)
    return {
      date: original.date,
      time: original.time,
      offset: original.offset || fileTime.offset,
      source: original.offset ? "EXIF" : "EXIF + zona perangkat",
      cameraTime,
    };
  return { ...fileTime, source: "Waktu file/perangkat", cameraTime };
}
export function withinSchedule(meta, schedule) {
  const t = Date.parse(meta.date + "T" + meta.time + meta.offset);
  const start = Date.parse(schedule.date + "T" + schedule.start + ":00+07:00");
  const end = Date.parse(schedule.date + "T" + schedule.end + ":00+07:00");
  return t >= start && t < end + 60000;
}
