//! ブラウザとの境界。番号と大きさを確かめて `medal-core` を呼ぶだけの層。
//!
//! 生のポインタは渡すだけで、Rust 側では読み書きしない。`unsafe` は
//! 関数名を公開する属性にしか使わない。

use medal_core::{Face, Medal, Metal, Motif};
use std::cell::RefCell;

thread_local! {
    static MEDAL: RefCell<Medal> = RefCell::default();
}

/// 大きさを決め、文字の型を書き込む場所を返す。範囲外なら null。
#[unsafe(no_mangle)]
pub extern "C" fn begin(size: u32) -> *mut u8 {
    MEDAL.with_borrow_mut(|m| match m.resize(size as usize) {
        Ok(()) => m.mask_mut().as_mut_ptr(),
        Err(_) => std::ptr::null_mut(),
    })
}

/// 図柄と型から形を作る。失敗したら 0。
#[unsafe(no_mangle)]
pub extern "C" fn build(motif: u32, face: u32, seed: u32) -> u32 {
    let (Some(motif), Some(face)) = (Motif::from_index(motif), Face::from_index(face)) else {
        return 0;
    };
    MEDAL.with_borrow_mut(|m| u32::from(m.build(motif, face, seed).is_ok()))
}

/// 光を当て、RGBA の場所を返す。失敗したら null。
#[unsafe(no_mangle)]
pub extern "C" fn shade(metal: u32, lx: f32, ly: f32) -> *const u8 {
    let Some(metal) = Metal::from_index(metal) else {
        return std::ptr::null();
    };
    MEDAL.with_borrow_mut(|m| match m.shade(metal, lx, ly) {
        Ok(()) => m.rgba().as_ptr(),
        Err(_) => std::ptr::null(),
    })
}
