#!/usr/bin/env node
'use strict';

/**
 * Generator hash password bcrypt untuk BOROPLAN.
 *
 * Penggunaan:
 *   npm run hash
 *   node scripts/generate_password_hash.js --role=admin
 *   node scripts/generate_password_hash.js --role=super_admin
 *   node scripts/generate_password_hash.js --rounds=12 --quiet
 *   BOROPLAN_PASSWORD='password-ku' node scripts/generate_password_hash.js --role=admin --quiet
 *
 * Hasil hash ditempel ke .env:
 *   ADMIN_PASSWORD_HASH=$2b$12$...
 *   SUPER_ADMIN_PASSWORD_HASH=$2b$12$...
 */

const bcrypt = require('bcryptjs');

const DEFAULT_ROUNDS = 12;
const MIN_LENGTH = 6;
const VALID_ROLES = ['admin', 'super_admin'];

function printHelp() {
  console.log(`
Generator hash password BOROPLAN (bcrypt)

Opsi:
  --role=admin|super_admin   Pilih variabel .env yang ditampilkan (default: admin)
  --rounds=N                 Biaya bcrypt 4-15 (default: ${DEFAULT_ROUNDS})
  --password=...             Password langsung (tidak disarankan: terlihat di riwayat shell)
  --quiet, -q                Cetak hash saja (untuk scripting)
  --help, -h                 Tampilkan bantuan ini

Sumber password (berurutan):
  1. --password=...
  2. environment BOROPLAN_PASSWORD
  3. prompt interaktif (input tersembunyi)
  4. stdin (jika bukan TTY)

Contoh:
  npm run hash
  npm run hash -- --role=super_admin
  BOROPLAN_PASSWORD='rahasia123' node scripts/generate_password_hash.js --role=admin --quiet
`);
}

function parseArgs(argv) {
  const opts = {
    rounds: DEFAULT_ROUNDS,
    role: 'admin',
    password: null,
    quiet: false,
    help: false
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--quiet' || arg === '-q') {
      opts.quiet = true;
    } else if (arg.startsWith('--rounds=')) {
      const rounds = Number(arg.slice('--rounds='.length));
      if (!Number.isInteger(rounds) || rounds < 4 || rounds > 15) {
        throw new Error('--rounds harus bilangan bulat 4-15.');
      }
      opts.rounds = rounds;
    } else if (arg.startsWith('--role=')) {
      const role = arg.slice('--role='.length);
      if (!VALID_ROLES.includes(role)) {
        throw new Error('--role harus "admin" atau "super_admin".');
      }
      opts.role = role;
    } else if (arg.startsWith('--password=')) {
      opts.password = arg.slice('--password='.length);
    } else {
      throw new Error(`Argumen tidak dikenal: ${arg}`);
    }
  }

  return opts;
}

function askHidden(query) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    stdout.write(query);
    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');

    let value = '';

    function cleanup() {
      stdin.removeListener('data', onData);
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause();
    }

    function onData(chunk) {
      for (const char of chunk) {
        if (char === '\r' || char === '\n' || char === '\u0004') {
          cleanup();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          cleanup();
          stdout.write('\n');
          process.exit(130);
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    }

    stdin.on('data', onData);
  });
}

function readFromStdin() {
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data.replace(/\r?\n$/, '')));
    process.stdin.on('error', reject);
  });
}

async function readPassword(opts) {
  if (opts.password !== null) return opts.password;
  if (process.env.BOROPLAN_PASSWORD) return process.env.BOROPLAN_PASSWORD;
  if (!process.stdin.isTTY) return readFromStdin();
  return askHidden('Password baru: ');
}

async function main() {
  let opts;

  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exitCode = 1;
    return;
  }

  if (opts.help) {
    printHelp();
    return;
  }

  try {
    const password = await readPassword(opts);

    if (!password || password.length < MIN_LENGTH) {
      throw new Error(`Password minimal ${MIN_LENGTH} karakter.`);
    }

    const hash = await bcrypt.hash(password, opts.rounds);
    const envKey = opts.role === 'super_admin'
      ? 'SUPER_ADMIN_PASSWORD_HASH'
      : 'ADMIN_PASSWORD_HASH';

    if (opts.quiet) {
      console.log(hash);
      return;
    }

    console.log('');
    console.log(`Hash bcrypt berhasil dibuat (cost ${opts.rounds}).`);
    console.log('');
    console.log('Tempel ke .env:');
    console.log(`${envKey}=${hash}`);
    console.log('');
    console.log('Catatan:');
    console.log('- Jangan commit file .env.');
    console.log('- Jika memakai --password, hapus perintah dari riwayat shell.');
    console.log('- Hash ini tidak dapat dikembalikan menjadi password asli.');
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exitCode = 1;
  }
}

main();
