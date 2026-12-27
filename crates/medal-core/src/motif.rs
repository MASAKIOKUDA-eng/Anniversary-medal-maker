//! 図柄。どれも種（seed）から形を決め、半径 1 の円の中の高さを返す。

use std::f32::consts::{PI, TAU};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Motif {
    Mountain,
    Blossom,
    Waves,
    Star,
    City,
    Laurel,
    Fireworks,
    Rosette,
}

const ALL: [Motif; 8] = [
    Motif::Mountain,
    Motif::Blossom,
    Motif::Waves,
    Motif::Star,
    Motif::City,
    Motif::Laurel,
    Motif::Fireworks,
    Motif::Rosette,
];
pub const MOTIF_COUNT: u32 = ALL.len() as u32;

impl Motif {
    pub fn from_index(i: u32) -> Option<Self> {
        ALL.get(i as usize).copied()
    }
}

pub fn smooth(a: f32, b: f32, x: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// 符号つき距離から、縁が丸い盛り上がりを作る。`w` は丸みの幅。
pub fn dome(sd: f32, w: f32) -> f32 {
    let t = 1.0 - (-sd / w).clamp(0.0, 1.0);
    (1.0 - t * t).sqrt()
}

/// 画面の升目。1 升の大きさと、図柄の倍率。
const COLS: usize = 64;
const ROWS: usize = 50;
const CELL: f32 = 0.0165;
const ZOOM: f32 = 0.44;

struct Rng(u32);

impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9E37_79B9);
        let mut z = self.0;
        z = (z ^ (z >> 16)).wrapping_mul(0x21F0_AAAD);
        z = (z ^ (z >> 15)).wrapping_mul(0x735A_2D97);
        ((z ^ (z >> 15)) >> 8) as f32 / 16_777_216.0
    }
    fn range(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.next()
    }
    fn pick(&mut self, a: u32, b: u32) -> f32 {
        (a + (self.next() * (b - a + 1) as f32) as u32).min(b) as f32
    }
}

/// 種から決まった図柄 1 つ分の形。
pub struct Art {
    motif: Motif,
    /// 縁に刻む 32 ビットの符号。種そのもの。
    code: u32,
    /// 図柄を画面の升目ごとにならした高さ。
    cells: Vec<f32>,
    /// 図柄ごとの寸法。
    p: [f32; 8],
    /// 小さな部品（中心 x, y, 大きさ, 角度・本数）。
    bits: Vec<[f32; 4]>,
}

impl Art {
    pub fn new(motif: Motif, seed: u32) -> Self {
        let mut g = Rng(seed ^ (motif as u32).wrapping_mul(0x5851_F42D));
        let p = std::array::from_fn(|_| g.next());
        let mut bits = Vec::new();
        match motif {
            Motif::Star | Motif::Waves => {
                let low = if motif == Motif::Waves { 0.25 } else { -0.8 };
                for _ in 0..12 {
                    bits.push([
                        g.range(-0.85, 0.85),
                        g.range(low, 0.85),
                        g.range(0.035, 0.085),
                        g.range(0.0, TAU),
                    ]);
                }
            }
            Motif::City => {
                let mut x = -1.0;
                while x < 1.0 {
                    let w = g.range(0.08, 0.15);
                    let mid: f32 = 1.0 - (x + w) * (x + w);
                    bits.push([x + w, g.range(-0.3, 0.0) + 0.38 * mid, w, g.pick(0, 2)]);
                    x += 2.0 * w + 0.015;
                }
            }
            Motif::Laurel => {
                let k = g.pick(8, 11);
                for i in 0..k as u32 {
                    let a = -PI / 2.0 + 0.22 + i as f32 / (k - 1.0) * 2.25;
                    let size = 0.2 - 0.05 * i as f32 / k;
                    for lean in [0.55, -0.6] {
                        let r = 0.74 - 0.09 * lean;
                        bits.push([r * a.cos(), r * a.sin(), size, a + PI / 2.0 - lean]);
                    }
                }
            }
            Motif::Fireworks => {
                let a = g.range(0.0, TAU);
                bits.push([0.0, 0.26, 0.6, g.pick(11, 14)]);
                for i in 0..3 {
                    let t = a + i as f32 * TAU / 3.0;
                    bits.push([
                        0.86 * t.cos(),
                        0.3 * t.sin() + 0.1,
                        g.range(0.24, 0.36),
                        g.pick(6, 8),
                    ]);
                }
            }
            _ => {}
        }
        let mut art = Self {
            motif,
            code: seed,
            cells: Vec::new(),
            p,
            bits,
        };
        art.cells = art.raster();
        art
    }

