'use strict';

/**
 * سكربت بناء نسخة الإنتاج المصغّرة والمحمية (بدون Source Maps وبدون أي مكتبات مدفوعة)
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const fs = require('fs');
const path = require('path');

const SRC_PUBLIC = path.join(__dirname, '..', 'public');
const DIST_PUBLIC = path.join(__dirname, '..', 'dist', 'public');
const BANNER_CSS_JS = '/*! © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك | جميع الحقوق محفوظة */\n';
const BANNER_HTML = '<!-- © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك | جميع الحقوق محفوظة -->\n';

function minifyCss(css) {
  return (
    BANNER_CSS_JS +
    css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*([{}:;,>+~])\s*/g, '$1')
      .replace(/;}/g, '}')
      .trim()
  );
}

function minifyJsSafe(code) {
  // إزالة التعليقات متعددة الأسطر والأسطر الفارغة بأمان دون كسر النصوص أو الروابط (https://)
  const stripped = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('//')) return '';
      return trimmed;
    })
    .filter(Boolean)
    .join('\n');
  return `${BANNER_CSS_JS}${stripped}\n`;
}

function minifyHtml(html) {
  return (
    BANNER_HTML +
    html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\r?\n\s+/g, '\n')
      .trim()
  );
}

function copyAndProtectDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      copyAndProtectDir(srcPath, destPath);
    } else if (entry.name.endsWith('.css')) {
      fs.writeFileSync(destPath, minifyCss(fs.readFileSync(srcPath, 'utf8')), 'utf8');
    } else if (entry.name.endsWith('.js')) {
      fs.writeFileSync(destPath, minifyJsSafe(fs.readFileSync(srcPath, 'utf8')), 'utf8');
    } else if (entry.name.endsWith('.html')) {
      fs.writeFileSync(destPath, minifyHtml(fs.readFileSync(srcPath, 'utf8')), 'utf8');
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

if (fs.existsSync(DIST_PUBLIC)) {
  fs.rmSync(DIST_PUBLIC, { recursive: true, force: true });
}
copyAndProtectDir(SRC_PUBLIC, DIST_PUBLIC);
console.log('✅ تم بناء نسخة الإنتاج المحمية والمصغّرة بنجاح في dist/public');
