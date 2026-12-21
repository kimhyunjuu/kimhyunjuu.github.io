/* 화면: Ask Hyuny 챗봇 UI (my_service/app.py 를 HTML/JS 로 옮긴 것).
 * 답변은 HyunyMock.ask() (js/mock_ai.js) 만 호출한다. 데이터는 js/data.js.
 * 대화 기록은 브라우저 탭 저장소(sessionStorage)에 둔다. 탭을 닫으면 사라진다.
 * 주소 끝에 ?embed=1 을 붙이면 포트폴리오 사이트의 작은 채팅창용 화면이 된다 (widget.js 가 이렇게 연다).
 */
(() => {
  "use strict";

  const D = window.HYUNY_DATA;
  const ask = (q, context, lang) => window.HyunyMock.ask(q, context, lang);

  // 포트폴리오 사이트 버튼 잠금. 2026-12-21 잠금 해제 (Streamlit 앱과 같은 설정)
  const SITE_LOCKED = false;
  // 추천 질문 칩 아이콘. 글자와 질문은 data.js 의 언어별 ui.chips 에 있다
  const CHIP_ICONS = {
    c3d: "view_in_ar", service: "devices", ai: "auto_awesome", video: "movie", launch: "rocket_launch",
    leader: "groups", branding: "palette", tools: "handyman", contact: "mail",
  };
  const AVATAR = { assistant: "assets/avatar_hyuny.png", user: "assets/avatar_user.png" };
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 포트폴리오 사이트의 작은 채팅창 안에서 열렸는지 (주소 끝에 ?embed=1). 그때는 사이드바 없이 작게 보인다
  const EMBED = new URLSearchParams(location.search).has("embed");
  if (EMBED) document.documentElement.classList.add("embed");
  // 대화를 이 탭에 저장해 두는 이름. 작은 창에서 하던 대화를 '확대'한 전체 화면에서 이어서 보여 준다
  const STORE_KEY = "askhyuny-chats";

  // ---------- 상태 ----------
  const state = {
    lang: D.defaultLang,
    chats: new Map(),   // 대화 id → {messages: [...]}
    current: null,      // 지금 보고 있는 대화 id
    busy: false,        // 답하는 중이면 입력을 막는다
  };
  const newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  const messages = () => state.chats.get(state.current).messages;
  // 근거 작품·대화 제목에 쓰는 작품 정보 (제목·이미지는 언어와 상관없이 같다)
  const projects = D.projects[D.defaultLang];
  const profile = () => D.profile[state.lang];

  // ---------- 작은 도우미 ----------
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? 0 : ms));

  /** 요소 만들기: h("div", {class: "x", onclick: fn}, 자식...) */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
    return el;
  }
  /** Material 아이콘. ":material/mail:" 처럼 Streamlit 표기도 받는다. */
  const icon = (name) => h("span", { class: "icon", "aria-hidden": "true", text: String(name).replace(/^:material\/|:$/g, "") });

  /** "{name}" 같은 자리를 채운다. */
  const fill = (s, values) => s.replace(/\{(\w+)\}/g, (m, k) => (values && k in values ? String(values[k]) : m));
  /** 지금 언어의 화면 글자 (ui). 없으면 한국어. */
  function t(key, values) {
    const ui = D.text[state.lang].ui || {};
    const v = key in ui ? ui[key] : (D.text[D.defaultLang].ui[key] ?? key);
    return typeof v === "string" ? fill(v, values) : v;
  }
  /** 추천 질문 칩 [{key, label, q}] (그 언어로, 그 언어 파일의 순서대로). */
  const chipsOf = (lang) => Object.entries((D.text[lang].ui || {}).chips || {}).map(([key, c]) => ({ key, ...c }));

  // ---------- 마크다운 (답변에 쓰는 굵은 글씨, 목록, 문단, 줄바꿈만) ----------
  /** 한 줄 안의 **굵게** 를 <strong> 으로. 글자는 textContent 로만 넣어서 HTML 이 실행되지 않는다. */
  function inline(text) {
    const out = [];
    for (const part of text.split(/(\*\*[^*]+?\*\*)/)) {
      if (!part) continue;
      if (/^\*\*[^*]+?\*\*$/.test(part)) out.push(h("strong", { text: part.slice(2, -2) }));
      else out.push(document.createTextNode(part));
    }
    return out;
  }
  /** 문단 안의 줄: 끝에 공백 두 칸이 있으면 줄바꿈(<br>), 아니면 이어 쓴다. */
  function paragraph(lines) {
    const p = h("p");
    lines.forEach((ln, i) => {
      const hard = / {2,}$/.test(ln);
      p.append(...inline(hard ? ln.replace(/ +$/, "") : ln));
      if (i < lines.length - 1) p.append(hard ? h("br") : document.createTextNode("\n"));
    });
    return p;
  }
  function markdown(text) {
    const root = h("div", { class: "md" });
    for (const block of text.split(/\n{2,}/)) {
      let buf = [], list = null;
      const flush = () => { if (buf.length) { root.append(paragraph(buf)); buf = []; } };
      for (const ln of block.split("\n")) {
        const m = /^\s*[-*] (.*)$/.exec(ln);
        if (m) {
          flush();
          if (!list) { list = h("ul"); root.append(list); }
          list.append(h("li", {}, inline(m[1])));
        } else {
          list = null;
          if (ln.trim()) buf.push(ln);
        }
      }
      flush();
    }
    return root;
  }

  // ---------- 화면 조각 ----------
  /** 추천 짚기: 추천 대상 위에 빼꼼 나온 Hyuny + 말풍선 */
  const peek = () => h("div", { class: "hyuny-peek", "aria-hidden": "true" },
    h("img", { src: "assets/hyuny_peek.png", alt: "" }),
    h("span", { class: "hyuny-peek-ripple" }),
    h("div", { class: "hyuny-peek-say" }, t("pick_say") + " ", h("span", { text: "✦" })));

  /** 바깥으로 나가는 링크 버튼 (mailto 는 새 탭을 열지 않는다) */
  function linkButton(link, cls) {
    const locked = SITE_LOCKED && link.url === profile().site;
    const external = !link.url.startsWith("mailto:");
    return h("a", {
      class: cls || "btn", href: locked ? null : link.url,
      target: external ? "_blank" : null, rel: external ? "noopener" : null,
      "aria-disabled": locked ? "true" : null, title: locked ? t("site_locked") : null,
    }, link.icon ? icon(link.icon) : null, link.label);
  }

  /** 앱 아이콘처럼 색 배경에 약자를 넣은 SVG. (정보가 없는 툴은 회색) */
  function toolIcon(name, info) {
    const NS = "http://www.w3.org/2000/svg";
    const abbr = info.abbr || name.slice(0, 2);
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", "48"); svg.setAttribute("height", "48"); svg.setAttribute("viewBox", "0 0 48 48");
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", t("tool_alt", { name }));
    const rect = document.createElementNS(NS, "rect");
    for (const [k, v] of Object.entries({ x: 0.5, y: 0.5, width: 47, height: 47, rx: 11, fill: info.bg || "#6B7280", stroke: "rgba(255,255,255,.12)" })) rect.setAttribute(k, v);
    const txt = document.createElementNS(NS, "text");
    for (const [k, v] of Object.entries({ x: 24, y: 25, "font-family": "Arial, Helvetica, sans-serif", "font-size": abbr.length <= 2 ? 22 : 16,
      "font-weight": 700, fill: info.fg || "#FFFFFF", "text-anchor": "middle", "dominant-baseline": "central" })) txt.setAttribute(k, v);
    txt.textContent = abbr;
    svg.append(rect, txt);
    return svg;
  }

  /** 툴 카드: 아이콘, 이름, 분류, 한 줄 설명, 사용한 프로젝트 수. 한 줄에 2개씩. */
  function showTools(names) {
    if (!names || !names.length) return null;
    const info = D.tools[state.lang] || {};
    return h("div", { class: "tools" }, names.map((name) => {
      const tool = info[name] || {};
      const titles = D.usage[name] || [];
      const more = titles.length > 2 ? t("tool_more") : "";
      return h("div", { class: "tool-card" }, toolIcon(name, tool),
        h("div", {},
          h("p", { class: "tool-name" }, name, tool.group ? h("span", { class: "badge", text: tool.group }) : null),
          tool.desc ? h("p", { class: "caption", text: tool.desc }) : null,
          titles.length ? h("p", { class: "caption", text: t("tool_projects", { n: titles.length, titles: titles.slice(0, 2).join(", ") + more }) }) : null));
    }));
  }

  /** 근거 작품: 썸네일(누르면 상세 팝업)과 제목 버튼을 카드 하나로 묶어 3개씩 줄을 만든다.
   *  pick: 추천 작품 id. 그 카드는 보라 테두리로 강조하고 Hyuny 가 위에서 빼꼼 짚어 준다. */
  function showSources(ids, pick) {
    const items = (ids || []).filter((i) => i in projects).map((i) => projects[i]);
    if (!items.length) return null;
    const box = h("div", { class: "sources" }, h("p", { class: "caption", text: t("sources", { n: items.length }) }));
    for (let i = 0; i < items.length; i += 3) {
      const row = items.slice(i, i + 3);
      box.append(h("div", { class: "src-row" + (row.some((p) => p.id === pick) ? " has-pick" : "") }, row.map((p) =>
        h("div", { class: "src-card" },
          h("div", { class: p.id === pick ? "pick" : null },
            h("button", { class: "thumb", type: "button", "aria-label": p.title, onclick: () => openDetail(p) },
              h("img", { src: p.image, alt: p.title, loading: "lazy" })),
            p.id === pick ? peek() : null),
          h("button", { class: "btn tertiary src-title", type: "button", onclick: () => openDetail(p) },
            icon(p.video ? "play_circle" : "zoom_in"), h("span", { text: p.title }))))));
    }
    return box;
  }

  /** 답변 맨 아래 안내 문장과 바로가기 버튼. pick 이 "more" 면 첫 번째 버튼을 Hyuny 가 짚어 준다. */
  function showMore(more, pick) {
    if (!more) return null;
    const box = h("div", { class: "more" });
    if (more.text) box.append(markdown(more.text));
    if (more.links && more.links.length) {
      box.append(h("div", { class: "more-links" }, more.links.map((link, i) => {
        const picked = pick === "more" && i === 0;
        return h("div", { class: "link-wrap" + (picked ? " pick" : "") }, linkButton(link), picked ? peek() : null);
      })));
    }
    return box;
  }

  /** 어려운 질문에 답할 때 생각한 시간을 작게 보여 준다. */
  const showThought = (seconds) => (seconds ? h("p", { class: "caption" }, icon("psychology"), " ", t("thought", { s: seconds.toFixed(1) })) : null);

  /** 대화 한 칸 (프로필 사진 + 내용) */
  function messageBox(role) {
    const body = h("div", { class: "msg-body" });
    const box = h("div", { class: "msg " + role }, h("img", { class: "avatar", src: AVATAR[role], alt: "" }), body);
    return { box, body };
  }

  /** 저장된 대화 한 개를 그린다 (움직임 없이). */
  function renderMessage(msg) {
    const { box, body } = messageBox(msg.role);
    if (msg.role === "assistant") {
      body.append(...[showThought(msg.thought), markdown(msg.content), showTools(msg.tools),
        showSources(msg.sources, msg.pick), showMore(msg.more, msg.pick)].filter(Boolean));
    } else {
      body.append(markdown(msg.content));
    }
    return box;
  }

  // ---------- 입력창과 추천 칩 ----------
  function askForm(id) {
    const input = h("textarea", { id, rows: 1, placeholder: t("placeholder", { name: profile().name }), "aria-label": t("placeholder", { name: profile().name }) });
    const send = h("button", { class: "send", type: "submit", "aria-label": "Send", disabled: true }, icon("arrow_upward"));
    const form = h("form", { class: "ask-form", onsubmit: (e) => { e.preventDefault(); submit(input); } }, input, send);
    const fit = () => { input.style.height = "auto"; input.style.height = input.scrollHeight + "px"; send.disabled = state.busy || !input.value.trim(); };
    input.addEventListener("input", fit);
    input.addEventListener("keydown", (e) => {
      // Enter 로 보내고 Shift+Enter 는 줄바꿈. 한글 조합 중에는 보내지 않는다
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(input); }
    });
    input.disabled = state.busy;
    return form;
  }
  function submit(input) {
    const q = input.value.trim();
    if (!q || state.busy) return;
    input.value = "";
    sendQuestion(q);
  }
  /** 추천 질문 칩: 누르면 그 질문을 보낸다 */
  function chipButtons(list) {
    return h("div", { class: "chips", role: "group", "aria-label": t("suggest_label") }, list.map((c, i) =>
      h("button", { class: "chip", type: "button", style: `animation-delay:${i * 30}ms`, disabled: state.busy, onclick: () => sendQuestion(c.q) },
        CHIP_ICONS[c.key] ? icon(CHIP_ICONS[c.key]) : null, c.label)));
  }

  // ---------- 사이드바 ----------
  /** 대화 제목: 첫 질문이 추천 질문이면 칩 이름, 작품 하나를 물었으면 그 작품 이름, 아니면 첫 질문을 짧게. */
  function chatTitle(msgs) {
    const firstQ = (msgs.find((m) => m.role === "user") || {}).content || t("new_chat");
    // 모든 언어의 추천 질문 → 지금 언어의 칩 이름
    const here = Object.fromEntries(chipsOf(state.lang).map((c) => [c.key, c.label]));
    const koKeys = new Set(chipsOf(D.defaultLang).map((c) => c.key));
    for (const lang of Object.keys(D.langs)) {
      for (const c of chipsOf(lang)) if (koKeys.has(c.key) && c.q === firstQ) return here[c.key] || c.label;
    }
    const firstA = msgs.find((m) => m.role === "assistant") || {};
    const sources = firstA.sources || [];
    if (sources.length === 1 && sources[0] in projects) {
      return t("chat_about", { title: projects[sources[0]].title.split(":")[0].trim() });
    }
    const text = firstQ.trim().replace(/[?!.~ ]+$/, "");
    const chars = Array.from(text);
    return chars.length <= 18 ? text : chars.slice(0, 18).join("").trimEnd() + "…";
  }

  function renderSidebar() {
    const side = $("sidebar");
    const p = profile();
    side.replaceChildren();
    side.append(h("div", { class: "sidebar-top" },
      h("button", { class: "icon-btn", type: "button", "aria-label": "Close sidebar", onclick: () => setSidebar(false) }, icon("keyboard_double_arrow_left"))));
    side.append(h("button", { class: "btn stretch", type: "button", onclick: resetChat }, icon("edit_square"), t("new_chat")));
    side.append(h("p", { class: "caption", style: "margin-top:1.25rem", text: t("today") }));

    // 대화 하나당 한 줄. 최근 대화가 위로. 누르면 그 대화로 들어간다
    const history = [...state.chats.entries()].filter(([, c]) => c.messages.length).reverse();
    if (history.length) {
      side.append(h("div", { class: "history" }, history.map(([id, c]) => {
        const count = c.messages.filter((m) => m.role === "user").length;
        return h("button", { type: "button", class: id === state.current ? "current" : null, title: t("question_count", { n: count }),
          "aria-current": id === state.current ? "true" : null, onclick: () => openChat(id), text: chatTitle(c.messages) });
      })));
    } else {
      side.append(h("p", { class: "caption", text: t("no_chats") }));
    }

    side.append(h("div", { class: "sidebar-gap" }), h("hr"));
    side.append(h("p", { class: "profile-name", text: p.name }), h("p", { class: "caption", text: p.headline }));
    if (p.site) side.append(linkButton({ label: t("site_button"), url: p.site, icon: "open_in_new" }, "btn stretch site-btn"));
    side.append(h("div", { class: "links" }, (p.links || []).map((l) => linkButton(l, "btn tertiary"))));
    if (inquiryEmail()) {
      side.append(h("div", { class: "inquiry-wrap" },
        h("button", { class: "btn danger", type: "button", onclick: openInquiry }, icon("support_agent"), t("inquiry"))));
    }
  }

  const inquiryEmail = () => {
    const l = (profile().links || []).find((x) => x.url.startsWith("mailto:"));
    return l ? l.url.slice("mailto:".length) : "";
  };

  /** 사이드바 열고 닫기 (좁은 화면에서는 처음에 닫혀 있다) */
  function setSidebar(open) {
    document.body.classList.toggle("side-closed", !open);
    $("side-open").setAttribute("aria-expanded", String(open));
  }

  // ---------- 언어 토글 ----------
  function renderLangSwitch() {
    const box = $("lang-switch");
    box.setAttribute("aria-label", t("lang_label"));
    box.replaceChildren(...Object.entries(D.langs).map(([code, name]) =>
      h("button", { type: "button", "aria-pressed": String(code === state.lang), lang: code, onclick: () => setLang(code), text: name })));
  }
  function setLang(code) {
    if (code === state.lang) return;
    state.lang = code;
    save();
    renderAll();
  }

  // ---------- 첫 화면 ----------
  function renderLanding() {
    const p = profile();
    const desc = h("p", { class: "desc" });
    // hero_desc 는 마크다운 (굵게 + 줄바꿈)
    desc.append(...markdown(t("hero_desc", { name: p.name })).firstChild.childNodes);
    const bubble = (cls) => h("div", { class: "hyuny-bubble " + cls }, t("bubble") + " ", h("span", { text: "✦" }));
    $("landing").replaceChildren(
      h("div", { class: "hero" },
        h("h1", { text: "Ask Hyuny" }),
        h("div", { class: "hero-sub" }, desc,
          p.update_note ? h("p", { class: "note" }, icon("schedule"), " ", p.update_note) : null)),
      h("div", { class: "ask-col" },
        h("div", { class: "mascot" },
          h("div", { class: "hyuny-sprite", role: "button", tabindex: "0", "aria-label": t("mascot_alt") }),
          bubble("hyuny-bubble-m")),
        bubble("hyuny-bubble-d"),
        askForm("landing-input"),
        chipButtons(chipsOf(state.lang))));
  }

  // ---------- 대화 화면 ----------
  function renderChat() {
    $("messages").replaceChildren(...messages().map(renderMessage));
    renderBottom();
  }
  /** 입력창 + 그 위에 아직 안 물어본 추천 질문 */
  function renderBottom() {
    const asked = new Set(messages().filter((m) => m.role === "user").map((m) => m.content));
    const remaining = chipsOf(state.lang).filter((c) => !asked.has(c.q));
    $("bottom-inner").replaceChildren(...[remaining.length && !state.busy ? chipButtons(remaining) : null, askForm("chat-input")].filter(Boolean));
  }

  function renderMain() {
    const empty = !messages().length;
    $("landing").hidden = !empty;
    $("chat").hidden = empty;
    $("bottom").hidden = empty;
    if (empty) renderLanding(); else renderChat();
  }

  function renderAll() {
    document.documentElement.lang = state.lang;
    window.__hyunyLines = t("mascot_lines");   // 캐릭터 대사 (mascot.js)
    window.__hyunyHint = t("mascot_hint");
    $("side-open").setAttribute("aria-label", "Open sidebar");
    // 글자는 span 에 넣어서 휴대폰에서는 CSS 로 숨기고 아이콘만 보인다 (aria-label 로 이름은 남긴다)
    $("fab-new").replaceChildren(icon("edit_square"), h("span", { class: "fab-label", text: t("new_chat") }));
    $("fab-new").setAttribute("aria-label", t("new_chat"));
    $("fab-inquiry").replaceChildren(icon("support_agent"), t("inquiry"));
    $("fab-inquiry").hidden = !inquiryEmail();
    renderLangSwitch();
    renderSidebar();
    renderMain();
  }

  // ---------- 대화 관리 ----------
  /** 새 대화를 시작한다. 지금 대화는 사이드바 목록에 그대로 남는다. */
  function resetChat() {
    if (state.busy) return;
    if (messages().length) {
      state.current = newId();
      state.chats.set(state.current, { messages: [] });
      save();
    }
    if (innerWidth <= 900) setSidebar(false);
    renderSidebar();
    renderMain();
    focusInput();
  }
  /** 사이드바에서 고른 대화로 들어간다. */
  function openChat(id) {
    if (state.busy) return;
    state.current = id;
    save();
    if (innerWidth <= 900) setSidebar(false);
    renderSidebar();
    renderMain();
    scrollToEnd();
  }
  /** 대화 기록을 이 브라우저 탭에 저장한다 (탭을 닫으면 사라진다). */
  function save() {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ lang: state.lang, current: state.current, chats: [...state.chats] }));
    } catch (e) { /* 저장이 막힌 브라우저(사생활 보호 모드 등)에서는 저장 없이 그냥 쓴다 */ }
  }
  /** 저장해 둔 대화를 불러온다. 없거나 깨졌으면 false. */
  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE_KEY));
      if (!saved || !saved.chats.length) return false;
      state.chats = new Map(saved.chats);
      state.current = state.chats.has(saved.current) ? saved.current : saved.chats[saved.chats.length - 1][0];
      if (saved.lang in D.langs) state.lang = saved.lang;
      return true;
    } catch (e) { return false; }
  }
  const focusInput = () => { const el = $("chat-input") || $("landing-input"); if (el && innerWidth > 640) el.focus(); };
  const scrollToEnd = () => window.scrollTo({ top: document.body.scrollHeight, behavior: reduceMotion ? "auto" : "smooth" });

  // ---------- 답하기 ----------
  /** 생각 중 표시를 길게 보여 줄 '어려운 질문': 데이터가 hard 로 표시했거나, 근거 작품이 많거나, 질문이 길 때 */
  const isHard = (prompt, result) => Boolean(result.hard) || result.sources.length >= 4 || Array.from(prompt).length >= 25;

  /** 답하기 전 '생각 중' 표시. 어려운 질문은 단계를 보여 주며 길게, 쉬운 질문은 짧게. 걸린 초를 돌려준다. */
  async function think(box, body, prompt, result) {
    if (!isHard(prompt, result)) {
      const slot = h("div", { class: "searching", role: "status" }, h("span", { class: "spinner" }), t("searching"));
      body.append(slot);
      await sleep(400);
      slot.remove();
      return 0;
    }
    const found = result.sources.length;
    let steps, label;
    if (result.think) {
      // 주제에서 벗어난 질문·답하기 어려운 질문: 데이터에 적힌 '고민' 문장을 보여 준다
      steps = [...result.think, found ? t("step_related", { n: found }) : t("step_arrange")];
      label = t("pondering");
    } else {
      steps = [t("step_understand"), t("step_scan", { n: Object.keys(projects).length }),
        found ? t("step_found", { n: found }) : t("step_compose")];
      label = t("thinking");
    }
    const start = performance.now();
    const list = h("ul", { class: "status-steps" });
    const slot = h("div", { class: "status", role: "status" }, h("div", { class: "status-head" }, h("span", { class: "spinner" }), label), list);
    box.classList.add("thinking");   // 이 동안만 아바타에 보라색 로딩 링이 돈다
    body.append(slot);
    scrollToEnd();
    for (const step of steps) {
      list.append(h("li", { text: step }));
      await sleep(600);
    }
    slot.remove();   // 생각 과정 상자는 지우고, 걸린 시간만 캡션으로 남긴다
    box.classList.remove("thinking");
    return Math.round((performance.now() - start) / 100) / 10;
  }

  /** 답변을 조금씩 보여 줘서 AI 가 말하는 느낌을 낸다. 띄어쓰기가 있는 언어는 한 단어씩, 중국어·일본어는 세 글자씩. */
  async function typeOut(body, text) {
    let el = markdown("");
    body.append(el);
    if (!reduceMotion) {
      const chars = Array.from(text);
      const tokens = ["zh", "ja"].includes(state.lang)
        ? Array.from({ length: Math.ceil(chars.length / 3) }, (_, i) => chars.slice(i * 3, i * 3 + 3).join(""))
        : text.split(" ").map((w) => w + " ");
      let acc = "";
      for (const tok of tokens) {
        acc += tok;
        const next = markdown(acc);
        el.replaceWith(next);
        el = next;
        await sleep(20);
      }
    }
    el.replaceWith(markdown(text));
  }

  async function sendQuestion(prompt) {
    if (state.busy) return;
    state.busy = true;
    const msgs = messages();
    // 직전 답변의 근거 작품 ("여기서 젤 잘한 건?"처럼 앞 답변을 가리키는 질문에 쓴다)
    const lastA = [...msgs].reverse().find((m) => m.role === "assistant");
    const context = lastA ? lastA.sources : [];
    msgs.push({ id: newId(), role: "user", content: prompt });
    renderSidebar();
    if (msgs.length === 1) {   // 첫 질문이면 첫 화면을 치우고 대화 화면으로
      $("landing").hidden = true; $("chat").hidden = false; $("bottom").hidden = false;
      $("messages").replaceChildren();
    }
    $("messages").append(renderMessage(msgs[msgs.length - 1]));
    renderBottom();   // 답하는 동안은 칩을 숨기고 입력창을 막는다
    scrollToEnd();

    const result = ask(prompt, context, state.lang);
    const { box, body } = messageBox("assistant");
    $("messages").append(box);
    scrollToEnd();
    const thought = await think(box, body, prompt, result);
    if (thought) body.append(showThought(thought));
    await typeOut(body, result.answer);
    body.append(...[showTools(result.tools), showSources(result.sources, result.pick), showMore(result.more, result.pick)].filter(Boolean));

    msgs.push({
      id: newId(), role: "assistant", content: result.answer, sources: result.sources,
      tools: result.tools || [], more: result.more || null, pick: result.pick || null, thought,
    });
    state.busy = false;
    save();   // 답이 끝날 때마다 저장
    renderSidebar();
    renderBottom();
    scrollToEnd();
    focusInput();
  }

  // ---------- 팝업 ----------
  let lastFocus = null;
  function openModal(el, focusEl) {
    lastFocus = document.activeElement;
    document.body.classList.add("modal-open");
    document.body.append(el);
    (focusEl || el).focus();
  }
  function closeModal(el) {
    el.remove();
    if (!document.querySelector(".detail-modal, .dialog-backdrop")) document.body.classList.remove("modal-open");
    if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  }
  /** 유튜브 주소 → 화면에 넣는 주소 */
  function embedUrl(url) {
    const m = /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(url);
    return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` : url;
  }

  /** 작품 상세: 영상이 있으면 영상을 먼저, 그 아래 상세 이미지. 전체 화면, ✕나 Esc 로 닫는다. */
  function openDetail(p) {
    const close = h("button", { class: "detail-close", type: "button", "aria-label": "Close" }, icon("close"));
    const modal = h("div", { class: "detail-modal", role: "dialog", "aria-modal": "true", "aria-label": p.title, tabindex: "-1" },
      close,
      p.video ? h("div", { class: "video" }, h("iframe", {
        src: embedUrl(p.video), title: p.title, allowfullscreen: true,
        allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
      })) : null,
      h("img", { src: p.detail_image, alt: t("detail_alt", { title: p.title }) }));
    close.addEventListener("click", () => closeModal(modal));
    modal.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(modal); });
    openModal(modal, close);
  }

  /** 1:1 문의: 제목·내용을 적으면 메일 앱이 그 내용으로 열린다 (외부 서버 없이 mailto 링크만 쓴다). */
  function openInquiry() {
    const email = inquiryEmail();
    const subject = h("input", { id: "inq-subject", type: "text", placeholder: t("inquiry_subject_ph") });
    const bodyText = h("textarea", { id: "inq-body", placeholder: t("inquiry_body_ph") });
    const send = h("a", { class: "btn primary stretch" }, icon("send"), t("inquiry_send"));
    const update = () => {
      send.href = `mailto:${email}?subject=${encodeURIComponent(subject.value || t("inquiry_default_subject"))}&body=${encodeURIComponent(bodyText.value)}`;
    };
    subject.addEventListener("input", update);
    bodyText.addEventListener("input", update);
    update();
    const closeBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Close" }, icon("close"));
    const dialog = h("div", { class: "dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "inq-title" },
      h("div", { class: "dialog-head" }, h("h2", { id: "inq-title", text: t("inquiry") }), closeBtn),
      h("p", { class: "caption", text: t("inquiry_caption", { name: profile().name }) }),
      h("div", { class: "field" }, h("label", { for: "inq-to", text: t("inquiry_to") }), h("input", { id: "inq-to", type: "text", value: email, disabled: true })),
      h("div", { class: "field" }, h("label", { for: "inq-subject", text: t("inquiry_subject") }), subject),
      h("div", { class: "field" }, h("label", { for: "inq-body", text: t("inquiry_body") }), bodyText),
      send);
    const backdrop = h("div", { class: "dialog-backdrop" }, dialog);
    const close = () => closeModal(backdrop);
    closeBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
    backdrop.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    openModal(backdrop, subject);
  }

  // ---------- 시작 ----------
  // 저장된 대화가 있으면 이어서, 없으면 빈 대화로 시작
  if (!load()) {
    state.current = newId();
    state.chats.set(state.current, { messages: [] });
  }
  $("side-open").addEventListener("click", () => setSidebar(true));
  $("side-backdrop").addEventListener("click", () => setSidebar(false));
  $("fab-new").addEventListener("click", resetChat);
  $("fab-inquiry").addEventListener("click", openInquiry);
  setSidebar(!EMBED && innerWidth > 900);   // 좁은 화면·작은 창에서는 사이드바를 접은 채로 시작
  renderAll();
  if (messages().length) scrollToEnd();   // 이어서 보는 대화는 맨 아래(최근 답)부터
  focusInput();
})();
