import jwt from "jsonwebtoken";

export function authenticateJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Token autentikasi tidak ditemukan." });
  }
  try {
    req.user = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    next();
  } catch {
    return res
      .status(401)
      .json({ error: "Token tidak valid atau kadaluarsa." });
  }
}

export function authorizeRoles(pool, ...allowedRoles) {
  return async (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      const targetPatientId = req.params.patientId || null;
      if (targetPatientId) {
        await pool
          .query(
            `INSERT INTO audit_logs (patient_id, actor_id, actor_role, action, ip_address)
           VALUES ($1, $2, $3, 'DENIED_ACCESS', $4)`,
            [targetPatientId, req.user.id, req.user.role, req.ip],
          )
          .catch(() => {});
      }
      return res.status(403).json({
        error:
          "Akses ditolak (RBAC Strict): Peran Anda tidak berwenang mengakses data medis ini.",
      });
    }
    next();
  };
}
