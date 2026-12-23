// Oyunun sonsuz mod kuralları: Assets/_Project/TiltPop/Core (Game, Resolver, LanePicker, SpawnBag, OpeningBoard) aktarımı.
// Aynı tohum ve aynı hamleler oyundakiyle aynı sonucu verir. y yukarı doğru artar.
export const SIZE = 7;
export const DIRS = { up: [0, 1], right: [1, 0], down: [0, -1], left: [-1, 0] };
const M64 = (1n << 64n) - 1n;
const AROUND = [[-1, 0], [1, 0], [0, -1], [0, 1]];

class Pcg32 {
  constructor(seed, sequence) {
    this.inc = ((BigInt(sequence) << 1n) | 1n) & M64;
    this.state = 0n;
    this.next();
    this.state = (this.state + BigInt(seed)) & M64;
    this.next();
  }
  next() {
    const old = this.state;
    this.state = (old * 6364136223846793005n + this.inc) & M64;
    const x = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn), r = Number(old >> 59n);
    return ((x >>> r) | (x << (-r & 31))) >>> 0;
  }
  int(max) {
    const threshold = (2 ** 32 - max) % max;
    for (;;) { const v = this.next(); if (v >= threshold) return v % max; }
  }
  shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) { const j = this.int(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  }
}

const at = (x, y) => y * SIZE + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
const GRAY = -1, RAINBOW = -2;
// charge: "" düz blok, "bomb" bomba, "row" ve "column" roketin sildiği yön.
const block = (color, charge = "") => ({ color, charge });
const isGray = cell => cell && cell.color === GRAY;
const isRainbow = cell => cell && cell.color === RAINBOW;

function stageFor(popped) {
  if (popped < 30) return { number: 1, colors: 3, batch: 2, gray: 0, from: 0, to: 30 };
  if (popped < 80) return { number: 2, colors: 4, batch: 2, gray: 0, from: 30, to: 80 };
  if (popped < 150) return { number: 3, colors: 4, batch: 3, gray: 0, from: 80, to: 150 };
  if (popped < 250) return { number: 4, colors: 4, batch: 3, gray: 30, from: 150, to: 250 };
  const extra = Math.floor((popped - 250) / 120), from = 250 + 120 * extra;
  return { number: 5 + extra, colors: 5, batch: 3, gray: Math.min(60, 30 + 5 * extra), from, to: from + 120 };
}

// Derinlik 0, blokların yaslandığı kenardır.
function laneCell(dir, lane, depth) {
  const [dx, dy] = DIRS[dir], axis = dx > 0 || dy > 0 ? SIZE - 1 - depth : depth;
  return dx ? at(axis, lane) : at(lane, axis);
}

function slide(board, dir) {
  const moves = [];
  for (let lane = 0; lane < SIZE; lane++) {
    let write = 0;
    for (let depth = 0; depth < SIZE; depth++) {
      const from = laneCell(dir, lane, depth);
      if (!board[from]) continue;
      const to = laneCell(dir, lane, write++);
      if (to === from) continue;
      board[to] = board[from];
      board[from] = null;
      moves.push({ from, to });
    }
  }
  return moves;
}

function canMove(board, dir) {
  for (let lane = 0; lane < SIZE; lane++) {
    let gap = false;
    for (let depth = 0; depth < SIZE; depth++) {
      if (!board[laneCell(dir, lane, depth)]) gap = true;
      else if (gap) return true;
    }
  }
  return false;
}

