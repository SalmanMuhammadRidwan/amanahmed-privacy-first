import "dotenv/config";
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pg from "pg";
import { authenticateJWT, authorizeRoles } from "./middleware/rbac.js";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "5mb" }));

// --- A. INISIALISASI ADMIN, AKTIVASI, LOGIN & RESET PASSWORD ---
app.get("/api/v1/auth/setup-status", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM users WHERE role = 'ADMIN'`,
  );
  res.json({ needs_admin_setup: rows[0].total === 0 });
});

app.post("/api/v1/auth/setup-admin", async (req, res) => {
  const { rows: existing } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM users WHERE role = 'ADMIN'`,
  );
  if (existing[0].total > 0) {
    return res.status(403).json({
      error: "Admin utama sudah terdaftar. Pendaftaran admin publik ditutup.",
    });
  }
  const {
    username,
    full_name,
    password,
    public_key_pem,
    encrypted_private_key,
    key_salt,
    recovery_encrypted_private_key,
    recovery_key_salt,
    recovery_key,
  } = req.body;

  const passwordHash = await bcrypt.hash(password, 12);
  const recoveryHash = recovery_key
    ? await bcrypt.hash(recovery_key.trim().toUpperCase(), 12)
    : null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (
         username, full_name, password_hash, role, public_key_pem,
         encrypted_private_key, key_salt,
         recovery_encrypted_private_key, recovery_key_salt, recovery_key_hash
       )
       VALUES ($1, $2, $3, 'ADMIN', $4, $5, $6, $7, $8, $9)
       RETURNING id, username, full_name, role`,
      [
        username,
        full_name,
        passwordHash,
        public_key_pem,
        encrypted_private_key,
        key_salt,
        recovery_encrypted_private_key,
        recovery_key_salt,
        recoveryHash,
      ],
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res
      .status(409)
      .json({ error: "Username sudah digunakan.", detail: err.message });
  }
});

app.post("/api/v1/auth/register", async (req, res) => {
  const {
    invite_code,
    username,
    password,
    public_key_pem,
    encrypted_private_key,
    key_salt,
    recovery_encrypted_private_key,
    recovery_key_salt,
    recovery_key,
  } = req.body;
  if (!invite_code) {
    return res
      .status(400)
      .json({ error: "Kode aktivasi dari Admin Pesantren wajib diisi." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: invRows } = await client.query(
      `SELECT * FROM invitation_codes
       WHERE code = $1 AND used_at IS NULL AND expires_at > NOW() FOR UPDATE`,
      [invite_code.trim().toUpperCase()],
    );
    const invite = invRows[0];
    if (!invite) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "Kode aktivasi tidak valid, sudah terpakai, atau kadaluarsa.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const recoveryHash = recovery_key
      ? await bcrypt.hash(recovery_key.trim().toUpperCase(), 12)
      : null;

    const { rows: userRows } = await client.query(
      `INSERT INTO users (
         username, full_name, password_hash, role, public_key_pem,
         encrypted_private_key, key_salt,
         recovery_encrypted_private_key, recovery_key_salt, recovery_key_hash
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, username, full_name, role`,
      [
        username,
        invite.intended_name,
        passwordHash,
        invite.role,
        public_key_pem,
        encrypted_private_key,
        key_salt,
        recovery_encrypted_private_key,
        recovery_key_salt,
        recoveryHash,
      ],
    );

    await client.query(
      `UPDATE invitation_codes SET used_by = $1, used_at = NOW() WHERE code = $2`,
      [userRows[0].id, invite.code],
    );
    await client.query("COMMIT");
    res.status(201).json(userRows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(409).json({
      error: "Username sudah terdaftar atau gagal aktivasi.",
      detail: err.message,
    });
  } finally {
    client.release();
  }
});

app.post("/api/v1/auth/login", async (req, res) => {
  const { username, password } = req.body;
  const { rows } = await pool.query("SELECT * FROM users WHERE username = $1", [
    username,
  ]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: "Username atau kata sandi salah." });
  }
  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "6h" },
  );
  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      public_key_pem: user.public_key_pem,
      encrypted_private_key: user.encrypted_private_key,
      key_salt: user.key_salt,
      has_recovery_key: Boolean(user.recovery_key_hash),
    },
  });
});

// BARU: Buat / perbarui Kunci Pemulihan untuk akun lama yang sedang login
app.post("/api/v1/auth/setup-recovery", authenticateJWT, async (req, res) => {
  const { recovery_encrypted_private_key, recovery_key_salt, recovery_key } =
    req.body;
  if (!recovery_encrypted_private_key || !recovery_key_salt || !recovery_key) {
    return res
      .status(400)
      .json({ error: "Data kunci pemulihan tidak lengkap." });
  }
  const recoveryHash = await bcrypt.hash(recovery_key.trim().toUpperCase(), 12);
  await pool.query(
    `UPDATE users
     SET recovery_encrypted_private_key = $1, recovery_key_salt = $2, recovery_key_hash = $3
     WHERE id = $4`,
    [
      recovery_encrypted_private_key,
      recovery_key_salt,
      recoveryHash,
      req.user.id,
    ],
  );
  res.json({ status: "recovery_key_saved" });
});

app.post("/api/v1/auth/recovery-bundle", async (req, res) => {
  const { username, recovery_key } = req.body;
  if (!username || !recovery_key) {
    return res
      .status(400)
      .json({ error: "Username dan Kunci Pemulihan wajib diisi." });
  }
  const { rows } = await pool.query(
    `SELECT recovery_encrypted_private_key, recovery_key_salt, recovery_key_hash
     FROM users WHERE username = $1`,
    [username.trim()],
  );
  const user = rows[0];
  if (!user) {
    return res.status(404).json({ error: "Username tidak ditemukan." });
  }
  if (!user.recovery_key_hash) {
    return res.status(400).json({
      error:
        "Akun ini belum memiliki Kunci Pemulihan. Masuk terlebih dahulu lalu buat Kunci Pemulihan di dasbor.",
    });
  }
  const valid = await bcrypt.compare(
    recovery_key.trim().toUpperCase(),
    user.recovery_key_hash,
  );
  if (!valid) {
    return res.status(401).json({
      error:
        "Kunci Pemulihan tidak cocok. Pastikan Anda memasukkan Kunci Pemulihan (AMH-XXXX-XXXX-XXXX-XXXX), bukan Kode Aktivasi.",
    });
  }
  res.json({
    recovery_encrypted_private_key: user.recovery_encrypted_private_key,
    recovery_key_salt: user.recovery_key_salt,
  });
});

app.post("/api/v1/auth/reset-password", async (req, res) => {
  const {
    username,
    recovery_key,
    new_password,
    encrypted_private_key,
    key_salt,
  } = req.body;
  if (
    !username ||
    !recovery_key ||
    !new_password ||
    !encrypted_private_key ||
    !key_salt
  ) {
    return res.status(400).json({ error: "Data pemulihan tidak lengkap." });
  }
  const { rows } = await pool.query(
    "SELECT id, recovery_key_hash FROM users WHERE username = $1",
    [username.trim()],
  );
  const user = rows[0];
  if (!user || !user.recovery_key_hash) {
    return res
      .status(400)
      .json({ error: "Akun tidak mendukung pemulihan mandiri." });
  }
  const valid = await bcrypt.compare(
    recovery_key.trim().toUpperCase(),
    user.recovery_key_hash,
  );
  if (!valid) {
    return res.status(401).json({ error: "Kunci Pemulihan tidak valid." });
  }
  const newPasswordHash = await bcrypt.hash(new_password, 12);
  await pool.query(
    `UPDATE users SET password_hash = $1, encrypted_private_key = $2, key_salt = $3 WHERE id = $4`,
    [newPasswordHash, encrypted_private_key, key_salt, user.id],
  );
  res.json({ status: "password_reset_success" });
});

// Direktori pengguna (kini menyertakan status has_recovery_key untuk Admin)
app.get("/api/v1/users/directory", authenticateJWT, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, username, full_name, role, public_key_pem,
            (recovery_key_hash IS NOT NULL) AS has_recovery_key,
            created_at
     FROM users ORDER BY role ASC, full_name ASC`,
  );
  res.json(rows);
});