    /// 図柄を COLS × ROWS の升目に落とす。1 升を 9 点の平均にして、細い線を残す。
    fn raster(&self) -> Vec<f32> {
        let mut out = Vec::with_capacity(COLS * ROWS);
        for row in 0..ROWS {
            for col in 0..COLS {
                let mut sum = 0.0;
                for k in 0..9 {
                    let x = col as f32 + (k % 3) as f32 / 3.0 + 1.0 / 6.0 - COLS as f32 / 2.0;
                    let y = row as f32 + (k / 3) as f32 / 3.0 + 1.0 / 6.0 - ROWS as f32 / 2.0;
                    sum += self.height(x * CELL / ZOOM, y * CELL / ZOOM);
                }
                // 端末らしく、高さも段階に丸める
                out.push((sum / 9.0 * 12.0).round() / 12.0);
            }
        }
        out
    }

    /// 画面の中のドット。`x`, `y` は画面の中心からの位置。
    pub fn dots(&self, x: f32, y: f32) -> f32 {
        let (cx, cy) = (x / CELL + COLS as f32 / 2.0, y / CELL + ROWS as f32 / 2.0);
        if cx < 0.0 || cy < 0.0 || cx >= COLS as f32 || cy >= ROWS as f32 {
            return 0.0;
        }
        let h = self.cells[cy as usize * COLS + cx as usize];
        let edge = (cx.fract() - 0.5).abs().max((cy.fract() - 0.5).abs());
        // 升目のすき間を溝にする
        h * 1.7 - 0.12 * smooth(0.36, 0.48, edge) * smooth(0.0, 0.1, h)
    }

    /// 縁の紙テープ風の符号。1 は長い棒、0 は小さな点。32 ビットを 3 周くり返す。
    pub fn tape(&self, u: f32, v: f32, mid: f32) -> f32 {
        let (r, a) = (u.hypot(v), PI / 2.0 - v.atan2(u));
        let k = 96.0;
        let at = (a / (TAU / k)).round().rem_euclid(k) as u32 % 32;
        let t = fold(a, k) * mid;
        let long = if self.code >> at & 1 == 1 { 0.017 } else { 0.0 };
        let d = t.hypot(((r - mid).abs() - long).max(0.0));
        0.6 * dome(d - 0.011, 0.011)
    }

    pub fn height(&self, x: f32, y: f32) -> f32 {
        match self.motif {
            Motif::Mountain => self.mountain(x, y),
            Motif::Blossom => self.blossom(x, y),
            Motif::Waves => self.waves(x, y),
            Motif::Star => self.star(x, y),
            Motif::City => self.city(x, y),
            Motif::Laurel => self.laurel(x, y),
            Motif::Fireworks => self.fireworks(x, y),
            Motif::Rosette => self.rosette(x, y),
        }
    }

    fn mountain(&self, x: f32, y: f32) -> f32 {
        let p = &self.p;
        // 手前の波
        let sea = -0.46 - 0.05 * p[0];
        if y < sea + 0.02 * (x * 14.0 + p[1] * TAU).sin() {
            let row = ((sea - y) / 0.13).floor();
            let t = (x * 11.0 + row * 1.7 + p[1] * TAU).sin();
            let line = ((sea - y) / 0.13 - row - 0.5 - 0.22 * t).abs();
            return 0.16 + 0.4 * dome(line - 0.2, 0.2);
        }
        // 山
        let px = (p[2] - 0.5) * 0.4;
        let wide = 0.36 + 0.12 * p[3];
        let d = (x - px) / wide;
        let bell = -0.62 + 1.12 / (1.0 + d * d);
        let peak = 0.34 + 0.02 * ((x - px) * 40.0).sin();
        let top = bell.min(peak);
        if y < top {
            let body = 0.42 + 0.22 * dome(y - top, 0.1);
            let fold = 0.06 * (d * 9.0 + 3.0 * y + p[4] * 6.0).sin() * smooth(top, top - 0.2, y);
            let teeth = 0.08 * tri(x * (4.0 + 2.0 * p[5]) + p[6]) + 0.05 * tri(x * 11.0 + p[4]);
            let snow = 0.24 * smooth(-0.01, 0.01, y - (0.06 + teeth));
            return body + fold + snow;
        }
        // 日の出
        let (sx, sy, sr) = (px * -1.4, 0.36, 0.34 + 0.08 * p[7]);
        let (dx, dy) = (x - sx, y - sy);
        let r = dx.hypot(dy);
        let rays = 12.0 + (p[5] * 5.0).floor() * 2.0;
        let beam =
            smooth(-0.15, 0.15, (dy.atan2(dx) * rays).cos()) * smooth(sr + 0.05, sr + 0.08, r);
        0.5 * dome(r - sr, 0.09) + 0.17 * beam
    }

