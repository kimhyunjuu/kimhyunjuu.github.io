/* Ask Hyuny 채팅 위젯: 다른 웹페이지 오른쪽 아래에 챗봇 버튼을 띄운다.
 *
 * 쓰는 법 (포트폴리오 페이지의 </body> 바로 위에 한 줄):
 *   <script src="askhyuny/widget.js" defer></script>
 *
 * - 버튼을 누르면 작은 채팅창이 열린다 (안에는 Ask Hyuny 를 ?embed=1 로 띄운다).
 * - 채팅창의 '확대' 버튼을 누르면 Ask Hyuny 전체 화면으로 이동한다. 대화는 이어진다.
 * - data-intro-delay="7000": 페이지 인트로 애니메이션이 도는 동안(ms) 버튼을 늦게 보여 준다.
 */
(() => {
  "use strict";
  const script = document.currentScript;
  // 이 파일이 있는 폴더 = Ask Hyuny 주소 (예: https://kimhyunjuu.github.io/askhyuny/)
  const BASE = new URL(".", script.src).href;
  const OPEN_KEY = "askhyuny-widget-open";   // 페이지를 옮겨도 창이 열려 있던 상태를 기억
  const introDelay = document.documentElement.classList.contains("skip-intro") ? 0 : Number(script.dataset.introDelay || 0);

  const css = `
  .ahw-fab {
    position: fixed; right: 24px; bottom: 24px; z-index: 950; width: 60px; height: 60px; padding: 0;
    border: 0; border-radius: 50%; cursor: pointer; background: radial-gradient(circle at 30% 30%, #9F67FF, #7C3AED 60%, #4C1D95);
    box-shadow: 0 8px 24px rgba(124, 58, 237, .45), 0 2px 6px rgba(0, 0, 0, .3);
    display: flex; align-items: center; justify-content: center; transition: transform .2s ease, opacity .3s ease;
    animation: ahw-pop .45s cubic-bezier(.2, 1.4, .4, 1) backwards;
  }
  .ahw-fab:hover { transform: translateY(-2px) scale(1.05); }
  .ahw-fab:focus-visible, .ahw-head button:focus-visible { outline: 3px solid #C4B5FD; outline-offset: 3px; }
  .ahw-fab img { width: 44px; height: 44px; border-radius: 50%; display: block; }
  .ahw-fab .ahw-x { display: none; }
  .ahw-open .ahw-fab img { display: none; }
  .ahw-open .ahw-fab .ahw-x { display: block; }
  .ahw-hint {
    position: fixed; right: 96px; bottom: 36px; z-index: 950; background: #1C1630; color: #ECE8F7;
    border: 1px solid #2E2645; border-radius: 12px; padding: 8px 12px; font: 500 13px/1.4 "Noto Sans KR", sans-serif;
    box-shadow: 0 6px 20px rgba(0, 0, 0, .35); white-space: nowrap; pointer-events: none;
    animation: ahw-fade .4s ease-out backwards .6s;
  }
  .ahw-open .ahw-hint, .ahw-hint.ahw-gone { display: none; }
  .ahw-panel {
    position: fixed; right: 24px; bottom: 96px; z-index: 950; width: 380px; height: min(620px, calc(100vh - 120px));
    background: #0F0B1A; border: 1px solid #2E2645; border-radius: 18px; overflow: hidden;
    box-shadow: 0 24px 60px rgba(0, 0, 0, .5); display: flex; flex-direction: column;
    transform-origin: bottom right; animation: ahw-in .22s ease-out;
  }
  .ahw-panel[hidden] { display: none; }
  .ahw-head {
    display: flex; align-items: center; gap: 10px; padding: 10px 10px 10px 14px; background: #140F24;
    border-bottom: 1px solid #2E2645; color: #ECE8F7; font-family: "Noto Sans KR", sans-serif;
  }
  .ahw-head img { width: 32px; height: 32px; border-radius: 50%; }
  .ahw-title { flex: 1; min-width: 0; line-height: 1.25; }
  .ahw-title strong { display: block; font-size: 15px; }
  .ahw-title span { font-size: 12px; color: #A89FC4; }
  .ahw-head button {
    width: 34px; height: 34px; border: 0; border-radius: 8px; background: none; color: #A89FC4; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .ahw-head button:hover { background: #1C1630; color: #ECE8F7; }
  .ahw-panel iframe { flex: 1; width: 100%; border: 0; background: #0F0B1A; }
  @keyframes ahw-pop { from { opacity: 0; transform: scale(.4); } }
  @keyframes ahw-fade { from { opacity: 0; transform: translateX(8px); } }
  @keyframes ahw-in { from { opacity: 0; transform: translateY(12px) scale(.96); } }
  /* 휴대폰: 채팅창을 화면 전체로, 열려 있는 동안 둥근 버튼은 숨긴다 (창 머리의 ✕ 로 닫는다) */
  @media (max-width: 480px) {
    .ahw-panel { inset: 0; width: auto; height: auto; border-radius: 0; border: 0; }
    .ahw-open .ahw-fab { display: none; }
    .ahw-fab { right: 16px; bottom: 16px; }
    .ahw-hint { right: 84px; bottom: 28px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .ahw-fab, .ahw-hint, .ahw-panel { animation: none; transition: none; }
  }`;

  // 아이콘은 글꼴 없이 SVG 로 (어느 페이지에 넣어도 똑같이 보이게)
  const svg = (path) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const ICON_EXPAND = svg('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>');
  const ICON_CLOSE = svg('<path d="M18 6 6 18M6 6l12 12"/>');

  function mount() {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);

    const root = document.createElement("div");
    root.className = "ahw";
    root.innerHTML = `
      <div class="ahw-panel" id="ahw-panel" role="dialog" aria-label="Ask Hyuny" hidden>
        <div class="ahw-head">
          <img src="${BASE}assets/avatar_hyuny.png" alt="">
          <div class="ahw-title"><strong>Ask Hyuny</strong><span>포트폴리오 어시스턴트</span></div>
          <button type="button" class="ahw-expand" aria-label="크게 보기" title="크게 보기">${ICON_EXPAND}</button>
          <button type="button" class="ahw-close" aria-label="닫기" title="닫기">${ICON_CLOSE}</button>
        </div>
      </div>
      <div class="ahw-hint">Hyuny에게 물어보세요 ✦</div>
      <button type="button" class="ahw-fab" aria-label="Ask Hyuny 채팅 열기" aria-expanded="false" aria-controls="ahw-panel">
        <img src="${BASE}assets/avatar_hyuny.png" alt="">
        <span class="ahw-x" style="color:#fff">${ICON_CLOSE}</span>
      </button>`;
    document.body.append(root);

    const panel = root.querySelector(".ahw-panel");
    const fab = root.querySelector(".ahw-fab");
    const hint = root.querySelector(".ahw-hint");
    setTimeout(() => hint.classList.add("ahw-gone"), 6000);   // 안내 말풍선은 6초 뒤 사라진다

    function setOpen(open, focus) {
      if (open && !panel.querySelector("iframe")) {
        // 처음 열 때 한 번만 Ask Hyuny 를 불러온다 (페이지가 무거워지지 않게)
        const frame = document.createElement("iframe");
        frame.src = BASE + "?embed=1";
        frame.title = "Ask Hyuny 채팅";
        panel.append(frame);
      }
      panel.hidden = !open;
      root.classList.toggle("ahw-open", open);
      fab.setAttribute("aria-expanded", String(open));
      fab.setAttribute("aria-label", open ? "Ask Hyuny 채팅 닫기" : "Ask Hyuny 채팅 열기");
      try { sessionStorage.setItem(OPEN_KEY, open ? "1" : ""); } catch (e) { /* 저장 못 해도 괜찮다 */ }
      if (focus) (open ? panel.querySelector(".ahw-close") : fab).focus();
    }

    fab.addEventListener("click", () => setOpen(panel.hidden, true));
    root.querySelector(".ahw-close").addEventListener("click", () => setOpen(false, true));
    // 확대: Ask Hyuny 전체 화면으로 이동. 대화는 같은 탭 저장소에 있어서 그대로 이어진다
    root.querySelector(".ahw-expand").addEventListener("click", () => {
      try { sessionStorage.setItem(OPEN_KEY, ""); } catch (e) { /* 무시 */ }
      location.href = BASE;
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) setOpen(false, true); });

    // 다른 페이지에서 창을 열어 둔 채 넘어왔으면 이어서 열어 둔다
    let wasOpen = false;
    try { wasOpen = sessionStorage.getItem(OPEN_KEY) === "1"; } catch (e) { /* 무시 */ }
    if (wasOpen) setOpen(true, false);
  }

  const start = () => setTimeout(mount, introDelay);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
