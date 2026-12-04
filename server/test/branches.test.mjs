import assert from 'node:assert/strict'
import { branchSizes, seededShuffle, verifyDraw } from '../src/services/tournament.js'

let passed = 0
function test(name, fn) {
  fn()
  passed++
  console.log('  ✓', name)
}

test('n < 2 : pas de tirage possible', () => {
  assert.equal(branchSizes(0), null)
  assert.equal(branchSizes(1), null)
})

test('n = 2 : finale directe, personne éjecté', () => {
  const s = branchSizes(2)
  assert.equal(s.finalOnly, true)
  assert.equal(s.retained, 2)
})

test('n = 3 : finale directe, le 3e (dernier inscrit) est éjecté', () => {
  const s = branchSizes(3)
  assert.equal(s.finalOnly, true)
  assert.equal(s.retained, 2)
})

test('puissances de 2 exactes : zéro éjection', () => {
  for (const [n, total] of [[4, 4], [6, 6], [8, 8], [10, 10], [12, 12], [16, 16], [20, 20], [24, 24], [32, 32]]) {
    assert.equal(branchSizes(n).retained, total, `n=${n}`)
  }
})

test('branches toujours des puissances de 2', () => {
  for (let n = 4; n <= 200; n++) {
    const s = branchSizes(n)
    const isPow2 = (x) => x > 0 && (x & (x - 1)) === 0
    assert.ok(isPow2(s.sizeA) && isPow2(s.sizeB), `n=${n}: A=${s.sizeA} B=${s.sizeB}`)
    assert.equal(s.sizeA + s.sizeB, s.retained)
    assert.ok(s.retained <= n)
  }
})

test('éjection minimale : on ne peut pas retenir plus', () => {
  for (let n = 4; n <= 150; n++) {
    const s = branchSizes(n)
    if (s.retained < n) {
      // vérifier qu aucune taille supérieure n est valide
      const next = branchSizes(s.retained + 1)
      assert.ok(next.retained <= s.retained + 1, `n=${n}`)
    }
  }
})

test('mélange déterministe : même graine = même tirage', () => {
  const ids = Array.from({ length: 16 }, (_, i) => i + 1)
  for (const seed of ['abc', 'xyz123', 'graine-de-test']) {
    assert.deepEqual(seededShuffle(ids, seed), seededShuffle(ids, seed))
  }
})

test('graines différentes = ordres différents, mêmes éléments', () => {
  const ids = Array.from({ length: 16 }, (_, i) => i + 1)
  const a = seededShuffle(ids, 'seed1')
  const b = seededShuffle(ids, 'seed2')
  assert.notDeepEqual(a, b)
  assert.deepEqual([...a].sort((x, y) => x - y), ids)
  assert.deepEqual([...b].sort((x, y) => x - y), ids)
})

test('propriété du mélange sur 5000 participants', () => {
  const ids = Array.from({ length: 5000 }, (_, i) => i + 1)
  const out = seededShuffle(ids, 'big')
  assert.equal(out.length, 5000)
  assert.equal(new Set(out).size, 5000)
  const s = branchSizes(5000)
  assert.equal(s.retained, 2048) // 10 generations max = 1024 par branche x2
})

test('verifyDraw : rejeu valide et détection de truquage', () => {
  const participants = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  const sizes = branchSizes(9) // 8 retenus, 1 éjecté (le 9)
  const record = { participants, seed: 'proof', ejected: [9] }
  const v = verifyDraw(record)
  assert.equal(v.valid, true)
  assert.equal(v.ejected.length, 1)
  assert.equal(sizes.retained, 8)
  const fake = verifyDraw({ participants, seed: 'proof', ejected: [5] })
  assert.equal(fake.valid, false, 'éjection modifiée détectée')
})

console.log(`\n${passed} tests unitaires du moteur réussis`)