    fn blossom(&self, x: f32, y: f32) -> f32 {
        let p = &self.p;
        let (r, a) = (x.hypot(y), y.atan2(x) - PI / 2.0 + (p[0] - 0.5) * 0.5);
        let size = 0.84 + 0.06 * p[1];
        let t = fold(a, 5.0);
        let (u, v) = (r * t.cos(), (r * t.sin()).abs());
        let s = (u / size).clamp(0.0, 1.0);
        let half = (0.31 + 0.04 * p[2]) * (PI * s.powf(1.25)).sin().max(0.0).powf(0.62);
        let notch = (0.13 + 0.08 * p[3]) * (1.0 - v / 0.12).max(0.0);
        let sd = (v - half).max(u - size + notch) + 0.02;
        let vein = 0.08 * smooth(0.012, 0.0, (v - 0.09 * s).abs()) * smooth(0.3, 0.5, s);
        let petal = if sd < 0.0 {
            0.18 + 0.34 * dome(sd, 0.13) + 0.16 * s - vein
        } else {
            0.0
        };
        // しべ
        let n = 5.0 + (p[4] * 2.0).floor() * 5.0;
        let f = fold(a, n);
        let long = if (a / (TAU / n)).round() as i32 % 2 == 0 {
            0.3
        } else {
            0.24
        };
        let (fu, fv) = (r * f.cos(), (r * f.sin()).abs());
        let stalk = dome((fv - 0.022).max(fu - long), 0.02);
        let tip = dome((fu - long).hypot(fv) - 0.05, 0.04);
        let heart = dome(r - 0.09, 0.06);
        petal + 0.5 * stalk.max(tip).max(heart)
    }

    fn waves(&self, x: f32, y: f32) -> f32 {
        let p = &self.p;
        let s = 0.36 + 0.1 * p[0];
        let horizon = 0.1 + 0.1 * p[1];
        // 下の段の円ほど手前にある
        let gap = s * 0.5;
        let first = ((y + 1.2 - s) / gap).floor().max(0.0) as i32;
        for j in first..first + 5 {
            let cy = -1.2 + j as f32 * gap;
            if cy + s > horizon + 0.06 {
                break;
            }
            let shift = if j % 2 == 0 { 0.0 } else { s };
            let cx = ((x - shift) / (2.0 * s)).round() * 2.0 * s + shift;
            let d = (x - cx).hypot(y - cy);
            if d < s {
                let t = d / s * 2.5;
                return 0.14 + 0.42 * dome((t.fract() - 0.55).abs() - 0.33, 0.3);
            }
        }
        // 月と星、流れる雲
        let mx = (p[2] - 0.5) * 0.8;
        let r = (x - mx).hypot(y - 0.42);
        let moon = 0.5 * dome(r - 0.27, 0.1);
        let cut = p[3] > 0.5;
        let crescent = if cut {
            smooth(-0.01, 0.01, (x - mx - 0.12).hypot(y - 0.48) - 0.22)
        } else {
            1.0
        };
        let halo = 0.12 * dome((r - 0.34).abs() - 0.008, 0.008);
        let clear = smooth(0.36, 0.4, r);
        moon * crescent + halo + clear * self.sparkles(x, y, 9)
    }

    /// 四方に光る小さな星。
    fn sparkles(&self, x: f32, y: f32, take: usize) -> f32 {
        self.bits.iter().take(take).fold(0.0, |m, b| {
            let (dx, dy) = ((x - b[0]).abs(), (y - b[1]).abs());
            let sd = dx.sqrt() + dy.sqrt() - b[2].sqrt();
            m.max(0.42 * dome(sd, 0.12))
        })
    }

