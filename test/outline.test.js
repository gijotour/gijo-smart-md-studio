const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse, plainTitle } = require('../js/outline.js');

const titles = (text) => parse(text).map(({ level, title }) => `${level} ${title}`);

test('목차: 제목을 순서와 단계대로 뽑는다', () => {
  assert.deepEqual(titles('# 하나\n글\n## 둘\n### 셋 ###\n###### 여섯'), ['1 하나', '2 둘', '3 셋', '6 여섯']);
});

test('목차: 제목이 아닌 것은 넣지 않는다', () => {
  assert.deepEqual(titles('#태그\n####### 일곱\n    # 들여 쓴 코드\n글 # 가운데\n# \n#'), []);
});

test('목차: 코드 블록 안의 # 은 제목이 아니다', () => {
  const text = ['# 앞', '```bash', '# 주석', '~~~', '```', '## 가운데', '~~~~', '# 주석', '~~~', '# 아직 코드', '~~~~', '# 뒤'].join('\n');
  assert.deepEqual(titles(text), ['1 앞', '2 가운데', '1 뒤']);
  assert.deepEqual(titles('# 앞\n```\n# 닫지 않은 코드'), ['1 앞']);
});

test('목차: 위치는 그 줄의 첫 글자다', () => {
  const text = `# 하나\n![그림](data:image/png;base64,AAAA)\n\n## 둘\n## 둘`;
  parse(text).forEach(({ start, level }) => assert.equal(text.slice(start, start + level + 1), `${'#'.repeat(level)} `));
  assert.equal(new Set(parse(text).map((item) => item.start)).size, 3); // 같은 제목도 따로 센다
});

test('목차: 화면에 보이는 글만 남긴다', () => {
  assert.equal(plainTitle('**굵게** 와 `code` 와 ~~지움~~'), '굵게 와 code 와 지움');
  assert.equal(plainTitle('[링크](https://example.com) 글 ![그림](a.png)'), '링크 글');
  assert.equal(plainTitle('snake_case_이름 _기울임_ 과 *기울임*'), 'snake_case_이름 기울임 과 기울임');
  assert.equal(plainTitle('1\\. 별표 \\* 그대로'), '1. 별표 * 그대로');
});
