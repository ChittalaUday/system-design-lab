/**
 * Carousel: a round slide tray with thirty-six slides and four taller stops,
 * set at uneven distances. Every slide belongs to the next stop clockwise.
 * The pointer's angle picks a slide; its stop rises, and the stop's slides
 * rise after it, one by one, backwards round the ring. The slider is the lift.
 */
const { Cam, circ, disposer, facing, fit, mk, pointer, prism, proj, put, register, rrect, solid, tdone, tset, tval, tween, unproj } = HL;

const N = 40, STOPS = [4, 13, 27, 34], R = 70, PB = 7, STEP = 30;
const turn = (ring, a) => ring.map(({ u, v, nu, nv }) => {
  const c = Math.cos(a), s = Math.sin(a);
  return { u: u * c - v * s, v: u * s + v * c, nu: nu * c - nv * s, nv: nu * s + nv * c };
});
const ownerOf = (i) => STOPS.find((s) => s >= i) ?? STOPS[0];
/** How many places back from its stop a slide stands. */
const back = (i) => (ownerOf(i) - i + N) % N;

function mount({ stage, svg, read }, value) {
  const bag = disposer(), C = Cam(45, 0.5, 1.84);
  fit(C, [[-50, -50, 0], [50, 50, -PB], [50, -50, 0], [-50, 50, 0], [-36, -36, 46]], 200, 168);
  const P = proj(C), front = facing(C);
  let lift = value, over = -1;

  const g = mk("g", {}, svg);
  put(solid(g), prism(P, front, circ(R), circ(R - 2.4), -PB, 0));
  mk("path", { class: "nf lo", d: "M" + circ(29).map((q) => P(q.u, q.v, 0).join(" ")).join("L") + "Z" }, g);

  // Far to near round the ring, with the hub in the middle of the order.
  const items = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2, stop = STOPS.includes(i);
    const flat = stop ? rrect(30, -2.6, 64, 2.6, 2) : rrect(34, -1.1, 60, 1.1, 1);
    const rest = stop ? 20 : 9 + 3.5 * Math.cos(a - 3.6);
    return { i, stop, depth: Math.cos(a) + Math.sin(a), ring: turn(flat, a), rest, tw: tween(rest), drawn: NaN };
  });
  const order = [...items, { hub: true, depth: 0 }].sort((a, b) => a.depth - b.depth);
  for (const it of order) {
    it.el = solid(g);
    if (it.hub) put(it.el, prism(P, front, circ(15, 48), circ(12.6, 48), 0, 13));
  }

  function draw(it, h) {
    if (h === it.drawn) return;
    it.drawn = h;
    put(it.el, prism(P, front, it.ring, null, 0, h));
  }
  const B = register(stage, (_, now) => {
    let m = false;
    for (const it of items) { draw(it, tval(it.tw, now)); if (!tdone(it.tw, now)) m = true; }
    return m;
  });
  bag.add(B.unregister);

  function retarget() {
    const now = performance.now(), size = items.filter((it) => ownerOf(it.i) === over).length;
    for (const it of items) {
      const mine = over >= 0 && ownerOf(it.i) === over, d = back(it.i);
      tset(it.tw, mine ? it.rest + lift * (it.stop ? 1 : 0.85 - (0.5 * d) / size) : it.rest, now, mine ? d * STEP : 0);
      it.el.sil.classList.toggle("hi", over < 0 ? it.i === STOPS[2] : mine);
    }
    read.textContent = over < 0 ? "rest" : `stop ${STOPS.indexOf(over) + 1} · ${size - 1}`;
    B.wake();
  }
  retarget();

  // The angle is read on one plane, half-way up the resting slides, which never moves.
  bag.add(pointer(stage, {
    move: (q) => {
      const [x, y] = unproj(C, q[0], q[1], 6);
      const a = ownerOf(((Math.round((Math.atan2(y, x) / (Math.PI * 2)) * N) % N) + N) % N);
      if (a !== over) { over = a; retarget(); }
    },
    leave: () => { over = -1; retarget(); },
  }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => { lift = v; if (over >= 0) retarget(); }, destroy: bag.dispose };
}

hairline({
  name: "carousel",
  means: "A ring of slides and four stops. Each slide belongs to the next stop round, and rises with it.",
  rules: [1, 2, 5, 8],
  range: [10, 22, 32],
  tour: [[200, 232], [92, 170], [286, 130], null],
  mount,
});
