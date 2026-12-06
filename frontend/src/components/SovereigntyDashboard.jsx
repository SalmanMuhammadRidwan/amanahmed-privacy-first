import React, { useEffect, useState } from "react";
import { decryptMedicalRecord } from "../utils/crypto";

export default function SovereigntyDashboard({
  token,
  privateKey,
  apiBase = "http://localhost:4000",
}) {
  const [logs, setLogs] = useState([]);
  const [records, setRecords] = useState([]);

  const headers = { Authorization: `Bearer ${token}` };

  const loadData = async () => {
    const [logRes, recRes] = await Promise.all([
      fetch(`${apiBase}/api/v1/sovereignty/audit-logs`, { headers }),
      fetch(`${apiBase}/api/v1/records/me`, { headers }),
    ]);
    setLogs(await logRes.json());
    setRecords(await recRes.json());
  };

  useEffect(() => {
    loadData();
  }, []);

  // Hak Ekspor Data (Dekripsi Lokal -> Unduh JSON)
  const handleExport = async () => {
    const res = await fetch(`${apiBase}/api/v1/sovereignty/export`, {
      headers,
    });
    const bundle = await res.json();
    const decrypted = await Promise.all(
      bundle.records.map((r) =>
        decryptMedicalRecord(r, r.encrypted_dek_for_patient, privateKey),
      ),
    );
    const blob = new Blob(
      [
        JSON.stringify(
          { exported_at: bundle.exported_at, records: decrypted },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `amanahmed-export-${Date.now()}.json`;
    a.click();
  };

  // Hak Hapus Permanen (Cryptographic Erasure)
  const handleErase = async (recordId) => {
    if (!confirm("Hapus permanen rekam medis ini beserta kunci aksesnya?"))
      return;
    await fetch(`${apiBase}/api/v1/sovereignty/records/${recordId}`, {
      method: "DELETE",
      headers,
    });
    loadData();
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex justify-between items-center border-b pb-4">
        <h1 className="text-2xl font-bold">
          Dasbor Kedaulatan Data (Digital Amanah)
        </h1>
        <button
          onClick={handleExport}
          className="bg-emerald-600 text-white px-4 py-2 rounded"
        >
          Ekspor Semua Data (JSON Terdekripsi)
        </button>
      </div>

      <section>
        <h2 className="text-lg font-semibold mb-2">
          Rekam Medis Terenkripsi ({records.length})
        </h2>
        {records.map((r) => (
          <div
            key={r.id}
            className="p-3 border rounded mb-2 flex justify-between items-center"
          >
            <div>
              <p className="text-sm font-mono text-gray-600">
                ID: {r.id.slice(0, 8)}... | Ciphertext:{" "}
                {r.ciphertext.slice(0, 24)}...
              </p>
              <p className="text-xs text-gray-500">
                Dibuat: {new Date(r.created_at).toLocaleString("id-ID")}
              </p>
            </div>
            <button
              onClick={() => handleErase(r.id)}
              className="bg-red-600 text-white text-sm px-3 py-1 rounded"
            >
              Hapus Permanen
            </button>
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-2">
          Log Transparansi Akses (Anti-Tajassus)
        </h2>
        <table className="w-full text-sm border">
          <thead className="bg-gray-100">
            <tr>
              <th className="p-2 border">Waktu</th>
              <th className="p-2 border">Aktor</th>
              <th className="p-2 border">Peran</th>
              <th className="p-2 border">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr
                key={l.id}
                className={
                  l.action === "DENIED_ACCESS"
                    ? "bg-red-50 text-red-700 font-semibold"
                    : ""
                }
              >
                <td className="p-2 border">
                  {new Date(l.created_at).toLocaleString("id-ID")}
                </td>
                <td className="p-2 border">{l.actor_name}</td>
                <td className="p-2 border">{l.actor_role}</td>
                <td className="p-2 border">{l.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
