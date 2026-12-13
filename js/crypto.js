// Passphrase encryption for synced data, using the browser's Web Crypto API.
//
// PBKDF2-SHA256 (600,000 iterations) turns the passphrase into an AES-256-GCM
// key. Each upload gets a fresh random IV. GCM is authenticated, so a wrong
// passphrase or a tampered gist fails to decrypt instead of giving garbage.
//
// The envelope stored in the gist is plain JSON, so you can see that it's
// encrypted and with what:
//   { "shiftRhythmEncrypted": 1, "kdf": "PBKDF2-SHA256", "iterations": 600000,
//     "cipher": "AES-256-GCM", "salt": "<b64>", "iv": "<b64>", "data": "<b64>" }

const ITERATIONS = 600_000;
const subtle = () => globalThis.crypto.subtle;

const toB64 = (bytes) => {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Deriving a key is deliberately slow, so keep derived keys for this session.
const keyCache = new Map();

async function deriveKey(passphrase, salt, iterations = ITERATIONS) {
  const id = `${iterations}:${toB64(salt)}:${passphrase}`;
  if (!keyCache.has(id)) {
    const material = await subtle().importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    keyCache.set(id, subtle().deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    ));
  }
  return keyCache.get(id);
}

// One salt per passphrase per session, so repeated uploads reuse the cached key.
const saltFor = new Map();

export const isEncrypted = (obj) => Boolean(obj && obj.shiftRhythmEncrypted === 1 && obj.data);

export async function encryptJSON(value, passphrase) {
  if (!passphrase) throw new Error('A passphrase is needed to encrypt.');
  if (!saltFor.has(passphrase)) saltFor.set(passphrase, crypto.getRandomValues(new Uint8Array(16)));
  const salt = saltFor.get(passphrase);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return {
    shiftRhythmEncrypted: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    cipher: 'AES-256-GCM',
    salt: toB64(salt),
    iv: toB64(iv),
    data: toB64(data),
  };
}

export async function decryptJSON(envelope, passphrase) {
  if (!isEncrypted(envelope)) throw new Error('Not encrypted data.');
  if (!passphrase) {
    const err = new Error('The synced data is locked with a passphrase.');
    err.code = 'locked';
    throw err;
  }
  const key = await deriveKey(passphrase, fromB64(envelope.salt), envelope.iterations || ITERATIONS);
  try {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(envelope.iv) }, key, fromB64(envelope.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    const err = new Error('Wrong passphrase.');
    err.code = 'wrong-passphrase';
    throw err;
  }
}
