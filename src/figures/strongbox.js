/**
 * Strongbox: a chest with three keys in its front. The pointer turns the keys
 * up to the one it is nearest, and only when all three have turned does the lid
 * lift on its hinge. At rest one key is turned and the lid is shut. The slider
 * is how far the lid opens, in degrees.
 */
const { Cam, disposer, facing, fit, hull, mk, open, pointer, poly, prism, proj, put, rad, register, ringAt, rings, rrect, run, seg, solid, tdone, tset, tval, tween } = HL;

const L = 98, D = 78, H = 54, LID = 15, KEYS = [25, 51, 77], KZ = 29, STEP = 50;

function mount({ stage, svg, read }, value) {
  const bag = disposer(), C = Cam(45, 0.5, 1.62);
  fit(C, [[0, 0, 0], [L, D + 9, 0], [L, 0, 0], [0, D + 9, 0], [0, 0, H + 60], [L, 0, H + 60]], 200, 166);
  const P = proj(C), front = facing(C);
  let angle = value, over = -1;

  const g = mk("g", {}, svg);
  put(solid(g), prism(P, front, ...rings(5, 5, L - 5, D - 5, 6, 2), -5, 0));
  put(solid(g), prism(P, front, ...rings(0, 0, L, D, 7, 5), 0, H));
  mk("path", { class: "nf", d: poly(ringAt(P, rrect(5, 5, L - 5, D - 5, 4), H)) }, g);

  // The lid turns about its back edge, y = 0, so its rings are turned sample by sample.
  const lid = solid(g), foot = rrect(-2, 0, L + 2, D + 2, 8), inset = rrect(1, 3, L - 1, D - 1, 6);
  const lift = tween(0);
  let shown = NaN;
  function drawLid(a) {
    if (a === shown) return;
    shown = a;
    const c = Math.cos(rad(a)), s = Math.sin(rad(a));
    const at = (q, z) => P(q.u, q.v * c - z * s, H + q.v * s + z * c);
    const under = 0.612 * s > 0.5 * c; // past here the camera sees the lid's underside
    lid.sil.setAttribute("d", poly(hull([...foot.map((q) => at(q, 0)), ...foot.map((q) => at(q, LID))])));
    lid.cr.setAttribute("d", under ? poly(inset.map((q) => at(q, 0))) : open(run(inset, front).map((q) => at(q, LID))));
  }

  // A key: a round plate on the chest's face, and a bow that stands out of it and turns.
  const bow = rrect(-9, -3.6, 9, 3.6, 3.6, 6), plate = rrect(-7.5, -7.5, 7.5, 7.5, 7.5, 10);
  const keys = KEYS.map((x) => {
    mk("path", { d: poly(plate.map((q) => P(x + q.u, D, KZ + q.v))) }, g);
    const stem = mk("path", { class: "nf sil", d: seg(P(x, D, KZ), P(x, D + 5, KZ)) }, g);
    return { x, stem, el: solid(g), tw: tween(90), drawn: NaN };
  });
  function drawKey(k, a) {
    if (a === k.drawn) return;
    k.drawn = a;
    const c = Math.cos(rad(a)), s = Math.sin(rad(a));
    const at = (q, y, f = 1) => P(k.x + (q.u * c - q.v * s) * f, D + y, KZ + (q.u * s + q.v * c) * f);
    k.el.sil.setAttribute("d", poly(hull([...bow.map((q) => at(q, 5)), ...bow.map((q) => at(q, 9))])));
    k.el.cr.setAttribute("d", poly(bow.map((q) => at(q, 9, 0.62))));
  }

  const B = register(stage, (_, now) => {
    drawLid(tval(lift, now));
    let m = !tdone(lift, now);
    for (const k of keys) { drawKey(k, tval(k.tw, now)); if (!tdone(k.tw, now)) m = true; }
    return m;
  });
  bag.add(B.unregister);

  function retarget() {
    const now = performance.now(), last = over < 0 ? 0 : over, all = over === 2;
    keys.forEach((k, i) => {
      tset(k.tw, i <= last ? 0 : 90, now, over < 0 ? 0 : Math.abs(i - over) * STEP);
      k.el.sil.classList.toggle("hi", !all && i === last);
    });
    // The lid waits for the last key to be well round before it moves.
    tset(lift, all ? angle : 0, now, all ? 320 : 0);
    lid.sil.classList.toggle("hi", all);
    read.textContent = over < 0 ? "rest" : all ? "3 of 3 · open" : `${over + 1} of 3`;
    B.wake();
  }
  retarget();

  const xs = KEYS.map((x) => P(x, D, KZ)[0]);
  bag.add(pointer(stage, {
    move: (q) => {
      const a = xs.reduce((best, x, i) => (Math.abs(x - q[0]) < Math.abs(xs[best] - q[0]) ? i : best), 0);
      if (a !== over) { over = a; retarget(); }
    },
    leave: () => { over = -1; retarget(); },
  }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => { angle = v; if (over === 2) retarget(); }, destroy: bag.dispose };
}

hairline({
  name: "strongbox",
  means: "A chest with three keys. The lid lifts only when all three have turned.",
  rules: [2, 4, 6, 8],
  range: [24, 50, 66],
  tour: [[136, 206], [168, 222], [202, 238], null],
  mount,
});