// Kümenin ilk hücresi her zaman renklidir; gökkuşağı komşu olduğu her rengin kümesine katılır.
function clusters(board) {
  const found = [], colored = new Array(SIZE * SIZE).fill(false);
  for (let start = 0; start < board.length; start++) {
    if (!board[start] || board[start].color < 0 || colored[start]) continue;
    const group = [start], rainbows = new Set();
    colored[start] = true;
    for (let i = 0; i < group.length; i++) {
      const x = group[i] % SIZE, y = Math.floor(group[i] / SIZE);
      for (const [ox, oy] of AROUND) {
        const n = at(x + ox, y + oy);
        if (!inside(x + ox, y + oy) || !board[n]) continue;
        if (isRainbow(board[n])) {
          if (rainbows.has(n)) continue;
          rainbows.add(n);
        } else {
          if (colored[n] || board[n].color !== board[start].color) continue;
          colored[n] = true;
        }
        group.push(n);
      }
    }
    if (group.length >= 3) found.push(group);
  }
  return found;
}

// Bomba çevresini, roket bütün satırını ya da sütununu tarar.
function blastArea(origin, charge) {
  const ox = origin % SIZE, oy = Math.floor(origin / SIZE), line = Array.from({ length: SIZE }, (_, i) => i);
  if (charge === "row") return line.map(x => at(x, oy));
  if (charge === "column") return line.map(y => at(ox, y));
  const area = [];
  for (let y = oy - 1; y <= oy + 1; y++) for (let x = ox - 1; x <= ox + 1; x++) if (inside(x, y)) area.push(at(x, y));
  return area;
}

function openingBoard(random) {
  const board = new Array(SIZE * SIZE).fill(null), heights = new Array(SIZE).fill(0), colors = 3;
  const candidates = Array.from({ length: SIZE * colors }, (_, i) => i);
  for (let i = 0; i < 10; i++) {
    random.shuffle(candidates);
    for (const c of candidates) {
      const lane = Math.floor(c / colors);
      if (heights[lane] === SIZE) continue;
      const p = at(lane, heights[lane]);
      board[p] = block(c % colors);
      if (!clusters(board).length) { heights[lane]++; break; }
      board[p] = null;
    }
  }
  return board;
}

export class Game {
  constructor(seed) {
    this.board = openingBoard(new Pcg32(seed, 0));
    this.laneRandom = new Pcg32(seed, 1);
    this.grayRandom = new Pcg32(seed, 2);
    this.bagRandom = new Pcg32(seed, 3);
    this.refillRandom = new Pcg32(seed, 4);
    this.rainbowRandom = new Pcg32(seed, 5);
    this.bag = [];
    this.bagColors = 0;
    this.score = this.popped = 0;
    this.stage = stageFor(0);
    this.over = "";
    this.next = this.createBatch();
  }

  // Hamlenin olaylarını sırayla döndürür; boş liste geçersiz hamledir.
  step(dir) {
    if (this.over || !canMove(this.board, dir)) return [];
    const events = [{ type: "slide", moves: slide(this.board, dir) }];
    this.resolve(dir, false, events);

    const lanes = this.pickLanes(dir);
    if (!lanes) {
      this.over = "overflow";
      events.push({ type: "over", reason: this.over });
      return events;
    }
    const spawned = lanes.map((lane, i) => {
      const p = laneCell(dir, lane, SIZE - 1);
      this.board[p] = this.next[i];
      return { at: p, cell: this.next[i] };
    });
    events.push({ type: "spawn", cells: spawned, dir });
    const moves = slide(this.board, dir);
    if (moves.length) events.push({ type: "slide", moves });
    this.resolve(dir, true, events);
    if (this.board.every(c => !c)) this.refill(dir, events);

    if (!Object.keys(DIRS).some(d => canMove(this.board, d))) {
      this.over = "locked";
      events.push({ type: "over", reason: this.over });
      return events;
    }
    const stage = stageFor(this.popped), up = stage.number !== this.stage.number;
    this.stage = stage;
    if (up) events.push({ type: "stage", number: stage.number });
    this.next = this.createBatch();
    return events;
  }

