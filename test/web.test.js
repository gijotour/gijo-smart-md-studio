const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// 화면이 쓰는 파일이 sw.js 목록에 빠지면 온라인에서는 멀쩡하고 인터넷이 끊겼을 때만 깨진다.
test('웹판 오프라인: 화면이 쓰는 파일이 모두 저장 목록에 있다', () => {
  const assets = JSON.parse(read('sw.js').match(/const ASSETS = (\[[^\]]*\]);/)[1].replace(/,\s*\]$/, ']'));
  const used = [
    ...[...read('index.html').matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]),
    ...[...read('js/export.js').matchAll(/'(vendor\/[^']+\.js)'/g)].map((m) => m[1]),
  ].filter((file) => !/^(?:https?:|data:)/.test(file));
  assert.ok(used.length >= 15, `찾은 파일이 너무 적음: ${used.length}`);
  assert.deepEqual(used.filter((file) => !assets.includes(file)), []);
  assert.deepEqual(assets.filter((file) => file !== './' && !fs.existsSync(path.join(__dirname, '..', file))), []);
});
