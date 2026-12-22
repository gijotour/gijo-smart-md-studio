// 목차 — 문서의 제목(#) 목록. 전역 모듈(window.GijoOutline).
// 그림이 든 문서는 편집 칸에서 그림 글자가 수백 화면을 차지한다. 목차로 그 너머를 바로 오간다.
const GijoOutline = (() => {
  /** 제목 줄에 든 마크다운 표시를 걷어 화면에 보이는 글만 남긴다. */
  function plainTitle(raw) {
    return raw
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|__|~~|`/g, '')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/(^|\s)_([^_]+)_(?=\s|$)/g, '$1$2')
      .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, '$1')
      .trim();
  }

  /** 글에서 제목을 순서대로 뽑는다. 코드 블록 안의 # 은 제목이 아니다. start 는 그 줄의 첫 글자 위치다. */
  function parse(text) {
    const items = [];
    let fence = null;
    let start = 0;
    for (const line of text.split('\n')) {
      const mark = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (fence) {
        if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = null;
      } else if (mark) {
        fence = mark[1];
      } else {
        const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/);
        const title = heading ? plainTitle(heading[2]) : '';
        if (title) items.push({ level: heading[1].length, title, start });
      }
      start += line.length + 1;
    }
    return items;
  }

  /** 목차의 index 번째 제목에 해당하는 미리보기의 제목 요소. */
  function headingInPreview(preview, items, index) {
    const all = preview.querySelectorAll('h1, h2, h3, h4, h5, h6');
    if (all.length === items.length) return all[index];
    // HTML 로 쓴 제목처럼 목차에 없는 것이 섞이면 순서가 어긋난다. 그때는 글로 찾고, 같은 제목은 몇 번째인지로 가린다.
    const { level, title } = items[index];
    const nth = items.slice(0, index).filter((item) => item.level === level && item.title === title).length;
    return [...preview.querySelectorAll(`h${level}`)].filter((el) => el.textContent.trim() === title)[nth] || null;
  }

  /** @param {{ list: HTMLElement, getText: () => string, isShown: () => boolean, onJump: (items: object[], index: number) => void }} options */
  function attach({ list, getText, isShown, onJump }) {
    let timer = null;
    let drawn = null;

    function render() {
      const items = parse(getText());
      const key = JSON.stringify(items.map((item) => [item.level, item.title]));
      if (key === drawn) return;
      drawn = key;
      list.replaceChildren();
      if (items.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'outline-empty';
        empty.textContent = '제목이 없습니다. 위의 H1·H2·H3 단추로 제목을 넣으면 여기에 목차가 생깁니다.';
        list.appendChild(empty);
        return;
      }
      const top = Math.min(...items.map((item) => item.level));
      items.forEach((item, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'outline-item';
        btn.style.setProperty('--depth', item.level - top);
        btn.textContent = item.title; // innerHTML 이 아니다. 제목은 사용자가 쓴 글이다
        btn.title = item.title;
        // 누르는 순간의 글로 다시 센다. 방금 고친 글이 목록에 아직 안 들어왔을 수 있다.
        btn.addEventListener('click', () => {
          const now = parse(getText());
          if (now[index]) onJump(now, index);
        });
        list.appendChild(btn);
      });
    }

    /** 글이 바뀌거나 목차 탭을 열 때 app.js 가 부른다. 안 보이는 동안에는 아무것도 하지 않는다. */
    function refresh({ now = false } = {}) {
      clearTimeout(timer);
      if (!isShown()) return;
      if (now) render(); else timer = setTimeout(render, 200);
    }

    return { refresh };
  }

  return { attach, parse, plainTitle, headingInPreview };
})();

if (typeof window !== 'undefined') window.GijoOutline = GijoOutline;
if (typeof module !== 'undefined') module.exports = GijoOutline;