  resolve(dir, gift, events) {
    const board = this.board, [dx, dy] = DIRS[dir];
    let waves = 0;
    for (; waves < 50;) {
      const groups = clusters(board);
      if (!groups.length) break;
      waves++;
      const unit = 10 * (gift ? 1 : waves), wave = { type: "pop", chain: waves, gift, groups: [], gray: [], blasts: [], born: [] };
      const queue = [], born = [];
      for (const group of groups) {
        const color = board[group[0]].color;
        if (group.length >= 4) {
          let anchor = group[0];
          const depth = p => (p % SIZE) * dx + Math.floor(p / SIZE) * dy;
          for (const p of group) if (board[p]?.color === color && depth(p) > depth(anchor)) anchor = p;
          born.push({ at: anchor, cell: block(color, group.length > 4 ? "bomb" : dx ? "row" : "column") });
        }
        const points = (group.length + (gift ? 0 : group.length - 3)) * unit;
        this.score += points;
        // İki kümenin paylaştığı gökkuşağı ilk kümeyle gider; ikisinde de puan getirir.
        const cells = group.filter(p => board[p]);
        this.popped += cells.length;
        for (const p of cells) { if (board[p].charge) queue.push([p, board[p].charge]); board[p] = null; }
        wave.groups.push({ cells, color, points });
      }
      for (const group of groups) for (const p of group) for (const [ox, oy] of AROUND) {
        const x = p % SIZE + ox, y = Math.floor(p / SIZE) + oy;
        if (inside(x, y) && isGray(board[at(x, y)])) { board[at(x, y)] = null; wave.gray.push(at(x, y)); }
      }
      while (queue.length) {
        const [origin, charge] = queue.shift(), cells = [];
        for (const p of blastArea(origin, charge)) {
          if (!board[p]) continue;
          if (board[p].charge) queue.push([p, board[p].charge]);
          if (!isGray(board[p])) this.popped++;
          this.score += unit;
          board[p] = null;
          cells.push(p);
        }
        wave.blasts.push({ at: origin, charge, cells, points: cells.length * unit });
      }
      for (const b of born) { board[b.at] = b.cell; wave.born.push(b); }
      events.push(wave);
      const moves = slide(board, dir);
      if (moves.length) events.push({ type: "slide", moves });
    }
    if (waves && board.every(c => !c)) { this.score += 500; events.push({ type: "clear", points: 500 }); }
  }

  // En boş şeritler önce gelir; eşitlikte tohumlu sıra korunur. Yer yoksa null.
  pickLanes(dir) {
    const order = Array.from({ length: SIZE }, (_, i) => i);
    const filled = order.map(lane => order.filter(depth => this.board[laneCell(dir, lane, depth)]).length);
    this.laneRandom.shuffle(order);
    order.sort((a, b) => filled[a] - filled[b]);
    const open = order.filter(lane => !this.board[laneCell(dir, lane, SIZE - 1)]);
    return open.length < this.next.length ? null : open.slice(0, this.next.length);
  }

  refill(dir, events) {
    const fresh = openingBoard(this.refillRandom), last = SIZE - 1, cells = [];
    fresh.forEach((cell, p) => {
      if (!cell) return;
      const x = p % SIZE, y = Math.floor(p / SIZE);
      const to = { down: at(x, y), up: at(x, last - y), left: at(y, x), right: at(last - y, x) }[dir];
      this.board[to] = cell;
      cells.push({ at: to, cell });
    });
    events.push({ type: "refill", cells });
  }

  createBatch() {
    const { batch, colors, gray, number } = this.stage;
    const grayAt = gray && this.grayRandom.int(100) < gray ? this.grayRandom.int(batch) : -1;
    const rainbowAt = number >= 4 && this.rainbowRandom.int(100) < 6 ? this.rainbowRandom.int(batch) : -1;
    return Array.from({ length: batch }, (_, i) => block(i === grayAt ? GRAY : i === rainbowAt ? RAINBOW : this.draw(colors)));
  }

  draw(colors) {
    if (!this.bag.length || this.bagColors !== colors) {
      this.bagColors = colors;
      this.bag = Array.from({ length: colors * 2 }, (_, i) => Math.floor(i / 2));
      this.bagRandom.shuffle(this.bag);
    }
    return this.bag.shift();
  }
}
