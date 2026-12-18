import { useState, useRef } from "react";
import { compress } from "./Layanan";
export type Evidence = {
  catatan?: Record<string, string>;
  foto?: string;
  asli?: string;
  kop?: string;
  alamat?: string;
  lokasi?: string;
  paraf?: Record<string, string>;
};
export function Sign({
  name,
  value,
  change,
}: {
  name: string;
  value?: string;
  change: (v: string) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [open, toggle] = useState(false);
  function draw(e: React.PointerEvent<HTMLCanvasElement>, first = false) {
    const canvas = e.currentTarget,
      box = canvas.getBoundingClientRect();
    const x = ((e.clientX - box.left) * canvas.width) / box.width,
      y = ((e.clientY - box.top) * canvas.height) / box.height;
    const ctx = canvas.getContext("2d")!;
    if (first) {
      canvas.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  return (
    <div className="signature">
      {value?.startsWith("data:image/png;base64,") && (
        <img width="100" alt={"Paraf " + name} src={value} />
      )}
      <button type="button" className="light" onClick={() => toggle(!open)}>
        {open ? "Tutup" : value ? "Ubah paraf" : "Bubuhkan paraf"}
      </button>
      {open && (
        <>
          <p>Paraf · {name}</p>
          <canvas
            ref={ref}
            width={340}
            height={130}
            onPointerDown={(e) => draw(e, true)}
            onPointerMove={(e) => draw(e)}
            onPointerUp={(e) => change(e.currentTarget.toDataURL())}
          />
          <button
            type="button"
            className="light"
            onClick={() => {
              ref.current?.getContext("2d")?.clearRect(0, 0, 340, 130);
              change("");
            }}
          >
            Hapus paraf
          </button>
        </>
      )}
    </div>
  );
}
export function Location({ initial }: { initial?: string }) {
  const [point, set] = useState(initial || "");
  const [msg, note] = useState("");
  return (
    <>
      <label>
        Lokasi kegiatan
        <input
          name="lokasi"
          placeholder="Koordinat atau alamat manual"
          value={point}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="light"
        onClick={() => {
          if (!navigator.geolocation) return note("GPS tidak tersedia.");
          note("Mencari lokasi…");
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
              set(
                coords.latitude.toFixed(6) + ", " + coords.longitude.toFixed(6),
              );
              note("");
            },
            () => note("GPS tidak tersedia. Isi lokasi secara manual."),
            { timeout: 12000, enableHighAccuracy: true },
          );
        }}
      >
        Gunakan GPS
      </button>
      {msg}
    </>
  );
}
export async function proof(
  data: FormData,
  old: Evidence,
  paraf: Record<string, string>,
  group: string,
) {
  const get = (k: string) => String(data.get(k) || "").trim();
  const asli = (await compress(data.get("dokumentasi") as File)) || old.asli;
  let foto = old.foto;
  if (asli?.startsWith("data:image/jpeg;base64,")) {
    const img = new Image();
    img.src = asli;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const size = Math.max(12, Math.round(img.width / 40));
    ctx.font = "bold " + size + "px sans-serif";
    ctx.fillStyle = "#003b3acc";
    ctx.fillRect(0, img.height - 4 * size, img.width, 4 * size);
    ctx.fillStyle = "white";
    ctx.fillText(
      "P2K2 · " + group + " · " + get("tanggal"),
      size,
      img.height - 2.4 * size,
      img.width - 2 * size,
    );
    ctx.fillText(
      [get("tempat"), get("lokasi")].filter(Boolean).join(" · "),
      size,
      img.height - size,
      img.width - 2 * size,
    );
    foto = canvas.toDataURL("image/jpeg", 0.75);
  }
  return {
    catatan: Object.fromEntries(
      [...data.entries()]
        .filter(([k, v]) => k.startsWith("ket_") && String(v).trim())
        .map(([k, v]) => [k.slice(4), String(v).trim()]),
    ),
    asli,
    foto,
    paraf: Object.fromEntries(
      Object.entries(paraf).filter(
        ([k, v]) => v && (k === "petugas" || get(k) === "Hadir"),
      ),
    ),
    lokasi: get("lokasi"),
    kop: get("kop"),
    alamat: get("alamat"),
  };
}