// --- B. REKAM MEDIS ZERO-KNOWLEDGE ---
app.post(
  "/api/v1/records",
  authenticateJWT,
  authorizeRoles(pool, "MEDIS"),
  async (req, res) => {
    const { patient_id, ciphertext, iv, auth_tag, encrypted_dek_for_patient } =
      req.body;
    const { rows } = await pool.query(
      `INSERT INTO medical_records (patient_id, created_by, ciphertext, iv, auth_tag, encrypted_dek_for_patient)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
      [
        patient_id,
        req.user.id,
        ciphertext,
        iv,
        auth_tag,
        encrypted_dek_for_patient,
      ],
    );
    await pool.query(
      `INSERT INTO audit_logs (patient_id, actor_id, actor_role, action, target_record_id, ip_address)
     VALUES ($1, $2, 'MEDIS', 'CREATE_RECORD', $3, $4)`,
      [patient_id, req.user.id, rows[0].id, req.ip],
    );
    res.status(201).json(rows[0]);
  },
);

app.get(
  "/api/v1/records/me",
  authenticateJWT,
  authorizeRoles(pool, "SANTRI"),
  async (req, res) => {
    const { rows } = await pool.query(
      `SELECT mr.id, u.full_name AS doctor_name, mr.ciphertext, mr.iv, mr.auth_tag,
            mr.encrypted_dek_for_patient, mr.created_at
     FROM medical_records mr
     JOIN users u ON u.id = mr.created_by
     WHERE mr.patient_id = $1 ORDER BY mr.created_at DESC`,
      [req.user.id],
    );
    res.json(rows);
  },
);

app.get(
  "/api/v1/records/shared-with-me",
  authenticateJWT,
  authorizeRoles(pool, "MEDIS"),
  async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ac.id AS consent_id, mr.id, mr.patient_id, u.full_name AS patient_name,
            u.username AS patient_username, mr.ciphertext, mr.iv, mr.auth_tag,
            ac.encrypted_dek_for_medic, ac.expires_at, mr.created_at
     FROM access_consents ac
     INNER JOIN medical_records mr ON mr.id = ac.record_id
     INNER JOIN users u ON u.id = mr.patient_id
     WHERE ac.medic_id = $1
       AND ac.expires_at > NOW()
       AND ac.revoked_at IS NULL
     ORDER BY ac.granted_at DESC`,
      [req.user.id],
    );

    const uniquePatients = [...new Set(rows.map((r) => r.patient_id))];
    for (const pid of uniquePatients) {
      const recent = await pool.query(
        `SELECT 1 FROM audit_logs
       WHERE patient_id = $1 AND actor_id = $2 AND action = 'READ_RECORD'
         AND created_at > NOW() - interval '5 minutes' LIMIT 1`,
        [pid, req.user.id],
      );
      if (recent.rowCount === 0) {
        await pool.query(
          `INSERT INTO audit_logs (patient_id, actor_id, actor_role, action, ip_address)
         VALUES ($1, $2, 'MEDIS', 'READ_RECORD', $3)`,
          [pid, req.user.id, req.ip],
        );
      }
    }
    res.json(rows);
  },
);

