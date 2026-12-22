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
  ].filter((file) => !/^(?:https?:|data:)/.test(file)).map((file) => file.replace(/\?.*$/, ''));
  assert.ok(used.length >= 15, `찾은 파일이 너무 적음: ${used.length}`);
  assert.deepEqual(used.filter((file) => !assets.includes(file)), []);
  assert.deepEqual(assets.filter((file) => file !== './' && !fs.existsSync(path.join(__dirname, '..', file))), []);
});

// GitHub Pages 는 파일을 10분 동안 기억하게 한다. 주소에 판 번호가 없으면 새 index.html 이 옛 js 와 섞여 단추가 듣지 않는다.
test('웹판 새 판: js 와 css 의 ?v= 가 sw.js 의 VERSION 과 같다', () => {
  const version = read('sw.js').match(/const VERSION = 'v(\d+)';/)[1];
  const own = [...read('index.html').matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(own.length >= 11, `찾은 파일이 너무 적음: ${own.length}`);
  assert.deepEqual(own.filter((file) => !file.endsWith(`?v=${version}`)), []);
});

test('화면 머리의 판 번호가 package.json 과 같다', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.equal(read('index.html').match(/<span class="badge">v([\d.]+)<\/span>/)[1], version.split('.').slice(0, 2).join('.'));
});
