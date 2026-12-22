const { test } = require('node:test');
const assert = require('node:assert/strict');
const { textRanges, textLength, findAll, applyEdits } = require('../js/find.js');

const IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg/abc+ABC==';

const replaceAll = (text, query, insert, options) => {
  const starts = findAll(text, query, options);
  return applyEdits(text, starts.map((start) => ({ start, end: start + query.length, insert })));
};

test('찾기: 나온 자리를 앞에서부터 모두 준다', () => {
  assert.deepEqual(findAll('모달 창과 모달', '모달'), [0, 6]);
  assert.deepEqual(findAll('aaaa', 'aa'), [0, 2]); // 겹쳐 세지 않는다
  assert.deepEqual(findAll('아무 글', ''), []);
  assert.deepEqual(findAll('', '글'), []);
});

test('찾기: 기호를 글자 그대로 찾는다', () => {
  assert.deepEqual(findAll('a.b (1+1) [x] $& \\n', '.'), [1]);
  assert.deepEqual(findAll('a.b (1+1) [x]', '(1+1)'), [4]);
  assert.deepEqual(findAll('**굵게** 와 *', '**'), [0, 4]);
});

test('찾기: 대소문자를 가리거나 가리지 않는다', () => {
  assert.deepEqual(findAll('API api Api', 'api'), [0, 4, 8]);
  assert.deepEqual(findAll('API api Api', 'api', { matchCase: true }), [4]);
});

test('찾기: 그림 데이터 안은 찾지 않는다', () => {
  const text = `abc ![그림 abc](${IMAGE}) abc\n<img src="${IMAGE}"> abc`;
  const found = findAll(text, 'abc');
  assert.equal(found.length, 4);
  found.forEach((start) => assert.equal(text.slice(start, start + 3), 'abc'));
  assert.deepEqual(findAll(text, 'iVBOR'), []);
  assert.deepEqual(findAll(text, 'image/png'), []);
});

test('찾기: 구간은 그림만 빼고 글을 모두 덮는다', () => {
  const text = `앞 ${IMAGE}) 가운데 ${IMAGE}`;
  const ranges = textRanges(text);
  assert.equal(ranges.map(([from, to]) => text.slice(from, to)).join('|'), '앞 |) 가운데 |');
  assert.deepEqual(textRanges('그림 없음'), [[0, 5]]);
});

test('모두 바꾸기: 그림은 한 글자도 바뀌지 않는다', () => {
  const text = `A ![A](${IMAGE}) A`;
  const { text: after } = replaceAll(text, 'A', '가나다', { matchCase: true });
  assert.equal(after, `가나다 ![가나다](${IMAGE}) 가나다`);
});

test('모두 바꾸기: 바꿀 말의 $ 와 역슬래시를 그대로 넣는다', () => {
  assert.equal(replaceAll('값 값', '값', '$& $1 \\n').text, '$& $1 \\n $& $1 \\n');
});

test('되돌리기: 길이가 달라져도 원래 글로 돌아온다', () => {
  const text = `모달 ![모달](${IMAGE})\n모달모달 끝`;
  for (const insert of ['', '창', '아주 긴 모달 창', '모달']) {
    const { text: after, inverse } = replaceAll(text, '모달', insert);
    assert.equal(applyEdits(after, inverse).text, text);
  }
});

test('되돌리기: 하나씩 바꾼 것을 거꾸로 되돌린다', () => {
  const steps = [];
  let text = '가 나 가 나 가';
  for (let start = findAll(text, '가')[0]; start !== undefined; start = findAll(text, '가')[0]) {
    const done = applyEdits(text, [{ start, end: start + 1, insert: '다라' }]);
    steps.push(done.inverse);
    text = done.text;
  }
  assert.equal(text, '다라 나 다라 나 다라');
  while (steps.length) text = applyEdits(text, steps.pop()).text;
  assert.equal(text, '가 나 가 나 가');
});

test('글자 수: 그림 데이터는 세지 않는다', () => {
  assert.equal(textLength(''), 0);
  assert.equal(textLength('가나 다\n라'), 6);
  assert.equal(textLength(`가![그림](${IMAGE})나`), '가![그림]()나'.length);
  assert.equal(textLength(`${IMAGE} ${IMAGE}`), 1);
});