    fn star(&self, x: f32, y: f32) -> f32 {
        let p = &self.p;
        let (cx, cy, size) = (0.12 - 0.24 * p[0], 0.08, 0.56 + 0.08 * p[1]);
        let turn = (p[2] - 0.5) * 0.5;
        let main = facet_star(x - cx, y - cy, size, turn);
        if main > 0.0 {
            return 0.22 + 0.6 * main;
        }
        // 尾: 星から外へ伸びる 5 本の筋
        let a = -2.35 + 0.9 * p[3];
        let (c, s) = (a.cos(), a.sin());
        let (u, v) = ((x - cx) * c + (y - cy) * s, (y - cy) * c - (x - cx) * s);
        let mut h: f32 = 0.0;
        for i in 0..5 {
            let k = i as f32 - 2.0;
            let off = k * 0.13 + 0.05 * (u * 4.0 + p[4] * TAU).sin();
            let w = 0.034 * smooth(1.45 - 0.12 * k.abs(), 0.3, u);
            if u > 0.0 && w > 0.001 {
                h = h.max(0.34 * dome((v - off).abs() - w, w));
            }
        }
        // 軌道
        let e = x.hypot((y + 0.1) * 1.1);
        for r in [0.78, 0.86] {
            h = h.max(0.16 * dome((e - r).abs() - 0.007, 0.007));
        }
        h.max(self.sparkles(x, y, 12))
    }

    fn city(&self, x: f32, y: f32) -> f32 {
        let p = &self.p;
        let shore = -0.52;
        if y < shore {
            // 水面に映る光
            let row = ((shore - y) / 0.075).floor();
            let line = ((shore - y) / 0.075 - row - 0.5).abs();
            let gap = (x * (5.0 + 3.0 * p[0]) + row * 2.3 + p[1] * 6.0).sin();
            return 0.08 + 0.3 * dome(line - 0.24, 0.2) * smooth(-0.5, -0.2, gap);
        }
        // 塔
        let tx = (p[2] - 0.5) * 0.7;
        let top = 0.72 + 0.1 * p[3];
        let t = ((y - shore) / (top - shore)).clamp(0.0, 1.0);
        let half = 0.012 + 0.15 * (1.0 - t).powi(3);
        let d = (x - tx).abs();
        if y < top && d < half {
            let lattice = tri((y - shore) * 9.0 + d * 5.0).abs();
            return 0.55 + 0.25 * dome(d - half, 0.02) + 0.12 * lattice;
        }
        let deck = (d - 0.075).max((y - 0.12).abs() - 0.04);
        if deck < 0.0 {
            return 0.55 + 0.35 * dome(deck, 0.03);
        }
        // ビル
        for (i, b) in self.bits.iter().enumerate() {
            let dx = (x - b[0]).abs();
            let roof = match b[3] as u32 {
                1 => b[1] + 0.09 * (1.0 - dx / b[2]),
                2 if dx < b[2] * 0.5 => b[1] + 0.07,
                _ => b[1],
            };
            if dx < b[2] && y < roof {
                let wall =
                    0.3 + 0.12 * (i % 2) as f32 + 0.1 * dome((dx - b[2]).max(y - roof), 0.015);
                let (wx, wy) = (
                    ((x - b[0]) / 0.052 + 0.5).rem_euclid(1.0),
                    (y / 0.07).rem_euclid(1.0),
                );
                let window = (0.25..0.75).contains(&wx) && (0.25..0.7).contains(&wy);
                let inside = dx < b[2] - 0.025 && y < b[1] - 0.04 && y > shore + 0.05;
                return wall - if window && inside { 0.22 } else { 0.0 };
            }
        }
        // 月と空の筋
        let mx = if tx > 0.0 { -0.38 } else { 0.38 };
        let r = (x - mx).hypot(y - 0.56);
        let sky = 0.09 * dome((tri(y * 9.0 + 0.1 * (x * 5.0).sin())).abs() - 0.18, 0.18);
        0.5 * dome(r - 0.17, 0.08) + sky * smooth(0.2, 0.23, r)
    }

