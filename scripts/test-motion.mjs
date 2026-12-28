// node scripts/test-motion.mjs — logica pura de src/utils/motion.js (sin DOM).
import assert from 'node:assert/strict'
import { splitChars, stepSpring, tiltFor, magnetOffsets } from '../src/utils/motion.js'

// ── splitChars: cada caracter, marcando cuales ruedan ──
const txt = c => c.map(x => x.c).join('')
assert.deepEqual(splitChars(1234, n => n.toLocaleString('en-US')).map(x => x.d), [true, false, true, true, true])
assert.equal(txt(splitChars(1234, n => n.toLocaleString('en-US'))), '1,234')
assert.equal(txt(splitChars(7)), '7', 'formato por defecto: String')
assert.equal(txt(splitChars(1234.5, n => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}`)), '$1,234.50')
assert.equal(splitChars(-5)[0].d, false, 'el signo no rueda')
assert.deepEqual(splitChars(null), [], 'sin valor: nada')
assert.deepEqual(splitChars(NaN), [], 'NaN: nada')

// ── stepSpring: converge, sin explotar con dt grande ──
let p = 0, v = 0
for (let i = 0; i < 400; i++) [p, v] = stepSpring(p, v, 10, 1 / 60, 200, 18)
assert.ok(Math.abs(p - 10) < 0.01 && Math.abs(v) < 0.01, 'llega al destino')
let overshoot = 0; p = 0; v = 0
for (let i = 0; i < 400; i++) { [p, v] = stepSpring(p, v, 10, 1 / 60, 200, 14); overshoot = Math.max(overshoot, p) }
assert.ok(overshoot > 10, 'con poco amortiguamiento rebasa (rebote)')
;[p, v] = stepSpring(0, 0, 10, 5, 200, 18)
assert.ok(Number.isFinite(p) && Math.abs(p) < 100, 'dt enorme se limita')

// ── tiltFor: tope en grados, sentido correcto ──
assert.deepEqual(tiltFor(0, 0, 6), [0, 0])
assert.deepEqual(tiltFor(1, 0, 6), [0, 6], 'cursor a la derecha: gira Y positivo')
assert.deepEqual(tiltFor(0, 1, 6), [-6, 0], 'cursor abajo: gira X negativo')
assert.deepEqual(tiltFor(9, -9, 6), [6, 6], 'se recorta al maximo')

// ── magnetOffsets: solo cerca del boton ──
assert.equal(magnetOffsets(500, 0, 200, 50, 60), null, 'lejos: nada')
assert.equal(magnetOffsets(0, 200, 200, 50, 60), null)
const m = magnetOffsets(50, 20, 200, 50, 60)
assert.equal(m.length, 4)
assert.ok(m[0] > 0 && m[1] > 0 && m[2] > 0 && m[3] > 0, 'sigue al cursor')
assert.ok(Math.abs(m[0]) <= 10 && Math.abs(m[1]) <= 8 && Math.abs(m[2]) <= 8 && Math.abs(m[3]) <= 6, 'tope de desplazamiento')
assert.equal(magnetOffsets(1000, 0, 2000, 50, 60).length, 4, 'borde ancho: dentro del alcance')

console.log('test-motion: ok')
