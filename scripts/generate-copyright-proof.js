'use strict';

/**
 * مولّد شهادة البصمات التشفيرية SHA-256 لإثبات الملكية والأسبقية الزمنية
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LEGAL_DIR = path.join(ROOT, 'legal');
const INCLUDE_DIRS = ['src', 'public', 'scripts', 'deploy', 'tests'];
const INCLUDE_ROOT_FILES = ['package.json', 'LICENSE', 'README.md', 'Dockerfile', 'render.yaml', 'promo-post.jpg'];

function walkFiles(dir, relPrefix = '') {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'copyright.txt') continue; // يُكتب بعد الحساب لتجنب الاعتماد الدائري
    const fullPath = path.join(dir, entry.name);
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...walkFiles(fullPath, relPath));
    } else {
      out.push({ fullPath, relPath });
    }
  }
  return out;
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    hash: crypto.createHash('sha256').update(buf).digest('hex'),
    bytes: buf.length
  };
}

fs.mkdirSync(LEGAL_DIR, { recursive: true });

const files = [];
for (const rf of INCLUDE_ROOT_FILES) {
  const fp = path.join(ROOT, rf);
  if (fs.existsSync(fp)) files.push({ fullPath: fp, relPath: rf });
}
for (const dir of INCLUDE_DIRS) {
  files.push(...walkFiles(path.join(ROOT, dir), dir));
}

const timestampUtc = new Date().toISOString();
const rows = files.map((f) => {
  const { hash, bytes } = sha256File(f.fullPath);
  return { relPath: f.relPath, hash, bytes };
});

const manifestLines = [
  '================================================================================',
  'CRYPTOGRAPHIC COPYRIGHT MANIFEST (SHA-256) — شهادة البصمة التشفيرية لإثبات الملكية',
  '================================================================================',
  'Project Name / اسم المشروع : أغراب بس أحباب (Aghrab Bas Ahbab)',
  'Author & Owner / المالك    : معاذ مبارك (Moath Mubarak)',
  'Official URL / الرابط      : https://aghrab-bas-ahbab.onrender.com',
  'Private Repository         : https://github.com/MEDINYA89/AGRAB-BAS-AHBAB',
  `Generated At (UTC)         : ${timestampUtc}`,
  `Total Verified Files       : ${rows.length}`,
  'License                    : Proprietary — All Rights Reserved © 2026 Moath Mubarak',
  '--------------------------------------------------------------------------------',
  ...rows.map((r) => `${r.hash}  ${r.relPath} (${r.bytes} bytes)`),
  '================================================================================'
];

const manifestText = `${manifestLines.join('\n')}\n`;
const masterHash = crypto.createHash('sha256').update(manifestText, 'utf8').digest('hex');

const manifestPath = path.join(LEGAL_DIR, 'SHA256-MANIFEST.txt');
fs.writeFileSync(manifestPath, manifestText, 'utf8');

const masterPath = path.join(LEGAL_DIR, 'MASTER-HASH.txt');
fs.writeFileSync(
  masterPath,
  [
    `Master SHA-256 Digest: ${masterHash}`,
    `Manifest File: legal/SHA256-MANIFEST.txt`,
    `Owner: معاذ مبارك (Moath Mubarak)`,
    `Project: أغراب بس أحباب (Aghrab Bas Ahbab)`,
    `Date (UTC): ${timestampUtc}`,
    '',
    'How to stamp this proof for FREE on the Bitcoin blockchain:',
    '1. Visit https://opentimestamps.org',
    '2. Drag and drop legal/SHA256-MANIFEST.txt onto the "Stamp" box.',
    '3. Download and safely keep the resulting SHA256-MANIFEST.txt.ots file alongside SHA256-MANIFEST.txt.'
  ].join('\n') + '\n',
  'utf8'
);

const publicCopyrightPath = path.join(ROOT, 'public', 'copyright.txt');
fs.writeFileSync(
  publicCopyrightPath,
  [
    '© 2026 أغراب بس أحباب (Aghrab Bas Ahbab) — جميع الحقوق محفوظة',
    'برمجة وتطوير وملكية: معاذ مبارك (Moath Mubarak)',
    'Official URL: https://aghrab-bas-ahbab.onrender.com',
    `Cryptographic Proof Master SHA-256: ${masterHash}`,
    `Proof Date (UTC): ${timestampUtc}`,
    '',
    'All source code, UI design, visual assets, branding, game engines, and architecture',
    'are proprietary and protected under international copyright law (Berne Convention).',
    'Unauthorized copying, cloning, scraping, framing, or redistribution is strictly prohibited',
    'and subject to immediate DMCA takedown and legal action.'
  ].join('\n') + '\n',
  'utf8'
);

console.log(`✅ Generated SHA-256 manifest for ${rows.length} files.`);
console.log(`🔑 Master SHA-256: ${masterHash}`);