app.get(
  "/api/v1/records/patient/:patientId",
  authenticateJWT,
  authorizeRoles(pool, "MEDIS"),
  async (req, res) => {
    const { patientId } = req.params;
    const { rows } = await pool.query(
      `SELECT mr.id, mr.ciphertext, mr.iv, mr.auth_tag, ac.encrypted_dek_for_medic, ac.expires_at, mr.created_at
     FROM medical_records mr
     INNER JOIN access_consents ac ON ac.record_id = mr.id
     WHERE mr.patient_id = $1 AND ac.medic_id = $2
       AND ac.expires_at > NOW() AND ac.revoked_at IS NULL`,
      [patientId, req.user.id],
    );
    res.json(rows);
  },
);

// --- C. KEDAULATAN DATA SANTRI ---
app.get(
  "/api/v1/consents/me",
  authenticateJWT,
  authorizeRoles(pool, "SANTRI"),
  async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ac.id, ac.record_id, u.full_name AS medic_name, ac.granted_at, ac.expires_at, ac.revoked_at
     FROM access_consents ac
     JOIN users u ON u.id = ac.medic_id
     WHERE ac.patient_id = $1 ORDER BY ac.granted_at DESC`,
      [req.user.id],
    );
    res.json(rows);
  },
);

app.post(
  "/api/v1/consents",
  authenticateJWT,
  authorizeRoles(pool, "SANTRI"),
  async (req, res) => {
    const {
      record_id,
      medic_id,
      encrypted_dek_for_medic,
      duration_hours = 24,
    } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO access_consents (record_id, patient_id, medic_id, encrypted_dek_for_medic, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + ($5 || ' hours')::interval) RETURNING id, expires_at`,
      [
        record_id,
        req.user.id,
        medic_id,
        encrypted_dek_for_medic,
        duration_hours,
      ],
    );
    await pool.query(
      `INSERT INTO audit_logs (patient_id, actor_id, actor_role, action, target_record_id, ip_address)
     VALUES ($1, $1, 'SANTRI', 'GRANT_CONSENT', $2, $3)`,
      [req.user.id, record_id, req.ip],
    );
    res.status(201).json(rows[0]);
  },
);

