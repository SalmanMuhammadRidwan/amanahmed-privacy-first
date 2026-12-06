import crypto from "node:crypto";
import { performance } from "node:perf_hooks";

// 1. Generator 100 Dataset Rekam Medis Sintetis
function generateSyntheticPayload(targetBytes) {
  const base = {
    tanggal_periksa: new Date().toISOString(),
    keluhan_utama: "Demam ringan dan pusing sejak malam hari",
    riwayat_alergi: ["Amoxicillin", "Debu"],
    diagnosis: "Infeksi Saluran Pernapasan Akut (ISPA) Ringan",
    resep_obat: [{ nama: "Paracetamol 500mg", dosis: "3x1 sesudah makan" }],
    catatan_medis: "",
  };
  const padSize = Math.max(
    0,
    targetBytes - Buffer.byteLength(JSON.stringify(base)),
  );
  base.catatan_medis = "A".repeat(padSize);
  return JSON.stringify(base);
}

// 2. Benchmark Latensi Enkripsi & Dekripsi AES-256-GCM (100 iterasi per ukuran)
function runCryptoBenchmark(sizeKB) {
  const payload = generateSyntheticPayload(sizeKB * 1024);
  const key = crypto.randomBytes(32);
  let encTotal = 0,
    decTotal = 0;
  let sampleCipher = "";

  for (let i = 0; i < 100; i++) {
    const iv = crypto.randomBytes(12);
    const t0 = performance.now();
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([
      cipher.update(payload, "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    encTotal += performance.now() - t0;

    if (i === 0) sampleCipher = encrypted.toString("base64").slice(0, 40);

    const t1 = performance.now();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf8");
    decTotal += performance.now() - t1;

    if (decrypted !== payload) throw new Error("Integritas dekripsi gagal!");
  }

  return {
    ukuran: `${sizeKB} KB`,
    rata_enkripsi_ms: (encTotal / 100).toFixed(4),
    rata_dekripsi_ms: (decTotal / 100).toFixed(4),
    sampel_ciphertext: `${sampleCipher}...`,
  };
}

// 3. Uji Integritas Tag (Tamper Detection)
function testTamperDetection() {
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update("Diagnosis: Asma", "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  // Simulasi manipulasi 1 byte ciphertext di database oleh pihak tidak berwenang
  encrypted[0] ^= 0xff;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return "GAGAL (Tampering tidak terdeteksi)";
  } catch {
    return "LULUS (AES-GCM Auth Tag menolak ciphertext termanipulasi)";
  }
}

console.log(
  "=== HASIL BENCHMARK KRIPTOGRAFI AMANAHMED (100 DATASET SINTETIS) ===",
);
console.table([
  runCryptoBenchmark(1),
  runCryptoBenchmark(10),
  runCryptoBenchmark(100),
]);
console.log("Uji Deteksi Manipulasi (Tampering):", testTamperDetection());
