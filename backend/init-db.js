import "dotenv/config";
import fs from "node:fs";
import pg from "pg";

const { Client } = pg;
const targetUrl = process.env.DATABASE_URL;

// Buat database 'amanahmed' jika menggunakan PostgreSQL lokal
if (targetUrl.includes("localhost") || targetUrl.includes("127.0.0.1")) {
  const adminUrl = targetUrl.replace(/\/[^/]+$/, "/postgres");
  const adminClient = new Client({ connectionString: adminUrl });
  await adminClient.connect();
  await adminClient.query("CREATE DATABASE amanahmed").catch(() => {});
  await adminClient.end();
}

const client = new Client({ connectionString: targetUrl });
await client.connect();
const sql = fs.readFileSync("./sql/schema.sql", "utf8");
await client.query(sql);
await client.end();
console.log("Database dan tabel AmanahMed berhasil dibuat!");
