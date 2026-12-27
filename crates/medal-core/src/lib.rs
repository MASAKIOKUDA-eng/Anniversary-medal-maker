//! 記念メダルの描画エンジン。
//!
//! 図柄を種（seed）から作り、文字の型（マスク）を重ねて高さマップにし、
//! 金属の陰影をつけて RGBA にする。外部クレートも `unsafe` も使わない。
#![forbid(unsafe_code)]

mod motif;

use motif::{Art, dome, smooth};
pub use motif::{MOTIF_COUNT, Motif};

/// 1 辺の画素数の下限と上限。上限はメモリの使いすぎを防ぐためのもの。
pub const MIN_SIZE: usize = 64;
pub const MAX_SIZE: usize = 1024;

/// 描く面。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Face {
    Front,
    Back,
}

impl Face {
    pub fn from_index(i: u32) -> Option<Self> {
        [Self::Front, Self::Back].get(i as usize).copied()
    }
}

/// メダルの素材。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Metal {
    Gold,
    Silver,
    Bronze,
}

impl Metal {
    pub fn from_index(i: u32) -> Option<Self> {
        [Self::Gold, Self::Silver, Self::Bronze]
            .get(i as usize)
            .copied()
    }

    /// 影から光までの 4 色。
    fn ramp(self) -> [[f32; 3]; 4] {
        match self {
            Self::Gold => [
                [58., 30., 6.],
                [176., 112., 22.],
                [240., 190., 74.],
                [255., 246., 204.],
            ],
            Self::Silver => [
                [30., 34., 42.],
                [116., 124., 136.],
                [200., 206., 214.],
                [255., 255., 255.],
            ],
            Self::Bronze => [
                [40., 16., 10.],
                [136., 70., 38.],
                [214., 136., 88.],
                [255., 228., 200.],
            ],
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    /// 大きさが `MIN_SIZE..=MAX_SIZE` の外。
    Size,
    /// `resize` の前に描こうとした。
    Empty,
}

/// 1 枚のメダル。バッファを使い回すので、作り直しても確保し直さない。
#[derive(Default)]
pub struct Medal {
    n: usize,
    key: Option<(Motif, Face, u32)>,
    base: Vec<f32>,
    mask: Vec<u8>,
    height: Vec<f32>,
    low: Vec<f32>,
    tmp: Vec<f32>,
    rgba: Vec<u8>,
}

impl Medal {
    /// 大きさを決める。型は空になる。
    pub fn resize(&mut self, n: usize) -> Result<(), Error> {
        if !(MIN_SIZE..=MAX_SIZE).contains(&n) {
            return Err(Error::Size);
        }
        let len = n * n;
        if n != self.n {
            self.key = None;
        }
        self.n = n;
        self.mask.clear();
        self.mask.resize(len, 0);
        for v in [
            &mut self.base,
            &mut self.height,
            &mut self.low,
            &mut self.tmp,
        ] {
            v.resize(len, 0.0);
        }
        self.rgba.resize(len * 4, 0);
        Ok(())
    }

    /// 文字の型。0 が地、255 が文字。
    pub fn mask_mut(&mut self) -> &mut [u8] {
        &mut self.mask
    }

    pub fn rgba(&self) -> &[u8] {
        &self.rgba
    }

    /// 図柄と文字から高さマップを作る。
    pub fn build(&mut self, motif: Motif, face: Face, seed: u32) -> Result<(), Error> {
        let n = self.n;
        if n == 0 {
            return Err(Error::Empty);
        }
        if self.key != Some((motif, face, seed)) {
            let art = Art::new(motif, seed);
            for y in 0..n {
                for x in 0..n {
                    let (u, v) = unit(x, y, n);
                    self.base[y * n + x] = relief(&art, face, u, v);
                }
            }
            self.key = Some((motif, face, seed));
        }
        // 表は浮き出し、裏は打ち込み。
        let depth = if face == Face::Back { -0.62 } else { 0.6 };
        for ((h, b), m) in self.height.iter_mut().zip(&self.base).zip(&self.mask) {
            *h = b + depth * f32::from(*m) / 255.0;
        }
        let soft = (n / 420).max(1);
        blur(&mut self.height, &mut self.tmp, n, soft);
        self.low.copy_from_slice(&self.height);
        blur(&mut self.low, &mut self.tmp, n, (n / 56).max(1));
        Ok(())
    }

    /// 光を当てて RGBA にする。`lx`, `ly` は -1..1 で、右上が正。
    pub fn shade(&mut self, metal: Metal, lx: f32, ly: f32) -> Result<(), Error> {
        let n = self.n;
        if n == 0 {
            return Err(Error::Empty);
        }
        let clean = |v: f32| {
            if v.is_finite() {
                v.clamp(-1.0, 1.0)
            } else {
                0.0
            }
        };
        let light = normalize([clean(lx), clean(ly), 0.85]);
        let half = normalize([light[0], light[1], light[2] + 1.0]);
        let ramp = metal.ramp();
        let slope = 0.055 * n as f32 / 4.0;
        for y in 0..n {
            for x in 0..n {
                let i = y * n + x;
                let (u, v) = unit(x, y, n);
                let alpha = ((0.975 - u.hypot(v)) * n as f32 * 0.5 + 0.5).clamp(0.0, 1.0);
                let px = &mut self.rgba[i * 4..i * 4 + 4];
                if alpha == 0.0 {
                    px.fill(0);
                    continue;
                }
                let h = |x: usize, y: usize| self.height[y * n + x];
                let dx = h((x + 1).min(n - 1), y) - h(x.saturating_sub(1), y);
                let dy = h(x, y.saturating_sub(1)) - h(x, (y + 1).min(n - 1));
                // わずかに膨らんだ円盤として扱い、平らな地にも光のむらを出す。
                let nm = normalize([u * 0.2 - dx * slope, v * 0.2 - dy * slope, 1.0]);
                let diffuse = dot(nm, light).max(0.0);
                let gloss = dot(nm, half).max(0.0).powi(48);
                let sheen = 0.5 + 0.5 * (nm[0] * light[0] * 5.0 + nm[1] * light[1] * 5.0).sin();
                let rise = self.height[i] - self.low[i];
                let patina = smooth(-0.22, 0.16, rise);
                let grain = (hash(i as u32) - 0.5) * 0.022;
                let tone = (0.08 + 0.62 * diffuse + 0.2 * sheen) * (0.42 + 0.58 * patina)
                    + 0.42 * gloss
                    + grain;
                let c = pick(&ramp, tone);
                for (p, c) in px.iter_mut().zip(c) {
                    *p = c.clamp(0.0, 255.0) as u8;
                }
                px[3] = (alpha * 255.0) as u8;
            }
        }
        Ok(())
    }
}

/// 画素を、中心が原点で上が正の座標に直す。
fn unit(x: usize, y: usize, n: usize) -> (f32, f32) {
    let f = |i: usize| (i as f32 + 0.5) / n as f32 * 2.0 - 1.0;
    (f(x), -f(y))
}

/// 角の丸い四角の符号つき距離。
fn screen(u: f32, v: f32, half: (f32, f32), round: f32) -> f32 {
    let (dx, dy) = (u.abs() - half.0 + round, v.abs() - half.1 + round);
    dx.max(0.0).hypot(dy.max(0.0)) + dx.max(dy).min(0.0) - round
}

/// 横の細い罫線。
fn rule(u: f32, v: f32, half: f32) -> f32 {
    0.4 * dome((v.abs() - 0.007).max(u.abs() - half), 0.007)
}

/// 文字を除いた地の高さ。
fn relief(art: &Art, face: Face, u: f32, v: f32) -> f32 {
    let r = u.hypot(v);
    let rim = 0.9 * smooth(0.905, 0.925, r) * smooth(0.985, 0.955, r);
    let edge = rim + art.tape(u, v, 0.862);
    match face {
        Face::Front => {
            // 端末の画面に、図柄をドットで浮き出させる
            let y = v - 0.08;
            let sd = screen(u, y, (0.57, 0.45), 0.12);
            if sd < -0.045 {
                return -0.16 + art.dots(u, y);
            }
            let bezel = 0.62 * dome(sd, 0.03) * smooth(-0.045, -0.03, sd);
            edge + bezel + keyboard(u, v + 0.49)
        }
        Face::Back => {
            // 上下に罫線のあるオンライン画面。文字は型から打ち込む
            let sd = screen(u, v, (0.7, 0.51), 0.12);
            let frame = 0.55 * dome(sd.abs() - 0.016, 0.016);
            let lines = rule(u, v - 0.3, 0.61) + rule(u, v + 0.33, 0.61);
            edge + frame + lines
        }
    }
}

/// 画面の下の 3 段のキー。
fn keyboard(u: f32, v: f32) -> f32 {
    let (w, h) = (0.058, 0.05);
    let row = (v / h).round();
    if row.abs() > 1.0 {
        return 0.0;
    }
    let y = v - row * h;
    // いちばん下は長いキー 1 つ
    if row < 0.0 {
        return 0.45 * dome(screen(u, y, (0.17, 0.018), 0.008), 0.012);
    }
    let shift = if row > 0.0 { 0.0 } else { 0.5 };
    let col = (u / w - shift).round() + shift;
    if col.abs() > 5.0 {
        return 0.0;
    }
    0.45 * dome(screen(u - col * w, y, (0.022, 0.018), 0.008), 0.012)
}

fn pick(ramp: &[[f32; 3]; 4], t: f32) -> [f32; 3] {
    let t = t.clamp(0.0, 1.0) * 3.0;
    let i = (t as usize).min(2);
    let f = t - i as f32;
    std::array::from_fn(|k| ramp[i][k] + (ramp[i + 1][k] - ramp[i][k]) * f)
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn normalize(a: [f32; 3]) -> [f32; 3] {
    let l = dot(a, a).sqrt();
    a.map(|v| v / l)
}

fn hash(i: u32) -> f32 {
    let mut x = i.wrapping_mul(0x9E37_79B9);
    x ^= x >> 15;
    x = x.wrapping_mul(0x85EB_CA6B);
    x ^= x >> 13;
    (x >> 8) as f32 / 16_777_216.0
}

/// 箱形のぼかし（縦横に 1 回ずつ）。
fn blur(a: &mut [f32], tmp: &mut [f32], n: usize, r: usize) {
    let w = 1.0 / (2 * r + 1) as f32;
    let line = |src: &[f32], dst: &mut [f32], start: usize, step: usize| {
        let at = |i: usize| src[start + i.min(n - 1) * step];
        let mut sum = at(0) * (r + 1) as f32;
        for i in 1..=r {
            sum += at(i);
        }
        for i in 0..n {
            dst[start + i * step] = sum * w;
            sum += at(i + r + 1) - at(i.saturating_sub(r));
        }
    };
    for y in 0..n {
        line(a, tmp, y * n, 1);
    }
    for x in 0..n {
        line(tmp, a, x, n);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draw(motif: u32, face: Face, seed: u32, mark: bool) -> Vec<u8> {
        let mut m = Medal::default();
        m.resize(96).unwrap();
        if mark {
            m.mask_mut()[48 * 96 + 30..48 * 96 + 60].fill(255);
        }
        m.build(Motif::from_index(motif).unwrap(), face, seed)
            .unwrap();
        m.shade(Metal::Gold, -0.5, 0.6).unwrap();
        m.rgba().to_vec()
    }

    #[test]
    fn fr1_same_seed_same_medal_and_new_seed_changes_it() {
        for i in 0..MOTIF_COUNT {
            let a = draw(i, Face::Front, 7, false);
            assert_eq!(a, draw(i, Face::Front, 7, false));
            assert_ne!(a, draw(i, Face::Front, 8, false), "motif {i}");
        }
    }

    #[test]
    fn fr1_every_motif_is_finite_and_bounded() {
        for i in 0..MOTIF_COUNT {
            for seed in [0, 1, 99, u32::MAX] {
                let art = Art::new(Motif::from_index(i).unwrap(), seed);
                for y in -30..=30 {
                    for x in -30..=30 {
                        let h = art.height(x as f32 / 30.0, y as f32 / 30.0);
                        assert!((-0.5..=2.0).contains(&h), "motif {i} seed {seed}: {h}");
                    }
                }
            }
        }
    }

    #[test]
    fn fr7_edge_code_differs_by_seed_even_on_the_back() {
        assert_ne!(
            draw(0, Face::Back, 0, false),
            draw(0, Face::Back, 0xffff, false)
        );
    }

    #[test]
    fn fr2_text_changes_both_faces() {
        for f in [Face::Front, Face::Back] {
            assert_ne!(draw(0, f, 1, false), draw(0, f, 1, true));
        }
    }

    #[test]
    fn fr3_metal_and_light_change_the_look() {
        let mut m = Medal::default();
        m.resize(96).unwrap();
        m.build(Motif::from_index(0).unwrap(), Face::Front, 1)
            .unwrap();
        let mut look = |metal, x| {
            m.shade(metal, x, 0.5).unwrap();
            m.rgba().to_vec()
        };
        let a = look(Metal::Gold, -0.5);
        assert_ne!(a, look(Metal::Silver, -0.5));
        assert_ne!(a, look(Metal::Gold, 0.5));
        assert_eq!(a[3], 0, "角は透明");
    }

    #[test]
    fn nfr4_out_of_range_input_is_refused() {
        let mut m = Medal::default();
        assert_eq!(m.shade(Metal::Gold, 0.0, 0.0), Err(Error::Empty));
        for n in [0, MIN_SIZE - 1, MAX_SIZE + 1, usize::MAX] {
            assert_eq!(m.resize(n), Err(Error::Size));
        }
        assert!(Motif::from_index(MOTIF_COUNT).is_none());
        assert!(Metal::from_index(3).is_none());
        assert!(Face::from_index(2).is_none());
    }

    #[test]
    fn nfr4_broken_light_does_not_break_the_picture() {
        let mut m = Medal::default();
        m.resize(64).unwrap();
        m.build(Motif::from_index(1).unwrap(), Face::Back, 1)
            .unwrap();
        m.shade(Metal::Gold, 0.0, 0.0).unwrap();
        let a = m.rgba().to_vec();
        m.shade(Metal::Gold, f32::NAN, f32::INFINITY).unwrap();
        assert_eq!(a, m.rgba());
    }
}
