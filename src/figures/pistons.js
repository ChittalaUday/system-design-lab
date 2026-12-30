/**
 * Pistons: five pistons standing in one hydraulic base. The pointer presses
 * the nearest one down, and the height it loses is shared out among the
 * others, the nearest taking most, so the total never changes. The slider is
 * how much of its height the pressed piston gives up.
 */
const { Cam, disposer, facing, fit, flatDot, mk, place, pointer, prism, proj, put, register, rings, rrect, seg, solid, tdone, tset, tval, tween } = HL;

const REST = [30, 43, 25, 36, 18], CELL = 32, W = 38, LOW = 9, PB = 8, STEP = 45;
const round = (x, y, r, b) => [rrect(x - r, y - r, x + r, y + r, r, 12), rrect(x - r + b, y - r + b, x + r - b, y + r - b, r - b, 12)];

/** Heights when piston `a` is pressed: the loss moves to the rest, weighted by nearness. */
function heights(a, share) {
  if (a < 0) return REST;
  const loss = (REST[a] - LOW) * share, near = REST.map((_, i) => (i === a ? 0 : 1 / Math.abs(i - a)));
  const sum = near.reduce((x, y) => x + y, 0);
  return REST.map((h, i) => (i === a ? h - loss : h + (loss * near[i]) / sum));
}

function mount({ stage, svg, read }, value) {
  const bag = disposer(), L = CELL * REST.length;
  const C = Cam(45, 0.5, 1.68);
  fit(C, [[-7, -7, -PB], [L + 7, W + 7, -PB], [L + 7, -7, -PB], [-7, W + 7, -PB], [CELL * 1.5, W / 2, 66]], 200, 166);
  const P = proj(C), front = facing(C), cy = W / 2;
  let share = value, over = -1;

  const g = mk("g", {}, svg);
  put(solid(g), prism(P, front, ...rings(-7, -7, L + 7, W + 7, 11, 2.2), -PB, 0));
  // The line that joins them, lying on the base and covered by every collar.
  mk("path", { class: "nf dash", d: seg(P(CELL / 2, cy, 0), P(L - CELL / 2, cy, 0)) }, g);

  const parts = REST.map((h, i) => {
    const x = (i + 0.5) * CELL;
    put(solid(g), prism(P, front, ...round(x, cy, 11, 1.7), 0, 5));
    const rod = solid(g), cap = solid(g), dot = flatDot(g, C, 1.5, "dot off");
    return { x, tw: tween(h), rod, cap, dot, rodRing: round(x, cy, 4.6, 1)[0], capRings: round(x, cy, 9.6, 1.6), drawn: NaN };
  });
  const peak = REST.indexOf(Math.max(...REST));

  function draw(p, h) {
    if (h === p.drawn) return;
    p.drawn = h;
    put(p.rod, prism(P, front, p.rodRing, null, 5, h));
    put(p.cap, prism(P, front, ...p.capRings, h, h + 6));
    place(p.dot, P(p.x, cy, h + 6));
  }
  const B = register(stage, (_, now) => {
    let m = false;
    for (const p of parts) { draw(p, tval(p.tw, now)); if (!tdone(p.tw, now)) m = true; }
    return m;
  });
  bag.add(B.unregister);

  function retarget() {
    const now = performance.now(), to = heights(over, share), lit = over < 0 ? peak : over;
    parts.forEach((p, i) => {
      tset(p.tw, to[i], now, over < 0 ? 0 : Math.abs(i - over) * STEP);
      p.cap.sil.classList.toggle("hi", i === lit);
      p.dot.setAttribute("class", i === lit ? "dot" : "dot off");
    });
    read.textContent = over < 0 ? "rest" : `piston ${over + 1} · down`;
    B.wake();
  }
  retarget();

  // One row: the nearest resting centre by screen x. It never moves, so nothing can flicker.
  const xs = parts.map((p, i) => P(p.x, cy, REST[i])[0]);
  bag.add(pointer(stage, {
    move: (q) => {
      const a = xs.reduce((best, x, i) => (Math.abs(x - q[0]) < Math.abs(xs[best] - q[0]) ? i : best), 0);
      if (a !== over) { over = a; retarget(); }
    },
    leave: () => { over = -1; retarget(); },
  }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => { share = v; if (over >= 0) retarget(); }, destroy: bag.dispose };
}

hairline({
  name: "pistons",
  means: "Five pistons share one base. Press one down and the others rise to carry its load.",
  rules: [2, 3, 5, 8],
  range: [0.4, 0.8, 1],
  tour: [[160, 130], [246, 170], [116, 120], null],
  mount,
});
