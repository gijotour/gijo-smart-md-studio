// 문서 안에서 찾기·바꾸기. export.js 처럼 전역 모듈(window.GijoFind)이다.
//
// 편집 칸은 <textarea> 라 안의 글자에 색을 칠할 수 없다. 그래서 찾기를 여는 동안만 같은 글을 같은 폭·글꼴로
// 한 벌 더 겹쳐 놓고(글자는 투명, 마우스는 통과) 찾은 자리에만 색을 칠한다. 닫으면 지운다.
//
// 그림은 글 속에 base64 글자로 들어 있다. 찾기와 바꾸기는 그 구간을 건너뛴다.
// 「모두 바꾸기」가 그 안의 글자를 바꾸면 그림이 깨지기 때문이다.
const GijoFind = (() => {
  const MAX_PAINTED = 3000; // 한 글자로 찾으면 수만 곳이 나온다. 색은 여기까지만 칠하고 개수는 다 센다
  const MAX_UNDO = 20;
  const HIGHLIGHT = 'gijo-find'; // css/style.css 의 ::highlight(gijo-find)

  // --- 글 다루기: 화면을 모르는 함수들. test/find.test.js 가 본다 ---

  /** 그림 데이터를 뺀 나머지 구간 [시작, 끝) 목록. */
  function textRanges(text) {
    const imageStart = /data:image\/[a-z+.-]+;base64,/gi;
    const notBase64 = /[^A-Za-z0-9+/=]/g;
    const ranges = [];
    let from = 0;
    for (let m = imageStart.exec(text); m; m = imageStart.exec(text)) {
      ranges.push([from, m.index]);
      notBase64.lastIndex = m.index + m[0].length;
      const stop = notBase64.exec(text);
      from = stop ? stop.index : text.length;
      imageStart.lastIndex = from;
    }
    ranges.push([from, text.length]);
    return ranges;
  }

  /** 사람이 쓴 글자 수. 그림 데이터는 세지 않는다. */
  const textLength = (text) => textRanges(text).reduce((sum, [from, to]) => sum + to - from, 0);

  /** query 가 나오는 자리(시작 위치) 목록. */
  function findAll(text, query, { matchCase = false, ranges = textRanges(text) } = {}) {
    if (!query) return [];
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi');
    const found = [];
    for (const [from, to] of ranges) {
      for (const m of text.slice(from, to).matchAll(pattern)) found.push(from + m.index);
    }
    return found;
  }

  /** edits(앞에서 뒤로, 겹치지 않음)를 한 번에 적용한다. inverse 는 그대로 되돌리는 edits 다. */
  function applyEdits(text, edits) {
    const parts = [];
    const inverse = [];
    let pos = 0;
    let shift = 0;
    for (const { start, end, insert } of edits) {
      parts.push(text.slice(pos, start), insert);
      inverse.push({ start: start + shift, end: start + shift + insert.length, insert: text.slice(start, end) });
      shift += insert.length - (end - start);
      pos = end;
    }
    parts.push(text.slice(pos));
    return { text: parts.join(''), inverse };
  }

  // --- 편집 칸의 글자 자리 재기 ---

  const COPIED_STYLES = [
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariant', 'fontFeatureSettings',
    'letterSpacing', 'wordSpacing', 'tabSize', 'textIndent', 'textTransform', 'textAlign', 'direction',
    'whiteSpace', 'overflowWrap', 'wordBreak', 'lineBreak', 'paddingTop', 'paddingBottom',
  ];

  /**
   * 아이폰·아이패드의 글 칸에는 스타일에 나타나지 않는 안쪽 여백이 좌우 3px 씩 더 있어, 같은 폭에서도 글이 먼저 꺾인다.
   * 두 글자가 겨우 들어가는 글 칸을 만들어 꺾이는지로 가린다.
   */
  let hiddenPadding = null;
  function measureHiddenPadding() {
    if (hiddenPadding === null) {
      const probe = document.createElement('textarea');
      probe.style.cssText = 'position:absolute;visibility:hidden;box-sizing:content-box;width:2.2ch;height:0;min-height:0;'
        + 'padding:0;border:0;overflow:hidden;font:10px/10px monospace;white-space:pre-wrap;overflow-wrap:anywhere';
      probe.value = '00';
      document.body.appendChild(probe);
      hiddenPadding = probe.scrollHeight > 15 ? 3 : 0;
      probe.remove();
    }
    return hiddenPadding;
  }

  function matchEditorStyle(el, editor) {
    const style = getComputedStyle(editor);
    COPIED_STYLES.forEach((name) => { el.style[name] = style[name]; });
    // 줄 높이는 px 이 아니라 배수로 옮긴다. px 로 옮기면 글자 크기에 따라 한 줄에 1/64px 씩 밀려, 긴 문서에서 몇 줄이 어긋난다.
    el.style.lineHeight = parseFloat(style.lineHeight) / parseFloat(style.fontSize) || style.lineHeight;
    el.style.paddingLeft = `${parseFloat(style.paddingLeft) + measureHiddenPadding()}px`;
    el.style.paddingRight = `${parseFloat(style.paddingRight) + measureHiddenPadding()}px`;
    el.style.boxSizing = 'border-box';
    el.style.width = `${editor.clientWidth}px`; // 스크롤바를 뺀 폭
  }

  /** index 번째 글자가 있는 줄의 위쪽 위치(px). index 는 줄의 첫 글자여야 한다. */
  function topOfLine(editor, index) {
    const copy = document.createElement('div');
    copy.className = 'find-copy';
    matchEditorStyle(copy, editor);
    copy.style.paddingBottom = '0';
    copy.style.visibility = 'hidden';
    copy.textContent = editor.value.slice(0, index);
    editor.parentElement.appendChild(copy);
    const top = copy.offsetHeight;
    copy.remove();
    return top;
  }

  // --- 찾기 줄 ---

  /**
   * @param {{
   *   editor: HTMLTextAreaElement,
   *   scroller: HTMLElement,      // 워드 문서 모드에서 스크롤되는 바깥
   *   docKey: () => unknown,      // 지금 열린 문서. 다른 문서로 옮긴 뒤 되돌리기가 엉뚱한 글에 쓰이지 않게
   *   onOpen: () => void,         // 편집 칸이 보이게(폰의 「미리보기」 탭에서 열었을 때)
   *   onEdit: () => void,         // 글을 바꾼 뒤 미리보기·저장
   * }} options
   */
  function attach({ editor, scroller, docKey, onOpen, onEdit }) {
    const $ = (id) => document.getElementById(id);
    const bar = $('find-bar');
    const input = $('find-input');
    const count = $('find-count');
    const replaceRow = $('replace-row');
    const replaceInput = $('replace-input');
    const btnMode = $('btn-find-mode');
    const btnCase = $('btn-find-case');
    const btnUndo = $('btn-replace-undo');
    const needsMatch = [$('btn-find-prev'), $('btn-find-next'), $('btn-replace'), $('btn-replace-all')];
    const canPaint = typeof Highlight === 'function' && !!(window.CSS && CSS.highlights);

    let matches = [];
    let current = -1;
    let matchCase = false;
    let layer = null; // { root, copy, node, box }
    let resize = null;
    let refreshTimer = null;
    let rangesOf = { text: null, ranges: null };
    const undoStack = [];
    let undoState = { text: null, doc: null }; // 마지막으로 바꾸거나 되돌린 직후의 글

    const isOpen = () => !bar.hidden;
    const isTouch = () => window.matchMedia('(pointer: coarse)').matches; // 글 칸에 초점을 주면 자판이 올라오는 기기

    /**
     * 편집 칸을 scrollTop 으로 옮긴다. 워드 문서 모드에서는 바깥(scroller)도 스크롤되고 찾기 줄이 그 위쪽을 덮으므로,
     * 글의 top 위치가 덮이지 않은 곳에 보이게 바깥도 맞춘다.
     */
    function scrollTo(scrollTop, top) {
      editor.scrollTop = Math.max(0, scrollTop);
      if (scroller.scrollHeight <= scroller.clientHeight) return;
      const outer = scroller.getBoundingClientRect();
      const from = isOpen() ? Math.max(outer.top, bar.getBoundingClientRect().bottom) : outer.top;
      const y = editor.getBoundingClientRect().top + top - editor.scrollTop;
      if (y < from + 8 || y > outer.bottom - 40) scroller.scrollTop += y - from - (outer.bottom - from) * 0.35;
    }

    /** 편집 칸을 index 번째 글자(줄의 첫 글자)가 있는 줄로 옮긴다. 목차가 쓴다. */
    function scrollToLine(index) {
      const top = topOfLine(editor, index);
      scrollTo(top - 12, top);
    }

    // 겹쳐 놓는 글
    function buildLayer() {
      const root = document.createElement('div');
      root.className = 'find-layer';
      root.setAttribute('aria-hidden', 'true');
      const copy = document.createElement('div');
      copy.className = 'find-copy';
      const node = document.createTextNode('');
      const box = document.createElement('div');
      copy.append(node, box);
      root.appendChild(copy);
      editor.after(root);
      layer = { root, copy, node, box };
      resize = new ResizeObserver(() => { placeLayer(); drawCurrent(); });
      resize.observe(editor);
      placeLayer();
    }

    function dropLayer() {
      if (!layer) return;
      resize.disconnect();
      layer.root.remove();
      layer = null;
      if (canPaint) CSS.highlights.delete(HIGHLIGHT);
    }

    function placeLayer() {
      const { root, copy } = layer;
      root.style.top = `${editor.offsetTop + editor.clientTop}px`;
      root.style.left = `${editor.offsetLeft + editor.clientLeft}px`;
      root.style.width = `${editor.clientWidth}px`;
      root.style.height = `${editor.clientHeight}px`;
      matchEditorStyle(copy, editor);
      root.scrollTop = editor.scrollTop;
    }

    function rangeAt(start) {
      const range = document.createRange();
      range.setStart(layer.node, start);
      range.setEnd(layer.node, start + input.value.length);
      return range;
    }

    function paint() {
      const text = `${editor.value}\n`; // 끝줄이 비어 있어도 편집 칸과 높이가 같게
      if (layer.node.data !== text) {
        layer.node.data = text;
        placeLayer(); // 글이 길어져 스크롤바가 생기면 폭이 달라진다
      }
      if (!canPaint) return;
      const highlight = new Highlight();
      matches.slice(0, MAX_PAINTED).forEach((start) => highlight.add(rangeAt(start)));
      CSS.highlights.set(HIGHLIGHT, highlight);
    }

    /** 지금 보는 자리를 진하게 두르고, 그 위치를 돌려준다. */
    function drawCurrent() {
      layer.box.replaceChildren();
      if (current < 0) return null;
      const origin = layer.copy.getBoundingClientRect();
      const rects = [...rangeAt(matches[current]).getClientRects()].filter((r) => r.width > 0);
      if (rects.length === 0) return null;
      rects.forEach((r) => {
        const mark = document.createElement('span');
        mark.className = 'find-current';
        mark.style.cssText = `top:${r.top - origin.top}px;left:${r.left - origin.left}px;width:${r.width}px;height:${r.height}px`;
        layer.box.appendChild(mark);
      });
      return { top: rects[0].top - origin.top, bottom: rects[rects.length - 1].bottom - origin.top };
    }

    function show({ scroll }) {
      const found = matches.length > 0;
      const focused = document.activeElement;
      count.textContent = !input.value ? '' : found ? `${(current + 1).toLocaleString()}/${matches.length.toLocaleString()}` : '없음';
      input.classList.toggle('no-match', !!input.value && !found);
      needsMatch.forEach((btn) => { btn.disabled = !found; });
      btnUndo.hidden = !canUndo();
      if (bar.contains(focused) && (focused.disabled || focused.hidden)) {
        // 누른 단추가 잠기거나 사라지면 초점이 찾기 줄 밖으로 나가 Esc 가 듣지 않는다.
        (isTouch() ? $('btn-find-close') : input).focus();
      }
      const at = drawCurrent();
      if (!at || !scroll) return;
      const edge = 40;
      const visible = at.top >= editor.scrollTop + edge && at.bottom <= editor.scrollTop + editor.clientHeight - edge;
      scrollTo(visible ? editor.scrollTop : at.top - editor.clientHeight * 0.35, at.top);
      layer.root.scrollTop = editor.scrollTop;
    }

    /** near 또는 그 뒤에서 처음 나오는 자리를 고른다. 뒤에 없으면 맨 앞으로 돈다. */
    function search(near, { scroll = true } = {}) {
      cancelRefresh();
      const text = editor.value;
      if (rangesOf.text !== text) rangesOf = { text, ranges: textRanges(text) };
      matches = findAll(text, input.value, { matchCase, ranges: rangesOf.ranges });
      const next = matches.findIndex((start) => start >= near);
      current = matches.length === 0 ? -1 : Math.max(next, 0);
      paint();
      show({ scroll });
    }

    const currentStart = () => (current >= 0 ? matches[current] : editor.selectionStart);

    function cancelRefresh() {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }

    /** 글이 막 바뀌어 다시 찾기를 미뤄 둔 때라면 지금 찾는다. 옛 자리로 글을 바꾸면 엉뚱한 곳이 바뀐다. */
    function settle() {
      if (refreshTimer !== null) search(currentStart(), { scroll: false });
    }

    function go(step) {
      settle();
      if (matches.length === 0) return;
      current = (current + step + matches.length) % matches.length;
      show({ scroll: true });
    }

    // 바꾸기와 되돌리기. 편집 칸의 글을 통째로 갈면 브라우저의 되돌리기 기록이 사라지므로 직접 기억한다.
    const canUndo = () => undoStack.length > 0 && undoState.doc === docKey() && undoState.text === editor.value;

    /** 글을 고치고 저장까지 넘긴다. 커서는 있던 글자 옆에, 화면은 있던 자리에 둔다. 되돌리는 edits 를 돌려준다. */
    function edit(edits) {
      const { scrollTop, selectionStart } = editor;
      const caret = edits
        .filter(({ end }) => end <= selectionStart)
        .reduce((at, { start, end, insert }) => at + insert.length - (end - start), selectionStart);
      const { text, inverse } = applyEdits(editor.value, edits);
      editor.value = text;
      editor.setSelectionRange(caret, caret);
      editor.scrollTop = scrollTop;
      undoState = { text, doc: docKey() };
      onEdit();
      return inverse;
    }

    function replace(starts) {
      if (undoState.doc !== docKey() || undoState.text !== editor.value) undoStack.length = 0;
      const { length } = input.value;
      undoStack.push(edit(starts.map((start) => ({ start, end: start + length, insert: replaceInput.value }))));
      if (undoStack.length > MAX_UNDO) undoStack.shift();
    }

    function replaceCurrent() {
      settle();
      if (current < 0) return;
      const start = matches[current];
      replace([start]);
      const after = start + replaceInput.value.length;
      editor.setSelectionRange(after, after); // 더 바꿀 곳이 없어 닫으면 여기서 이어 쓴다
      search(after);
    }

    function replaceEvery() {
      settle();
      const n = matches.length;
      if (n === 0) return;
      const near = currentStart();
      replace(matches);
      search(near, { scroll: false });
      count.textContent = `${n.toLocaleString()}곳 바꿈`;
    }

    function undo() {
      if (!canUndo()) return false;
      const edits = undoStack.pop();
      edit(edits);
      if (isOpen()) search(edits[0].start);
      return true;
    }

    function setReplaceShown(shown) {
      replaceRow.hidden = !shown;
      btnMode.setAttribute('aria-expanded', String(shown));
      btnMode.title = shown ? '바꾸기 접기' : '바꾸기 펼치기';
      if (layer) placeLayer(); // 워드 문서 모드에서는 편집 칸의 크기는 그대로고 자리만 내려간다
    }

    function open({ replace: withReplace = false } = {}) {
      onOpen();
      let near = currentStart();
      if (!isOpen() || document.activeElement === editor) { // 찾던 중에 다시 부르면 치던 말과 보던 자리를 그대로 둔다
        const { selectionStart: start, selectionEnd: end } = editor;
        const selected = editor.value.slice(start, Math.min(end, start + 201));
        if (selected && selected.length <= 200 && !selected.includes('\n')) input.value = selected;
        near = start;
      }
      if (withReplace) setReplaceShown(true);
      if (!isOpen()) {
        bar.hidden = false;
        buildLayer();
      }
      search(near);
      input.focus();
      input.select();
    }

    function close() {
      if (!isOpen()) return;
      const start = current >= 0 ? matches[current] : null;
      const { length } = input.value;
      cancelRefresh();
      bar.hidden = true;
      dropLayer();
      matches = [];
      current = -1;
      if (start !== null) editor.setSelectionRange(start, start + length);
      if (!isTouch()) editor.focus({ preventScroll: true });
    }

    /** 글이나 열린 문서가 바뀌었을 때 app.js 가 부른다. 닫혀 있으면 아무것도 하지 않는다. */
    function refresh() {
      if (!isOpen()) return;
      if (canPaint) CSS.highlights.delete(HIGHLIGHT);
      layer.box.replaceChildren();
      cancelRefresh();
      refreshTimer = setTimeout(() => search(currentStart(), { scroll: false }), 150);
    }

    input.addEventListener('input', () => search(currentStart()));
    btnCase.addEventListener('click', () => {
      matchCase = !matchCase;
      btnCase.setAttribute('aria-pressed', String(matchCase));
      search(currentStart());
    });
    btnMode.addEventListener('click', () => {
      setReplaceShown(replaceRow.hidden);
      (replaceRow.hidden ? input : replaceInput).focus();
    });
    $('btn-find-prev').addEventListener('click', () => go(-1));
    $('btn-find-next').addEventListener('click', () => go(1));
    $('btn-find-close').addEventListener('click', close);
    $('btn-replace').addEventListener('click', replaceCurrent);
    $('btn-replace-all').addEventListener('click', replaceEvery);
    btnUndo.addEventListener('click', undo);
    editor.addEventListener('scroll', () => { if (layer) layer.root.scrollTop = editor.scrollTop; });

    bar.addEventListener('keydown', (e) => {
      if (e.isComposing) return; // 한글을 조합하는 중의 Enter 는 글자를 끝내는 것이다
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation(); // app.js 의 Esc(사이드바·창 닫기)까지 가지 않게
        close();
      } else if (e.key === 'Enter' && e.target === input) {
        e.preventDefault();
        go(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Enter' && e.target === replaceInput) {
        e.preventDefault();
        replaceCurrent();
      }
    });
    editor.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || !isOpen()) return;
      e.stopPropagation();
      close();
    });
    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      if (e.target !== editor && e.target.matches?.('input, textarea')) return;
      if (document.querySelector('.modal-overlay.open')) return; // 그림 주석 창 등이 떠 있을 때
      if (undo()) e.preventDefault();
    });

    return { open, close, refresh, scrollToLine, isFocused: () => document.activeElement === input };
  }

  return { attach, textRanges, textLength, findAll, applyEdits, topOfLine };
})();

if (typeof window !== 'undefined') window.GijoFind = GijoFind;
if (typeof module !== 'undefined') module.exports = GijoFind;