app.patch(
  "/api/v1/consents/:id/revoke",
  authenticateJWT,
  authorizeRoles(pool, "SANTRI"),
  async (req, res) => {
    const { rows } = await pool.query(
      `UPDATE access_consents SET revoked_at = NOW(), encrypted_dek_for_medic = 'REVOKED'
     WHERE id = $1 AND patient_id = $2 RETURNING id, record_id`,
      [req.params.id, req.user.id],
    );
    if (!rows[0])
      return res.status(404).json({ error: "Izin akses tidak ditemukan." });
    await pool.query(
      `INSERT INTO audit_logs (patient_id, actor_id, actor_role, action, target_record_id, ip_address)
     VALUES ($1, $1, 'SANTRI', 'REVOKE_CONSENT', $2, $3)`,
      [req.user.id, rows[0].record_id, req.ip],
    );
    res.json({ status: "revoked", id: rows[0].id });
  },
);

app.get(
  "/api/v1/sovereignty/audit-logs",
  authenticateJWT,
  authorizeRoles(pool, "SANTRI"),
  async (req, res) => {
    const { rows } = await pool.query(
      `SELECT al.id, u.full_name AS actor_name, al.actor_role, al.action, al.ip_address, al.created_at
     FROM audit_logs al JOIN users u ON u.id = al.actor_id
     WHERE al.patient_id = $1 ORDER BY al.created_at DESC LIMIT 100`,
      [req.user.id],
    );
    res.json(rows);
  },
);

app.get(
  "/api/v1/sovereignty/export",
  authenticateJWT,
  authorizeRoles(pool, "SANTRI"),
  async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, ciphertext, iv, auth_tag, encrypted_dek_for_patient, created_at
     FROM medical_records WHERE patient_id = $1 ORDER BY created_at DESC`,
      [req.user.id],
    );
    await pool.query(
      `INSERT INTO audit_logs (patient_id, actor_id, actor_role, action, ip_address)
     VALUES ($1, $1, 'SANTRI', 'EXPORT_DATA', $2)`,
      [req.user.id, req.ip],
    );
    res.json({
      exported_at: new Date().toISOString(),
      total_records: rows.length,
      records: rows,
    });
  },
);

app.delete(
  "/api/v1/sovereignty/records/:id",
  authenticateJWT,
  authorizeRoles(pool, "SANTRI"),
  async (req, res) => {
    const { rowCount } = await pool.query(
      "DELETE FROM medical_records WHERE id = $1 AND patient_id = $2",
      [req.params.id, req.user.id],
    );
    if (!rowCount)
      return res.status(404).json({ error: "Rekam medis tidak ditemukan." });
    res.json({ status: "erased_permanently", id: req.params.id });
  },
);

// --- D. MANAJEMEN KODE AKTIVASI & STATISTIK ADMIN ---
app.post(
  "/api/v1/admin/invitations",
  authenticateJWT,
  authorizeRoles(pool, "ADMIN"),
  async (req, res) => {
    const { role, intended_name, identity_number = "" } = req.body;
    if (!["SANTRI", "MEDIS"].includes(role) || !intended_name?.trim()) {
      return res
        .status(400)
        .json({ error: "Peran (SANTRI/MEDIS) dan nama lengkap wajib diisi." });
    }
    const prefix = role === "MEDIS" ? "MED" : "STR";
    const code = `AMH-${prefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const { rows } = await pool.query(
      `INSERT INTO invitation_codes (code, role, intended_name, identity_number, created_by, expires_at)
     VALUES ($1, $2, $3, $4, $5, NOW() + interval '7 days') RETURNING *`,
      [code, role, intended_name.trim(), identity_number.trim(), req.user.id],
    );
    res.status(201).json(rows[0]);
  },
);

app.get(
  "/api/v1/admin/invitations",
  authenticateJWT,
  authorizeRoles(pool, "ADMIN"),
  async (req, res) => {
    const { rows } = await pool.query(
      `SELECT code, role, intended_name, identity_number, used_at, expires_at, created_at
     FROM invitation_codes ORDER BY created_at DESC LIMIT 50`,
    );
    res.json(rows);
  },
);

app.get(
  "/api/v1/admin/stats",
  authenticateJWT,
  authorizeRoles(pool, "ADMIN"),
  async (req, res) => {
    const users = await pool.query(
      `SELECT role, COUNT(*)::int AS total FROM users GROUP BY role`,
    );
    const records = await pool.query(
      `SELECT COUNT(*)::int AS total_encrypted_records FROM medical_records`,
    );
    res.json({
      user_summary: users.rows,
      total_encrypted_records: records.rows[0].total_encrypted_records,
    });
  },
);

if (!process.env.VERCEL) {
  app.listen(process.env.PORT || 4000, () => {
    console.log(
      `AmanahMed API berjalan di http://localhost:${process.env.PORT || 4000}`,
    );
  });
}

export default app;
