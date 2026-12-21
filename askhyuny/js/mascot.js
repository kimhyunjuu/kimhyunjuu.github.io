/* 첫 화면 캐릭터 Hyuny 의 움직임 (my_service/app.py 의 MASCOT_JS 를 웹용 선택자로 옮긴 것).
 * - 작은 캐릭터: 마우스 쪽으로 고개를 돌린다(360° 스프라이트 컷을 바꿈). 마우스가 없으면 가끔 두리번
 * - 누르면(또는 Enter): 제자리에서 화면 가운데로 커지며 나온다. 바깥·Esc 로 돌아간다
 * - 큰 캐릭터: 좌우로 끌면 돌아가고 놓으면 관성으로 돌다 멈춘다. 가만히 두면 다시 사용자 쪽을 본다
 * - 탭하면: 빙글 돌기·점프·두 번 점프·흔들기·부끄러워 돌아서기·말랑 눌림 중 하나 + 반짝이 + 말풍선
 * 대사와 안내 문구는 app.js 가 언어를 바꿀 때마다 window.__hyunyLines / __hyunyHint 에 넣는다.
 */
(() => {
  const doc = document;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const N = 24;            // 스프라이트 컷 수 (0 = 정면, 한 컷 = 15도)
  const PX = 9;            // 드래그 9px 마다 한 컷
  const SPARKS = ["✦", "★", "♥", "✧", "✨"];
  const ACTS = ["spin", "hop", "double", "wiggle", "shy", "squish"];
  const SMALL = ".mascot .hyuny-sprite";
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const wrap = (a) => ((Math.round(a) % N) + N) % N;
  const show = (el, a) => { el.style.backgroundPosition = (wrap(a) * 100 / (N - 1)) + "% 0"; };
  // 목표 각도를 지금 각도에서 가장 가까운 바퀴로 맞춘다 (한 바퀴 빙 돌아가지 않게)
  const near = (t, a) => t + N * Math.round((a - t) / N);
  const pick = (n, last) => { let i = Math.floor(Math.random() * n); if (n > 1 && i === last) i = (i + 1) % n; return i; };

  // 마우스 위치 (마우스가 없는 휴대폰이면 null)
  let mx = null, lastMove = 0;
  doc.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") { mx = e.clientX; lastMove = performance.now(); }
  }, { passive: true });
  // 캐릭터 중심보다 마우스가 왼쪽이면 + (캐릭터가 왼쪽을 봄), 오른쪽이면 -. 최대 5컷(75도)
  const look = (rect, range) => mx === null ? 0 : clamp((rect.left + rect.width / 2 - mx) / range, -1, 1) * 5;

  // ---------- 작은 캐릭터 ----------
  let sa = 0, glance = 0, nextGlance = 0;
  function tickSmall(now) {
    const el = doc.querySelector(SMALL);
    if (!el || B || !el.offsetParent) return;
    if (now - lastMove > 4000) {   // 마우스가 멈춰 있으면 가끔 두리번
      if (now > nextGlance) { glance = Math.random() > 0.45 ? 0 : (Math.random() * 6 - 3); nextGlance = now + 2200 + Math.random() * 3000; }
    } else glance = look(el.getBoundingClientRect(), 420);
    sa += (near(glance, sa) - sa) * (reduce ? 1 : 0.07);
    show(el, sa);
  }

  // ---------- 큰 캐릭터 ----------
  let B = null, lastAct = -1, lastLine = -1, sayTimer = 0;

  // 작은 캐릭터 자리 → 가운데 큰 자리로 옮길 때의 변환값 (FLIP)
  function fromSmall(big, small) {
    const r = small.getBoundingClientRect(), b = big.getBoundingClientRect();
    const dx = (r.left + r.width / 2) - (b.left + b.width / 2);
    const dy = (r.top + r.height / 2) - (b.top + b.height / 2);
    return "translate(" + dx + "px," + dy + "px) scale(" + (r.width / b.width) + ")";
  }
  const mk = (cls, parent) => { const d = doc.createElement("div"); d.className = cls; if (parent) parent.append(d); return d; };

  function open(small) {
    if (B) return;
    const W = Math.min(300, window.innerWidth * 0.62), H = W * 360 / 312;
    const stage = mk("hyuny-stage");
    const big = mk("hyuny-big", stage);
    big.style.width = W + "px";
    big.style.left = (window.innerWidth - W) / 2 + "px";
    big.style.top = (window.innerHeight - H) / 2 - 10 + "px";
    mk("hyuny-big-glow", big);
    const shadow = mk("hyuny-big-shadow", big);
    const body = mk("hyuny-body", big);
    const el = mk("hyuny-sprite", body);
    el.setAttribute("role", "img"); el.setAttribute("aria-label", small.getAttribute("aria-label") || "Hyuny");
    const say = mk("hyuny-say", body);
    say.setAttribute("aria-live", "polite");
    mk("hyuny-hint", big).textContent = window.__hyunyHint || "";
    doc.body.append(stage);
    B = { stage, big, shadow, body, el, say, small, a: sa, va: 0, drag: null, dragV: 0,
          y: 0, vy: 0, hops: 0, sq: 0, sqv: 0, rz: 0, rzv: 0, pose: null, touched: performance.now() };
    show(el, B.a);
    small.style.visibility = "hidden";
    const home = small.closest(".mascot");
    if (home) home.classList.add("hyuny-away");
    // 작은 자리에서 출발해 통통 튀며 가운데로
    big.style.transform = fromSmall(big, small);
    big.getBoundingClientRect();
    big.style.transition = reduce ? "none" : "transform .6s cubic-bezier(.34,1.56,.64,1)";
    big.style.transform = "none";
    setTimeout(() => { if (B) { talk(); if (!reduce) { B.vy = -9; B.sqv += 0.06; } } }, reduce ? 0 : 480);

    el.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* 캡처가 안 되는 환경이어도 계속 */ }
      B.drag = { x: e.clientX, last: e.clientX, a0: B.a, moved: 0 };
      B.dragV = 0; B.va = 0; B.pose = null;
      el.classList.add("grabbing");
    });
    el.addEventListener("pointermove", (e) => {
      if (!B || !B.drag) return;
      const dx = e.clientX - B.drag.x;
      B.drag.moved = Math.max(B.drag.moved, Math.abs(dx));
      B.a = B.drag.a0 - dx / PX;    // 오른쪽으로 끌면 캐릭터 기준 왼쪽으로 돈다
      B.dragV = B.dragV * 0.5 + (e.clientX - B.drag.last) * 0.5;
      B.drag.last = e.clientX;
    });
    const up = () => {
      if (!B || !B.drag) return;
      const moved = B.drag.moved;
      B.drag = null; el.classList.remove("grabbing");
      B.touched = performance.now();
      if (moved < 6) play(); else B.va = clamp(-B.dragV / PX, -2.5, 2.5);   // 놓은 속도 그대로 관성 회전
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", (e) => e.stopPropagation());
    stage.addEventListener("click", close);
  }

  function close() {
    if (!B) return;
    const { stage, big, small } = B;
    B = null;
    const hint = stage.querySelector(".hyuny-hint"); if (hint) hint.remove();
    const done = () => {
      stage.remove(); small.style.visibility = "";
      const home = small.closest(".mascot");
      if (home) home.classList.remove("hyuny-away");
      if (small.isConnected) small.focus({ preventScroll: true });
    };
    if (reduce || !small.isConnected) return done();
    big.style.transition = "transform .4s cubic-bezier(.5,0,.75,0)";
    big.style.transform = fromSmall(big, small);
    setTimeout(done, 400);
  }

  // 탭: 매번 다른 동작 + 반짝이 + 말풍선
  function play() {
    talk();
    if (reduce) return;
    burst();
    const act = ACTS[lastAct = pick(ACTS.length, lastAct)];
    const dir = Math.random() > 0.5 ? 1 : -1;
    if (act === "spin") { B.va = dir * 1.25; B.vy = -7; }                // 한 바퀴 빙글 (마찰로 멈춤)
    else if (act === "hop") { B.vy = -16; B.sqv += 0.1; }                // 높이 점프
    else if (act === "double") { B.vy = -11; B.hops = 1; B.sqv += 0.08; } // 콩콩 두 번
    else if (act === "wiggle") { B.rzv += dir * 7; }                     // 좌우로 흔들
    else if (act === "shy") { B.pose = { a: near(12, B.a), until: performance.now() + 1300 }; B.vy = -5; }  // 부끄러워 뒤돌기
    else { B.sqv -= 0.17; }                                              // 말랑하게 눌림
  }

  function talk() {
    const lines = window.__hyunyLines || [];
    if (!B || !lines.length) return;
    B.say.textContent = lines[lastLine = pick(lines.length, lastLine)];
    B.say.classList.add("on");
    clearTimeout(sayTimer);
    const say = B.say;
    sayTimer = setTimeout(() => say.classList.remove("on"), 3200);
  }

  function burst() {
    for (let i = 0; i < 10; i++) {
      const s = doc.createElement("span"); s.className = "hyuny-spark";
      s.textContent = SPARKS[i % SPARKS.length];
      s.style.color = ["#E9DFFF", "#A78BFA", "#F0ABFC", "#C4B5FD"][i % 4];
      B.body.append(s);
      const ang = (Math.PI * 2 * i) / 10 + Math.random() * 0.5, dist = 90 + Math.random() * 70;
      s.animate([
        { transform: "translate(-50%,-50%) scale(.4)", opacity: 1 },
        { transform: "translate(calc(-50% + " + Math.cos(ang) * dist + "px), calc(-50% + " + Math.sin(ang) * dist + "px)) scale(1.1) rotate(" + (Math.random() * 180) + "deg)", opacity: 0 }
      ], { duration: 700 + Math.random() * 300, easing: "cubic-bezier(.2,.8,.3,1)" }).onfinish = () => s.remove();
    }
  }

  function tickBig(now) {
    if (!B) return;
    // 회전: 끄는 중이 아니면 관성 → 멈추면 사용자(마우스) 쪽으로 천천히 돌아본다
    if (!B.drag) {
      if (B.pose && now > B.pose.until) { B.pose = null; B.touched = now; }
      if (B.pose) B.a += (B.pose.a - B.a) * 0.12;
      else {
        B.a += B.va; B.va *= 0.955;
        if (Math.abs(B.va) * 20 > 1) B.touched = now; else B.va = 0;
        if (now - B.touched > 900) B.a += (near(look(B.big.getBoundingClientRect(), 360), B.a) - B.a) * 0.05;
      }
    }
    // 점프: 중력. 착지하면 속도만큼 찌그러지고, 두 번 점프면 한 번 더
    if (B.y !== 0 || B.vy !== 0) {
      B.vy += 0.9; B.y += B.vy;
      if (B.y >= 0) {
        B.sqv -= Math.min(B.vy * 0.016, 0.28); B.y = 0; B.vy = 0;
        if (B.hops) { B.hops--; B.vy = -11; B.sqv += 0.06; }
      }
    }
    // 스프링: 찌그러짐(sq), 기울기(rz). 끌거나 돌 때는 그 방향으로 몸이 기운다
    B.sqv += -B.sq * 0.22; B.sqv *= 0.8; B.sq += B.sqv;
    const lean = B.drag ? clamp(B.dragV * 1.4, -14, 14) : clamp(-B.va * 7, -12, 12);
    B.rzv += (lean - B.rz) * 0.12; B.rzv *= 0.8; B.rz += B.rzv;
    const bob = reduce ? 0 : Math.sin(now / 480) * 7;
    B.body.style.transform = "translateY(" + (B.y + bob) + "px) rotate(" + B.rz + "deg) scale(" + (1 - B.sq * 0.6) + "," + (1 + B.sq) + ")";
    const h = clamp(-(B.y + bob) / 150, 0, 1);   // 바닥에서 뜬 높이 (0~1)
    B.shadow.style.transform = "scale(" + (1 - h * 0.5) + ")";
    B.shadow.style.opacity = 1 - h * 0.6;
    show(B.el, B.a);
  }

  function tick(now) { tickSmall(now); tickBig(now); requestAnimationFrame(tick); }
  requestAnimationFrame(tick);

  doc.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest(SMALL);
    if (el) { e.preventDefault(); e.stopPropagation(); open(el); }
  }, true);
  doc.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    // 키보드로도 열 수 있게: 작은 캐릭터에 초점이 있을 때 Enter·Space
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(SMALL)) { e.preventDefault(); open(e.target); }
  });
})();