    fn laurel(&self, x: f32, y: f32) -> f32 {
        let p = &self.p;
        let ax = x.abs();
        let mut h: f32 = 0.0;
        for b in &self.bits {
            let (dx, dy) = (ax - b[0], y - b[1]);
            let (c, s) = (b[3].cos(), b[3].sin());
            let (u, v) = (dx * c + dy * s, (dy * c - dx * s).abs());
            let t = u / b[2];
            if t.abs() < 1.0 {
                let w = b[2] * 0.4 * (1.0 - t * t);
                let leaf = 0.5 * dome(v - w, 0.05) - 0.12 * smooth(0.01, 0.0, v);
                h = h.max(leaf);
            }
        }
        let r = ax.hypot(y);
        let a = y.atan2(ax);
        if a < 1.0 {
            h = h.max(0.3 * dome((r - 0.74).abs() - 0.014, 0.014));
        }
        // リボンの結び目
        h = h.max(0.55 * dome(ax.hypot(y + 0.76) - 0.075, 0.05));
        // 中央の星と光
        let turn = 0.0;
        let star = facet_star(x, y, 0.4 + 0.08 * p[0], turn);
        if star > 0.0 {
            return 0.25 + 0.6 * star;
        }
        let k = 20.0 + (p[1] * 4.0).floor() * 10.0;
        let beams = 0.14 * smooth(-0.1, 0.1, (y.atan2(x) * k).cos()) * smooth(0.55, 0.5, r);
        h.max(beams)
    }

    fn fireworks(&self, x: f32, y: f32) -> f32 {
        let mut h: f32 = 0.0;
        for b in &self.bits {
            let (dx, dy) = (x - b[0], y - b[1]);
            let (r, a) = (dx.hypot(dy), dy.atan2(dx) + b[2] * 9.0);
            if r > b[2] * 1.15 {
                continue;
            }
            let (from, to) = (0.3, 0.9);
            let f = fold(a, b[3]);
            let (u, v) = (r * f.cos() / b[2], (r * f.sin()).abs());
            let w = 0.016 + 0.02 * smooth(from, to, u);
            h = h.max(0.42 * dome((v - w).max((from - u).max(u - to) * b[2]), w));
            h = h.max(0.55 * dome(((u - to) * b[2]).hypot(v) - 0.05, 0.04));
            h = h.max(0.5 * dome(r - b[2] * 0.14, 0.04));
        }
        // 川面
        let bank = -0.66 - 0.05 * self.p[0];
        if y < bank {
            let t = ((bank - y) / 0.08 + 0.2 * (x * 9.0 + self.p[1] * TAU).sin()).fract();
            return 0.12 + 0.34 * dome((t - 0.5).abs() - 0.26, 0.22);
        }
        h
    }

    fn rosette(&self, x: f32, y: f32) -> f32 {
        let p = &self.p;
        let (r, a) = (x.hypot(y), y.atan2(x));
        let k = 5.0 + (p[0] * 4.0).floor();
        let mut h: f32 = 0.0;
        for i in 0..2 {
            let phase = i as f32 * PI;
            let mid = 0.68 + 0.17 * (a * k + phase).cos();
            h = h.max(0.42 * dome((r - mid).abs() - 0.036, 0.034));
        }
        let mid = 0.42 + 0.03 * (a * k * 2.0).cos();
        h = h.max(0.35 * dome((r - mid).abs() - 0.024, 0.022));
        h = h.max(0.35 * dome((r - 0.92).abs() - 0.024, 0.022));
        // 中央の宝石: 花びら状の面
        let f = fold(a, k);
        let size = 0.34;
        let edge = r * f.cos() / size;
        if edge < 1.0 {
            let facets = (1.0 - edge) * 0.9;
            let crease = 0.12 * (fold(a, k * 2.0) * k).abs();
            return 0.12 + facets.min(0.5) + crease * smooth(0.45, 0.6, edge);
        }
        h
    }
}

/// 角度を `k` 等分した中の、中心からのずれ。
fn fold(a: f32, k: f32) -> f32 {
    let w = TAU / k;
    a - (a / w).round() * w
}

/// -1..1 の三角波。
fn tri(x: f32) -> f32 {
    4.0 * (x - (x + 0.5).floor()).abs() - 1.0
}

/// 面取りした五角星。外は 0、中心は 1。
fn facet_star(x: f32, y: f32, size: f32, turn: f32) -> f32 {
    let r = x.hypot(y);
    let t = fold(y.atan2(x) - PI / 2.0 - turn, 5.0).abs();
    // 外の角 (size, 0度) と内の角 (0.45 size, 36度) を結ぶ線からの距離
    let (ix, iy) = (
        0.45 * size * (PI / 5.0).cos(),
        0.45 * size * (PI / 5.0).sin(),
    );
    let (nx, ny) = (iy, size - ix);
    let l = nx.hypot(ny);
    let line = size * nx / l;
    let d = (r * t.cos() * nx + r * t.sin() * ny) / l;
    (1.0 - d / line).max(0.0)
}
