const b64Encode = (buf) => {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
};

const b64Decode = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

async function deriveWrappingKey(secret, saltBytes) {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations: 100000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function wrapPrivateKeyBytes(privRaw, secret) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappingKey = await deriveWrappingKey(secret, salt);
  const wrapped = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    wrappingKey,
    privRaw,
  );
  return {
    encrypted_private_key: `${b64Encode(iv)}:${b64Encode(wrapped)}`,
    key_salt: b64Encode(salt),
  };
}

// Generate Kunci Pemulihan 16-karakter (mudah dibaca tanpa huruf/angka ambigu)
export function generateRecoveryKey() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = crypto.getRandomValues(new Uint8Array(16));
  const raw = Array.from(rand, (b) => chars[b % chars.length]).join("");
  return `AMH-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

// 1. Generate Pasangan Kunci RSA-OAEP 2048 + Dual Wrap (Password & Recovery Key)
export async function generateUserKeyPair(passphrase) {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"],
  );
  const pubRaw = await crypto.subtle.exportKey("spki", keyPair.publicKey);
  const privRaw = await crypto.subtle.exportKey("pkcs8", keyPair.privateKey);

  const recoveryKey = generateRecoveryKey();
  const passWrapped = await wrapPrivateKeyBytes(privRaw, passphrase);
  const recWrapped = await wrapPrivateKeyBytes(privRaw, recoveryKey);

  return {
    public_key_pem: b64Encode(pubRaw),
    encrypted_private_key: passWrapped.encrypted_private_key,
    key_salt: passWrapped.key_salt,
    recovery_encrypted_private_key: recWrapped.encrypted_private_key,
    recovery_key_salt: recWrapped.key_salt,
    recovery_key: recoveryKey,
  };
}

// 2. Dekripsi Private Key saat Login (extractable: true agar bisa disimpan sementara di sessionStorage tab)
export async function unlockPrivateKey(
  encryptedPrivateKeyStr,
  keySaltB64,
  passphrase,
) {
  const [ivB64, wrappedB64] = encryptedPrivateKeyStr.split(":");
  const wrappingKey = await deriveWrappingKey(
    passphrase,
    b64Decode(keySaltB64),
  );
  const privRaw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64Decode(ivB64) },
    wrappingKey,
    b64Decode(wrappedB64),
  );
  return crypto.subtle.importKey(
    "pkcs8",
    privRaw,
    { name: "RSA-OAEP", hash: "SHA-256" },
    true,
    ["decrypt"],
  );
}

// 3. Re-wrap Private Key menggunakan Password Baru saat Reset Password
export async function rewrapPrivateKeyWithNewPassword(
  recoveryEncryptedPrivStr,
  recoverySaltB64,
  recoveryKey,
  newPassword,
) {
  const [ivB64, wrappedB64] = recoveryEncryptedPrivStr.split(":");
  const recWrappingKey = await deriveWrappingKey(
    recoveryKey.trim().toUpperCase(),
    b64Decode(recoverySaltB64),
  );
  const privRaw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64Decode(ivB64) },
    recWrappingKey,
    b64Decode(wrappedB64),
  );
  return wrapPrivateKeyBytes(privRaw, newPassword);
}

// 4. Simpan & Pulihkan Private Key di sessionStorage saat F5 Refresh
export async function exportPrivateKeyToJwk(privateKey) {
  return crypto.subtle.exportKey("jwk", privateKey);
}

export async function importPrivateKeyFromJwk(jwk) {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    true,
    ["decrypt"],
  );
}

// 5. Enkripsi & Dekripsi Rekam Medis (AES-256-GCM + RSA-OAEP)
export async function encryptMedicalRecord(recordObj, patientPublicKeyB64) {
  const dek = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encodedPayload = new TextEncoder().encode(JSON.stringify(recordObj));

  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    dek,
    encodedPayload,
  );
  const cipherBytes = new Uint8Array(cipherBuf);
  const ciphertext = cipherBytes.slice(0, cipherBytes.length - 16);
  const authTag = cipherBytes.slice(cipherBytes.length - 16);

  const rawDek = await crypto.subtle.exportKey("raw", dek);
  const pubKey = await crypto.subtle.importKey(
    "spki",
    b64Decode(patientPublicKeyB64),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  const encryptedDek = await crypto.subtle.encrypt(
    { name: "RSA-OAEP" },
    pubKey,
    rawDek,
  );

  return {
    ciphertext: b64Encode(ciphertext),
    iv: b64Encode(iv),
    auth_tag: b64Encode(authTag),
    encrypted_dek_for_patient: b64Encode(encryptedDek),
  };
}

export async function decryptMedicalRecord(
  record,
  encryptedDekB64,
  privateKey,
) {
  const rawDek = await crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    privateKey,
    b64Decode(encryptedDekB64),
  );
  const dek = await crypto.subtle.importKey(
    "raw",
    rawDek,
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );

  const ct = b64Decode(record.ciphertext);
  const tag = b64Decode(record.auth_tag);
  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct);
  combined.set(tag, ct.length);

  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64Decode(record.iv) },
    dek,
    combined,
  );
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

export async function rewrapDekForMedic(
  encryptedDekForPatientB64,
  patientPrivateKey,
  medicPublicKeyB64,
) {
  const rawDek = await crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    patientPrivateKey,
    b64Decode(encryptedDekForPatientB64),
  );
  const medicPubKey = await crypto.subtle.importKey(
    "spki",
    b64Decode(medicPublicKeyB64),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  const encryptedForMedic = await crypto.subtle.encrypt(
    { name: "RSA-OAEP" },
    medicPubKey,
    rawDek,
  );
  return b64Encode(encryptedForMedic);
}

// 6. Buat / Perbarui Kunci Pemulihan untuk akun lama yang sedang login
export async function createRecoveryBackupForExistingKey(privateKey) {
  const privRaw = await crypto.subtle.exportKey("pkcs8", privateKey);
  const recoveryKey = generateRecoveryKey();
  const wrapped = await wrapPrivateKeyBytes(privRaw, recoveryKey);
  return {
    recovery_encrypted_private_key: wrapped.encrypted_private_key,
    recovery_key_salt: wrapped.key_salt,
    recovery_key: recoveryKey,
  };
}
