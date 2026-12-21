/* AI 응답: 키워드 규칙으로 만든 가짜 AI (my_service/mock_ai.py 를 JavaScript 로 옮긴 것).
 * 외부 API 를 부르지 않는다. 화면(app.js)은 HyunyMock.ask() 만 호출한다.
 * 나중에 진짜 AI 로 바꿀 때도 ask() 의 입력과 반환 모양은 그대로 두고 안쪽만 바꾸면 된다.
 *
 * 데이터는 js/data.js (window.HYUNY_DATA) 에서 읽는다. 언어별로 미리 합쳐 둔 값이 들어 있다.
 * Python 원본과 같은 질문에 같은 답이 나오도록 규칙과 순서를 그대로 옮겼다.
 */
(function (root) {
  "use strict";

  const D = root.HYUNY_DATA;
  const DEFAULT_LANG = D.defaultLang;
  const OVERVIEW_COUNT = D.overviewCount;

  // 지금 답하는 언어 (ask() 가 부를 때마다 정한다)
  let LANG = DEFAULT_LANG;

  // ---------- 질문 유형 키워드 (한국어·영어·중국어·일본어를 함께 적는다) ----------
  // 사용 툴을 묻는 질문
  const TOOL_KEYWORDS = ["툴", "도구", "tool", "프로그램", "스킬", "skill", "software", "工具", "软件", "ツール", "ソフト"];
  // 전체 소개를 원하는 질문
  const OVERVIEW_KEYWORDS = ["대표", "소개", "프로젝트", "작품", "포트폴리오", "project", "portfolio", "introduce", "overview",
    "项目", "介绍", "作品", "プロジェクト", "紹介", "ポートフォリオ"];
  // 연락 방법을 묻는 질문
  const CONTACT_KEYWORDS = ["연락", "이메일", "메일", "컨택", "인스타", "contact", "email", "e-mail", "reach", "get in touch",
    "联系", "邮箱", "邮件", "連絡", "メール", "インスタ"];
  // 실제 출시 경험을 묻는 질문
  const LAUNCH_KEYWORDS = ["출시", "런칭", "launch", "released", "上线", "发布", "推出", "リリース", "ローンチ", "発売"];
  // 팀을 이끈 경험을 묻는 질문
  const LEADER_KEYWORDS = ["리더", "이끈", "이끌", "팀장", "리딩", "leader", "领导", "带领", "组长", "队长", "リーダー", "率い"];
  // 혼자 한 작업을 묻는 질문
  const SOLO_KEYWORDS = ["혼자", "1인", "개인 작업", "솔로", "solo", "alone", "by herself", "by himself", "on their own",
    "独立", "个人", "一个人", "一人", "ひとり", "個人"];
  // 지금 시각을 묻는 말 (없으면 날짜로 답한다)
  const TIME_WORDS = ["몇시", "시간", "시각", "time", "几点", "时间", "時間", "何時"];
  // AI 작업을 묻는 질문
  const AI_KEYWORDS = ["ai", "인공지능", "생성형", "人工智能", "人工知能"];

  // ---------- 글자 도우미 ----------
  const isAscii = (s) => /^[\x00-\x7f]*$/.test(s);
  const isAlnum = (c) => /^[A-Za-z0-9]$/.test(c);
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\\/-]/g, "\\$&");
  const strip = (s) => (s || "").trim();
  const lines = (s) => (s === "" ? [] : s.split(/\r\n|\r|\n/));

  /** 질문(text, 소문자)에 단어가 있는지.
   *  한국어·중국어·일본어는 글자가 들어 있기만 하면 된다. 영어 단어는 낱말 단위로만 본다
   *  ("ai" 가 "mainly"·"email" 안에서 잡히지 않게). tools·launched 처럼 끝이 붙은 형태는 같은 단어로 본다. */
  function has(text, word) {
    if (!isAscii(word)) return text.includes(word);
    const pre = isAlnum(word[0]) ? "(?<![a-z0-9])" : "";
    const post = isAlnum(word[word.length - 1]) ? "(?:s|es|ed|d|ing)?(?![a-z0-9])" : "";
    return new RegExp(pre + escapeRe(word) + post).test(text);
  }
  const any = (text, words) => words.some((w) => has(text, w));

  /** "{name}님" 같은 자리를 values 로 채운다 (Python str.format 과 같은 결과). */
  function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, (m, key) => (key in values ? String(values[key]) : m));
  }

  /** 지금 언어의 문장 틀(msg)을 채워 돌려준다. 없으면 한국어 틀. 목록은 복사해서 그대로 돌려준다. */
  function T(key, values) {
    const msg = D.text[LANG].msg || {};
    const template = key in msg ? msg[key] : (D.text[DEFAULT_LANG].msg[key] ?? key);
    return typeof template === "string" ? fill(template, values || {}) : [...template];
  }

  // ---------- 데이터 (언어별로 미리 합쳐 둔 값) ----------
  const projectsOf = (lang) => D.projects[lang] || D.projects[DEFAULT_LANG];
  const profileOf = (lang) => D.profile[lang] || D.profile[DEFAULT_LANG];
  const intentsOf = (lang) => D.intents[lang] || D.intents[DEFAULT_LANG];

  /** 바로가기 버튼 정보 {라벨: {label, url, icon}}. 포트폴리오 사이트는 'Site' 로 넣는다. */
  function profileLinks(siteLabel) {
    const profile = D.portfolio.profile;
    const links = {};
    for (const l of profile.links || []) links[l.label] = { ...l };
    if (profile.site) links.Site = { label: siteLabel || "포트폴리오 사이트", url: profile.site, icon: ":material/language:" };
    return links;
  }

  /** 질문과 맞춰 볼 단어: 제목(전체와 ':' 앞뒤), 분야(쉼표로 나눔), 도구, 키워드. */
  function terms(p) {
    const title = p.title || "";
    const words = [title, ...title.split(":")];
    for (const cat of `${p.category || ""},${p.category_ko || ""}`.split(",")) {
      words.push(cat, ...cat.trim().split(/\s+/));   // "시네마틱 영상"은 "영상"으로도 찾는다
    }
    for (const tool of p.tools || []) words.push(tool, tool.trim().split(/\s+/)[0]);
    words.push(...(p.keywords || []));
    return words.map((w) => w.trim().toLowerCase()).filter((w) => Array.from(w).length >= 2);
  }

  // 주제별 연관어: 질문에 왼쪽 단어가 나오면, 작품 제목·분야·툴에 오른쪽 단어가 있는 작품을 모두 찾는다.
  const TOPICS = [
    [["영상", "비디오", "video", "필름", "film", "모션", "motion", "애니메이션", "animation",
      "视频", "影片", "动画", "映像", "動画", "アニメーション"],
     ["영상", "모션", "motion", "시네마틱", "cinematic", "film", "anamorphic", "아나모픽", "after effects"]],
    [["3d", "쓰리디", "입체", "공간", "三维", "立体", "空间", "空間"],
     ["3d", "cinema 4d", "blender", "unreal", "공간", "spatial"]],
    [["브랜딩", "브랜드", "branding", "brand", "아이덴티티", "identity", "로고", "logo", "品牌", "ブランド", "ブランディング"],
     ["브랜딩", "branding", "rebranding", "identity", "아이덴티티"]],
    [["ai", "인공지능", "생성형", "人工智能", "人工知能"],
     ["ai", "midjourney", "comfyui", "suno"]],
    [["ui", "ux", "앱", "웹", "web", "app", "화면", "서비스", "service",
      "服务", "应用", "网页", "界面", "サービス", "アプリ", "ウェブ", "画面"],
     ["ui/ux", "figma", "웹", "앱", "dashboard", "대시보드"]],
    [["그래픽", "graphic", "일러스트", "illustration", "비주얼", "visual", "图形", "平面", "插画", "グラフィック", "イラスト"],
     ["그래픽", "graphic", "visual"]],   // Illustrator 는 UI 작업에도 써서 넣지 않는다
  ];

  // 주제별 대표(추천) 작품: 근거 작품 맨 앞에 오고 Hyuny 가 '추천! 콕콕!' 짚어 준다. "more" 는 바로가기 버튼.
  const TOPIC_LEAD = { "3d": "P4", "ui/ux": "P9", "영상": "P2", "ai": "more" };

  /** 연관어를 찾아볼 작품 글: 제목, 분야(한국어 원본 포함), 툴을 소문자로 이어 붙인다. */
  const textOf = (p) => [p.title || "", p.category || "", p.category_ko || "", ...(p.tools || [])].join(" ").toLowerCase();

  /** 질문과 관련된 작품을 모두 찾는다 (제목·분야·툴 직접 매칭 + 주제 연관어). */
  function findProjects(question, projects) {
    const q = question.toLowerCase();
    const related = TOPICS.filter(([triggers]) => any(q, triggers)).map(([, words]) => words);
    let found = [];
    for (const p of Object.values(projects)) {
      const direct = any(q, terms(p));
      const topical = related.some((words) => words.some((w) => textOf(p).includes(w)));
      if (direct || topical) found.push(p);
    }
    // 물어본 주제에 대표 작품이 있으면 그 작품을 맨 앞으로
    for (const words of related) {
      const lead = TOPIC_LEAD[words[0]];
      const hit = found.filter((p) => p.id === lead);
      if (hit.length) found = [...hit, ...found.filter((p) => p.id !== lead)];
    }
    return found;
  }

  /** 작품 한 줄 요약: 제목, 역할, 설명 첫 줄. */
  function line(p) {
    const role = p.role || T("no_role");
    const summary = lines(strip(p.summary));
    const first = summary.length ? summary[0] : "";
    return `- **${p.title}**: ${role}. ${first}`.trimEnd();
  }
  const linesOf = (found) => found.map(line).join("\n");

  // 앞 답변을 되묻는 말 (띄어쓰기 없이 비교한다)
  const FOLLOWUP_WORDS = ["무슨", "뭔데", "뭐야", "뭐예요", "뭐에요", "뭐지", "자세히", "설명", "어떤작업", "어떤작품",
    "어떤거", "저게", "저거", "이게", "이거", "그게", "그거", "더알려", "구체적", "내용이",
    "whatisit", "what'sthat", "whatisthat", "whatsthat", "tellmemore", "moredetail", "explain",
    "whatkind", "什么", "详细", "具体", "介绍一下", "是哪", "詳しく", "説明", "どんな", "それって", "これって"];

  /** 작품 하나를 자세히: 한 줄 요약, 상세 이미지에서 읽은 내용, 역할·기간·툴. */
  function detail(p) {
    const ls = lines(strip(p.summary)).map((l) => l.trim()).filter(Boolean);
    const info = [p.role, p.period, (p.tools || []).join(", ")].filter(Boolean).join(" · ");
    const parts = [`**${p.title}**`, ls[0] || "", ls.slice(1).map((l) => `- ${l}`).join("\n"), info];
    return { answer: parts.filter(Boolean).join("\n\n"), sources: [p.id] };
  }

  // CRC32: 같은 질문에는 늘 같은 답이 나오게 답변 후보를 고를 때 쓴다 (Python zlib.crc32 와 같은 값)
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(str) {
    let c = 0xffffffff;
    for (const b of new TextEncoder().encode(str)) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  /** 답변 후보 중 하나를 고른다. 같은 질문에는 늘 같은 답. */
  const pick = (options, question) => options[crc32(question) % options.length];

  // ---------- 날짜 (한국 시간) ----------
  // 지금 시각. 테스트에서 고정할 수 있게 함수로 둔다.
  let nowFn = () => new Date();
  /** 한국 시각의 연·월·일·시·분·요일 (Python 처럼 월요일 = 0). */
  function kstNow() {
    const k = new Date(nowFn().getTime() + 9 * 3600 * 1000);
    return {
      y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(),
      hour: k.getUTCHours(), minute: k.getUTCMinutes(), weekday: (k.getUTCDay() + 6) % 7,
    };
  }
  /** 언어에 맞는 날짜 글 (예: 2027년 4월 30일). */
  const dateText = (y, m, d) => T("date_fmt", { y, m, d, month: T("months")[m - 1] });

  /** 업데이트 예정일까지 남은 날 문장. 예정일이 없으면 빈 문자열. */
  function ddayText(profile) {
    const due = profile.update_due;
    if (typeof due !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return "";
    const [y, m, d] = due.split("-").map(Number);
    const n = kstNow();
    const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(n.y, n.m - 1, n.d)) / 86400000);
    if (days > 0) return T("dday_left", { date: dateText(y, m, d), days });
    if (days === 0) return T("dday_today");
    return T("dday_past", { date: dateText(y, m, d) });
  }

  /** intents 답변의 {이름} 자리에 넣을 값. 모두 포트폴리오 데이터에서 계산한다. */
  function facts(projects) {
    const profile = profileOf(LANG);
    const usage = D.usage;
    const flags = Object.values(projects).map((p) => p.flags);
    const count = (key) => flags.filter((f) => f[key]).length;
    return {
      name: profile.name,
      contact: profile.contact || "",
      tagline: profile.tagline || "",
      headline: profile.headline || "",
      update_note: profile.update_note ?? T("update_note_default"),
      dday: ddayText(profile),
      project_count: Object.keys(projects).length,
      launch_count: count("launched"),
      leader_count: count("leader"),
      solo_count: count("solo"),
      tool_count: Object.keys(usage).length,
      top_tools: Object.keys(usage).slice(0, 3).join(", "),
    };
  }

  // ---------- 계산해서 답하는 질문 (intents 의 handler) ----------
  // 모두 (질문, 작품) → 답변. 계산할 수 없으면 null 을 돌려 다음 유형으로 넘긴다.
  const NAME = () => D.portfolio.profile.name;

  /** 오늘 날짜·요일·지금 시각 (컴퓨터 시계, 한국 시간). */
  function handleToday(question) {
    const now = kstNow();
    const q = question.toLowerCase().split(" ").join("");
    let text;
    if (TIME_WORDS.some((w) => q.includes(w))) {
      const ampm = T("ampm")[now.hour < 12 ? 0 : 1];
      const hour = now.hour % 12 || 12;
      text = T("time", { ampm, hour, minute: now.minute, minute2: String(now.minute).padStart(2, "0") });
    } else {
      text = T("today", { date: dateText(now.y, now.m, now.d), weekday: T("weekdays")[now.weekday] });
    }
    return { answer: text + T("today_tail", { name: NAME() }), sources: [] };
  }

  /** 새 작업물 업데이트까지 남은 날. 예정일이 없으면 다음 유형으로 넘긴다. */
  function handleDday() {
    const profile = profileOf(LANG);
    const dday = ddayText(profile);
    if (!dday) return null;
    return { answer: `${profile.update_note || ""} ${dday}`.trim(), sources: [] };
  }

  /** '몇 개' 질문: 포트폴리오 데이터를 세어서 답한다. */
  function handleStats(question, projects) {
    const q = question.toLowerCase();
    const name = NAME();
    const all = Object.values(projects);
    const listing = (intro, found) => ({ answer: intro + "\n\n" + linesOf(found), sources: found.map((p) => p.id) });

    if (any(q, SOLO_KEYWORDS)) {
      const found = all.filter((p) => p.flags.solo);
      return listing(T("stats_solo", { name, count: found.length }), found);
    }
    if (any(q, LEADER_KEYWORDS)) {
      const found = all.filter((p) => p.flags.leader);
      return listing(T("stats_leader", { name, count: found.length }), found);
    }
    if (any(q, LAUNCH_KEYWORDS)) {
      const found = all.filter((p) => p.flags.launched);
      return listing(T("stats_launch", { count: found.length }), found);
    }
    const matched = findProjects(question, projects);
    if (matched.length) return listing(T("stats_related", { count: matched.length }), matched);
    if (any(q, TOOL_KEYWORDS)) {
      const usage = Object.keys(D.usage);
      return { answer: T("tools_short", { name, count: usage.length, top: usage.slice(0, 3).join(", ") }), sources: [], tools: usage };
    }
    // 전체 작품 수 + 분야별 개수 (분야 칸의 첫 단어 기준)
    const byField = new Map();
    for (const p of all) {
      const field = (p.category || "").split(",")[0].trim() || T("etc");
      byField.set(field, (byField.get(field) || 0) + 1);
    }
    const sorted = [...byField.entries()].sort((a, b) => b[1] - a[1]);
    const detailText = sorted.map(([field, n]) => T("stats_field", { field, n })).join(", ");
    return { answer: T("stats_total", { count: all.length, detail: detailText }), sources: [] };
  }

  // 계산: 숫자와 사칙연산만. 그 밖의 코드는 절대 실행하지 않는다 (직접 만든 작은 계산기로 푼다)
  const CALC_WORDS = [["더하기", "+"], ["빼기", "-"], ["곱하기", "*"], ["나누기", "/"], ["×", "*"], ["÷", "/"],
    ["plus", "+"], ["minus", "-"], ["times", "*"], ["divided by", "/"], ["x", "*"]];

  /** "3+5*(2-1)" 같은 식을 푼다. Python 과 같게: / 는 실수 나눗셈, // 는 내림 나눗셈, % 는 나누는 수의 부호.
   *  식이 아니면 null, 0 으로 나누면 "zero". 값은 {v: 숫자, int: 정수인지}. */
  function evalCalc(src) {
    const toks = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      const num = /^(?:\d+\.\d*|\.\d+|\d+)/.exec(src.slice(i));
      if (num) {
        const s = num[0];
        // Python 은 07 처럼 0 으로 시작하는 정수를 허용하지 않는다 (00 은 허용)
        if (!s.includes(".") && /^0\d/.test(s) && !/^0+$/.test(s)) return null;
        toks.push({ t: "num", v: Number(s), int: !s.includes(".") });
        i += s.length;
        continue;
      }
      if (src.startsWith("//", i) || src.startsWith("**", i)) { toks.push({ t: src.slice(i, i + 2) }); i += 2; continue; }
      if ("+-*/%()".includes(c)) { toks.push({ t: c }); i++; continue; }
      return null;
    }
    let pos = 0;
    const peek = () => toks[pos] && toks[pos].t;
    const fail = () => { throw new SyntaxError(); };
    function atom() {
      const tk = toks[pos];
      if (!tk) fail();
      if (tk.t === "num") { pos++; return { v: tk.v, int: tk.int }; }
      if (tk.t === "(") { pos++; const v = expr(); if (peek() !== ")") fail(); pos++; return v; }
      fail();
    }
    function unary() {
      if (peek() === "-") { pos++; const a = unary(); return { v: -a.v, int: a.int }; }
      if (peek() === "+") { pos++; return unary(); }
      if (peek() === "**") throw new TypeError(); // 거듭제곱은 허용하지 않는다
      const a = atom();
      if (peek() === "**" || peek() === "(") throw new TypeError(); // 거듭제곱·함수 호출 모양은 계산하지 않는다
      return a;
    }
    function term() {
      let a = unary();
      while (["*", "/", "//", "%"].includes(peek())) {
        const op = toks[pos++].t;
        const b = unary();
        if ((op === "/" || op === "//" || op === "%") && b.v === 0) throw new RangeError();
        if (op === "*") a = { v: a.v * b.v, int: a.int && b.int };
        else if (op === "/") a = { v: a.v / b.v, int: false };
        else if (op === "//") a = { v: Math.floor(a.v / b.v), int: a.int && b.int };
        else a = { v: a.v - b.v * Math.floor(a.v / b.v), int: a.int && b.int };
      }
      return a;
    }
    function expr() {
      let a = term();
      while (peek() === "+" || peek() === "-") {
        const op = toks[pos++].t;
        const b = term();
        a = { v: op === "+" ? a.v + b.v : a.v - b.v, int: a.int && b.int };
      }
      return a;
    }
    try {
      const v = expr();
      if (pos !== toks.length) return null;
      return v;
    } catch (e) {
      if (e instanceof RangeError) return "zero";
      return null;
    }
  }

  /** 숫자를 1,234.5 처럼 쉼표를 넣어 쓴다 (Python f"{value:,}" 와 같게). */
  function withCommas(value, isInt) {
    const s = isInt ? String(Math.trunc(value)) : String(value);
    const [intPart, frac] = s.split(".");
    const sign = intPart.startsWith("-") ? "-" : "";
    const digits = intPart.replace("-", "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return sign + digits + (frac !== undefined ? "." + frac : isInt ? "" : ".0");
  }

  /** '3+5는?' 같은 간단한 계산. 식을 못 찾으면 null. */
  function handleCalc(question) {
    let text = question.toLowerCase();
    for (const [word, op] of CALC_WORDS) text = text.split(word).join(op);
    const match = /[\d.(]+(?:\s*[-+*/%]{1,2}\s*[\d.()]+)+/.exec(text);
    if (!match || match[0].length > 60) return null;
    const exprText = match[0].trim();
    const result = evalCalc(exprText);
    if (result === "zero") return { answer: T("calc_zero"), sources: [] };
    if (result === null || !Number.isFinite(result.v)) return null;
    let value = result.v, isInt = result.int;
    if (!isInt) {
      if (Number.isInteger(value)) isInt = true;
      else value = Math.round(value * 1e6) / 1e6;
    }
    const shown = exprText.split("*").join("×").split("/").join("÷");  // 마크다운에서 * 가 기울임으로 바뀌지 않게
    return { answer: T("calc", { expr: shown, value: withCommas(value, isInt), name: NAME() }), sources: [] };
  }

  /** '제일 잘한 건?': 순위를 지어내지 않고 데이터 기준(출시 > 팀 리더 > 영상 > 기여도)으로 눈에 띄는 작품을 고른다. */
  function handleBest(question, projects, context) {
    const name = NAME();
    let pool = (context || []).filter((i) => i in projects).map((i) => projects[i]);
    const scope = pool.length ? T("best_scope_context") : T("best_scope_all");
    if (!pool.length) pool = Object.values(projects);
    const reasons = (p) => {
      const f = p.flags, out = [];
      if (f.launched) out.push(T("reason_launched"));
      if (f.leader) out.push(T("reason_leader"));
      if (p.video) out.push(T("reason_video"));
      if (f.contribution) out.push(T("reason_contrib", { n: f.contribution }));
      return out;
    };
    const score = (p) => [3 * p.flags.launched + 2 * p.flags.leader + (p.video ? 1 : 0), p.flags.contribution];
    const picks = [...pool].sort((a, b) => {
      const [a1, a2] = score(a), [b1, b2] = score(b);
      return b1 - a1 || b2 - a2;
    }).slice(0, 3);
    const ls = picks.map((p) => `- **${p.title}**: ${reasons(p).join(" · ")}`).join("\n");
    return { answer: T("best", { name, scope }) + `\n\n${ls}`, sources: picks.map((p) => p.id) };
  }

  const HANDLERS = { today: handleToday, dday: handleDday, stats: handleStats, calc: handleCalc };
  // 앞 답변을 가리키는 말 ("여기서 젤 잘한 건?"): 이 말이 있으면 직전 답변의 작품 안에서 고른다
  const CONTEXT_WORDS = ["여기서", "여기 중", "이 중", "이중", "그중", "그 중", "이 작품들", "위에", "방금", "이거 중", "이것들",
    "of these", "among these", "from these", "these", "这些", "其中", "这里", "この中", "ここで", "これらの"];

  /** intents 에서 질문 유형을 찾아 답한다. 맞는 유형이 없으면 null. */
  function intentReply(stage, question, projects, context) {
    const q = question.toLowerCase();
    const compact = q.split(" ").join("");  // 띄어쓰기를 안 해도("너뭔데") 알아듣게
    for (const intent of intentsOf(LANG).intents || []) {
      const hit = intent.keywords.some((k) =>
        isAscii(k) ? has(q, k) : q.includes(k) || compact.includes(k.split(" ").join("")));
      if ((intent.stage || "after") !== stage || !hit) continue;
      let result;
      if (intent.handler) {
        if (intent.handler === "best") {
          const refers = CONTEXT_WORDS.some((c) => compact.includes(c.split(" ").join("")));
          result = handleBest(question, projects, refers ? context : null);
        } else {
          result = HANDLERS[intent.handler](question, projects);
        }
        if (result === null) continue;  // 계산할 수 없는 질문이면 다음 유형을 본다
      } else {
        let text = fill(pick(intent.answers, question), facts(projects));
        // 뜬금없는 질문을 관련 작품으로 연결: 받아 주는 문장 뒤에 작품 목록을 붙인다
        const linked = (intent.projects || []).filter((i) => i in projects).map((i) => projects[i]);
        if (linked.length) text += "\n\n" + linesOf(linked);
        result = { answer: text.replace(/ {2,}/g, " ").trim(), sources: linked.map((p) => p.id) };
      }
      const links = profileLinks(T("site_label"));
      const buttons = (intent.links || []).filter((label) => label in links).map((label) => links[label]);
      if (buttons.length) result.more = { text: "", links: buttons };
      if (intent.hard) {
        result.hard = true;
        if (intent.think) result.think = [...intent.think];
      }
      return result;
    }
    return null;
  }

  /** Hyuny 가 '추천! 콕콕!' 짚어 줄 대상: 대표 작품 id, 또는 바로가기 버튼("more"). 없으면 null. */
  function recommend(question, result) {
    const q = question.toLowerCase();
    const leads = TOPICS.filter(([triggers, words]) => words[0] in TOPIC_LEAD && any(q, triggers))
      .map(([, words]) => TOPIC_LEAD[words[0]]);
    if (leads.includes("more") && result.more && result.more.links && result.more.links.length) return "more";
    const sources = result.sources || [];
    if (sources.length && leads.includes(sources[0])) return sources[0];
    return null;
  }

  /** ask() 의 본체. */
  function answer(question, context) {
    const profile = profileOf(LANG);
    const name = profile.name;
    const noInfo = T("no_info", { name, contact: profile.contact || "" });
    const projects = projectsOf(LANG);
    const q = question.toLowerCase();
    const reply = (text, sources) => ({ answer: text, sources: (sources || []).map((p) => p.id) });

    // 1) 작품 찾기보다 먼저 볼 질문 유형: 챗봇 정체, 사이트 링크, 개인 정보, 채용 문의
    let found = intentReply("before", question, projects, context);
    if (found) return found;

    // 2) 연락 방법 질문: 연락처 글과 바로가기 버튼
    if (any(q, CONTACT_KEYWORDS)) {
      const result = reply(T("contact", { name, contact: profile.contact || "" }));
      const links = profileLinks(T("site_label"));
      const buttons = ["Email", "Instagram", "Behance", "Pinterest"].filter((k) => k in links).map((k) => links[k]);
      if (buttons.length) result.more = { text: "", links: buttons };
      return result;
    }

    // 3) 데이터가 아직 없을 때
    if (!Object.keys(projects).length) return reply(T("no_data"));

    // 4) 출시 경험 / 팀 리더 경험
    const special = [
      [LAUNCH_KEYWORDS, "launched", T("launch_intro")],
      [LEADER_KEYWORDS, "leader", T("leader_intro", { name })],
    ];
    for (const [keywords, flag, intro] of special) {
      if (any(q, keywords)) {
        const hits = Object.values(projects).filter((p) => p.flags[flag]);
        if (!hits.length) return reply(noInfo);
        return reply(intro + "\n\n" + linesOf(hits), hits);
      }
    }

    // 5) 제목·분야·툴이 질문에 나오면 해당 작품으로 답한다
    const matched = findProjects(question, projects);
    if (matched.length) {
      const result = matched.length === 1 ? detail(matched[0]) : reply(T("found") + "\n\n" + linesOf(matched), matched);
      // AI 작업 질문이면 마지막에 인스타그램(AI 작품 계정) 바로가기를 붙인다
      const insta = profileLinks().Instagram;
      if (insta && any(q, AI_KEYWORDS)) {
        result.more = { text: T("ai_more", { name }), links: [{ ...insta, label: T("ai_more_button") }] };
      }
      return result;
    }

    // 6) 사용 툴 질문
    if (any(q, TOOL_KEYWORDS)) {
      const usage = Object.keys(D.usage);
      if (!usage.length) return reply(noInfo);
      return { answer: T("tools", { name, count: usage.length, top: usage.slice(0, 3).join(", ") }), sources: [], tools: usage };
    }

    // 6-1) 앞 답변을 되묻는 질문 ("무슨 작업인데?"): 직전 답변의 작품을 설명한다
    const prev = (context || []).filter((i) => i in projects).map((i) => projects[i]);
    if (prev.length && FOLLOWUP_WORDS.some((w) => q.split(" ").join("").includes(w))) {
      const result = prev.length === 1 ? detail(prev[0])
        : reply(T("followup_many", { count: prev.length }) + "\n\n" + linesOf(prev), prev);
      result.hard = true;
      result.think = T("think_followup");
      return result;
    }

    // 7) 전체 소개 질문: 앞의 3개를 보여 준다
    if (any(q, OVERVIEW_KEYWORDS)) {
      const picks = Object.values(projects).slice(0, OVERVIEW_COUNT);
      return reply(T("overview", { name }) + "\n\n" + linesOf(picks), picks);
    }

    // 8) 작품을 못 찾은 질문: 유형별로 답한다 (인사, 강점, 학력, 잡담…)
    found = intentReply("after", question, projects, null);
    if (found) return found;

    // 8-1) 알아듣지 못한 질문: 앞 대화와 이어서 생각한다
    if (prev.length) {
      const result = prev.length === 1 ? detail(prev[0]) : reply(T("vague_context") + "\n\n" + linesOf(prev), prev);
      result.hard = true;
      result.think = T("think_vague");
      return result;
    }

    // 9) 어떤 유형에도 맞지 않는 질문: 지어내지 않고 다시 물어봐 달라고 한다
    const fallback = intentsOf(LANG).fallback || {};
    const options = fallback.answers && fallback.answers.length ? fallback.answers : [T("fallback_default")];
    const chars = Array.from(question.trim());
    const short = chars.length <= 20 ? chars.join("") : chars.slice(0, 20).join("") + "…";
    const result = reply(fill(pick(options, question), { ...facts(projects), question: short }));
    result.hard = true;
    if (fallback.think) result.think = [...fallback.think];
    return result;
  }

  /** 질문에 답한다. 포트폴리오 데이터에 있는 내용만 근거로 쓴다.
   *  context: 직전 답변의 근거 작품 id. lang: 답변 언어 (ko, en, zh, ja). */
  function ask(question, context, lang) {
    const before = LANG;
    LANG = lang && D.text[lang] ? lang : DEFAULT_LANG;
    try {
      const result = answer(question, context || null);
      const p = recommend(question, result);
      if (p) result.pick = p;
      return result;
    } finally {
      LANG = before;
    }
  }

  root.HyunyMock = {
    ask,
    _setNow: (fn) => { nowFn = fn || (() => new Date()); },  // 테스트용: 지금 시각 고정
  };
})(typeof window !== "undefined" ? window : globalThis);
