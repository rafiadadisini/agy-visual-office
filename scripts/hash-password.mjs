#!/usr/bin/env node

import { randomBytes, scrypt } from "node:crypto";

const SCRYPT_SALT_BYTES = 16;
const SCRYPT_KEY_BYTES = 64;
const AUTH_SECRET_BYTES = 32;
const SCRYPT_OPTIONS = {
  N: 65536,
  r: 8,
  p: 1,
  maxmem: 128 * 1024 * 1024,
};

const HELP_TEXT = `Usage: node scripts/hash-password.mjs [options]

Generates a scrypt password hash (AUTH_PASSWORD_HASH) and a random session secret
(AUTH_SECRET) compatible with AGY Visual Office authentication.

Options:
  --stdin        Read the password from standard input instead of an interactive TTY.
  --hash-only    Output only the generated scrypt hash string.
  --secret-only  Output only a newly generated 64-character hex AUTH_SECRET.
  --json         Format the output as a JSON object.
  -h, --help     Display this help message and exit.

Security note:
  Passing passwords via CLI arguments is strictly prohibited to prevent exposure
  in OS process lists. Use interactive TTY input or pipe via --stdin.`;

/**
 * Menguraikan argumen baris perintah serta menolak argumen posisional atau flag yang tidak dikenal.
 */
function parseCliArgs(argv) {
  const options = {
    stdin: false,
    hashOnly: false,
    secretOnly: false,
    json: false,
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--stdin") {
      options.stdin = true;
    } else if (arg === "--hash-only") {
      options.hashOnly = true;
    } else if (arg === "--secret-only") {
      options.secretOnly = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}. Use --help to view supported options.`);
    } else {
      throw new Error("Positional arguments are not allowed. Pass passwords via interactive TTY or --stdin.");
    }
  }

  if (options.hashOnly && options.secretOnly) {
    throw new Error("Options --hash-only and --secret-only cannot be used together.");
  }
  if (options.hashOnly && options.json) {
    throw new Error("Options --hash-only and --json cannot be used together.");
  }
  if (options.secretOnly && options.stdin) {
    throw new Error("Options --secret-only and --stdin cannot be used together.");
  }

  return options;
}

/**
 * Menghasilkan secret sesi acak sepanjang 64 karakter hex.
 */
function generateAuthSecret() {
  return randomBytes(AUTH_SECRET_BYTES).toString("hex");
}

/**
 * Menurunkan kunci biner dan membentuk hash kata sandi dalam format scrypt$<saltHex>$<derivedKeyHex>.
 */
function hashPassword(password) {
  const saltHex = randomBytes(SCRYPT_SALT_BYTES).toString("hex");

  return new Promise((resolve, reject) => {
    scrypt(password, saltHex, SCRYPT_KEY_BYTES, SCRYPT_OPTIONS, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(`scrypt$${saltHex}$${derivedKey.toString("hex")}`);
    });
  });
}

/**
 * Membaca kata sandi dari standard input dan menghapus satu akhiran baris trailing.
 */
async function readPasswordFromStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  const password = raw.replace(/(?:\r\n|\n)$/, "");

  if (!password) {
    throw new Error("Password received from standard input must not be empty.");
  }

  return password;
}

/**
 * Membaca satu input kata sandi secara tersembunyi tanpa menampilkan karakter pada terminal TTY.
 */
function readHiddenLine(promptLabel) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    const chars = [];
    let settled = false;

    const cleanup = () => {
      stdin.removeListener("data", onData);
      if (typeof stdin.setRawMode === "function") {
        stdin.setRawMode(Boolean(wasRaw));
      }
      stdin.pause();
    };

    const finish = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      process.stderr.write("\n");
      resolve(value);
    };

    const abort = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      process.stderr.write("\n");
      reject(error);
    };

    const onData = (chunk) => {
      const text = chunk.toString("utf8");
      for (const char of text) {
        if (char === "\u0003") {
          abort(new Error("Password input cancelled by user."));
          return;
        }
        if (char === "\r" || char === "\n" || char === "\u0004") {
          finish(chars.join(""));
          return;
        }
        if (char === "\u007f" || char === "\b") {
          chars.pop();
          continue;
        }
        const codePoint = char.codePointAt(0);
        if (codePoint !== undefined && codePoint >= 32) {
          chars.push(char);
        }
      }
    };

    process.stderr.write(promptLabel);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

/**
 * Meminta kata sandi dan konfirmasinya secara interaktif melalui terminal TTY.
 */
async function readPasswordInteractive() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    throw new Error("Interactive input requires a TTY. Use --stdin to read the password from standard input.");
  }

  const password = await readHiddenLine("Enter password: ");
  if (!password) {
    throw new Error("Password must not be empty.");
  }

  const confirmation = await readHiddenLine("Confirm password: ");
  if (password !== confirmation) {
    throw new Error("Passwords do not match.");
  }

  return password;
}

/**
 * Mencetak hasil hash dan secret ke standard output sesuai mode format yang dipilih.
 */
function printOutput(options, payload) {
  if (options.json) {
    const jsonPayload = options.secretOnly
      ? { secret: payload.secret }
      : { hash: payload.hash, secret: payload.secret };
    process.stdout.write(`${JSON.stringify(jsonPayload)}\n`);
    return;
  }

  if (options.secretOnly) {
    process.stdout.write(`${payload.secret}\n`);
    return;
  }

  if (options.hashOnly) {
    process.stdout.write(`${payload.hash}\n`);
    return;
  }

  process.stdout.write(`AUTH_PASSWORD_HASH='${payload.hash}'\nAUTH_SECRET=${payload.secret}\n`);
}

/**
 * Menjalankan alur utama CLI untuk membuat hash kata sandi dan secret autentikasi.
 */
async function main() {
  const options = parseCliArgs(process.argv.slice(2));

  if (options.help) {
    process.stdout.write(`${HELP_TEXT}\n`);
    return;
  }

  const secret = generateAuthSecret();
  if (options.secretOnly) {
    printOutput(options, { secret });
    return;
  }

  const password = options.stdin
    ? await readPasswordFromStdin()
    : await readPasswordInteractive();

  const hash = await hashPassword(password);
  printOutput(options, { hash, secret });
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error: ${message}\n`);
  process.exitCode = 1;
});
