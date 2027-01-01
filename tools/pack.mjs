#!/usr/bin/env node
/**
 * 把扩展打包成可上传 Chrome Web Store 的 zip（零依赖，只用 Node 内置模块）。
 *
 * 用法（项目根目录执行）：
 *   node tools/pack.mjs
 *
 * 自动读取 manifest.json 的 version，生成 build/GD-sync-<version>.zip。
 * 只打包扩展运行必需的文件，不包含 README / STORE / PRIVACY / store / build / .idea / tools。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INCLUDE = [
  'manifest.json',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png',
];

/* ---------- CRC32 ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------- DOS 时间格式（ZIP 头里用的） ---------- */
function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | (Math.floor(date.getSeconds() / 2) & 0x1f);
  const day = ((year - 1980) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, day };
}

/* ---------- 生成 ZIP：每个文件 deflate 压缩，名字存 UTF-8 ---------- */
function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data, mtime } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const { time, day } = dosDateTime(mtime);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);       // 本地文件头签名
    local.writeUInt16LE(20, 4);               // 解压所需版本
    local.writeUInt16LE(0x0800, 6);           // 标志位：文件名为 UTF-8
    local.writeUInt16LE(8, 8);                // 压缩方法：deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);               // extra 长度
    localParts.push(local, nameBuf, deflated);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);     // 中央目录头签名
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(deflated.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);        // 对应本地头偏移
    centralParts.push(central, nameBuf);

    offset += 30 + nameBuf.length + deflated.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);           // 中央目录结束记录
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, ...centralParts, end]);
}

/* ---------- 主流程 ---------- */
const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
const version = manifest.version;
const outDir = join(ROOT, 'build');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `GD-sync-${version}.zip`);

const entries = INCLUDE.map((rel) => {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) {
    console.error('缺少文件: ' + rel);
    process.exit(1);
  }
  return { name: rel, data: readFileSync(abs), mtime: statSync(abs).mtime };
});

writeFileSync(outFile, makeZip(entries));

console.log(`已生成: ${outFile} | ${statSync(outFile).size} bytes | version ${version}`);
console.log('zip 内容:');
for (const e of entries) console.log('  ', e.name);
console.log(`zip 内 manifest: name = ${manifest.name}, version = ${manifest.version}`);
console.log(`zip 内 client_id = ${manifest.oauth2.client_id}`);
