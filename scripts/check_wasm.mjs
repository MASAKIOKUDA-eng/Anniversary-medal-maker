// コミット済みの medal.wasm が、ソースから作ったものと同じ絵を描くか確かめる。
// コンパイラの配布元でバイナリは変わりうるので、ハッシュではなく出力の画素を比べる。
// あわせて、外の機能を何も受け取らないこと（imports が 0）を確かめる。
import {readFileSync} from 'node:fs';

const load = path => {
  const mod = new WebAssembly.Module(readFileSync(path));
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length) throw new Error(`${path}: imports がある ${JSON.stringify(imports)}`);
  return new WebAssembly.Instance(mod, {}).exports;
};
const [a, b] = process.argv.slice(2).map(load);
const N = 160;
const draw = (w, motif, face, seed, metal) => {
  const at = w.begin(N);
  new Uint8Array(w.memory.buffer, at, N * N).fill(255, N * 70, N * 74);
  if (!w.build(motif, face, seed)) throw new Error('build');
  return Buffer.from(new Uint8Array(w.memory.buffer, w.shade(metal, -0.5, 0.6), N * N * 4));
};
let n = 0;
for (let motif = 0; motif < 8; motif++) {
  for (const face of [0, 1]) {
    for (const seed of [0, 3, 0xbeef1234, 0xffffffff]) {
      if (!draw(a, motif, face, seed, motif % 3).equals(draw(b, motif, face, seed, motif % 3))) {
        throw new Error(`絵が違う: motif=${motif} face=${face} seed=${seed}。./build.sh を実行して medal.wasm をコミットする`);
      }
      n++;
    }
  }
}
console.log(`OK: ${n} 枚が一致`);
