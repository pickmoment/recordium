// BS.1770 K-weighting. These coefficients use the bilinear transform so
// imported material and the studio's native 48 kHz recordings share one path.
function kFilter(rate: number, shelf: boolean) {
  const frequency = shelf ? 1681.974450955533 : 38.135470876025
  const q = shelf ? 0.7071752369554196 : 0.5003270373238773
  const k = Math.tan((Math.PI * frequency) / rate)
  const h = 10 ** (3.999843853973347 / 20)
  const b = h ** 0.4996667741545416
  const denominator = 1 + k / q + k * k
  const b0 = shelf ? (h + (b * k) / q + k * k) / denominator : 1
  const b1 = shelf ? (2 * (k * k - h)) / denominator : -2
  const b2 = shelf ? (h - (b * k) / q + k * k) / denominator : 1
  const a1 = (2 * (k * k - 1)) / denominator
  const a2 = (1 - k / q + k * k) / denominator
  let z1 = 0,
    z2 = 0
  return (x: number) => {
    const y = x * b0 + z1
    z1 = x * b1 - y * a1 + z2
    z2 = x * b2 - y * a2
    return y
  }
}

function meanAbove(energies: number[], threshold: number) {
  let sum = 0,
    count = 0
  for (const energy of energies) {
    if (energy > threshold) {
      sum += energy
      count++
    }
  }
  return count ? sum / count : 0
}

/** Mono integrated loudness, 400 ms blocks with a 100 ms hop. For a clip
 * shorter than one block, use the available frames as one measurement. */
export function integratedLufs(pcm: Float32Array, rate: number): number {
  if (!pcm.length) return -Infinity
  const shelf = kFilter(rate, true)
  const highpass = kFilter(rate, false)
  const step = Math.round(rate / 10)
  const block = step * 4
  const energies: number[] = []
  const rolling = new Float64Array(4)
  let energy = 0,
    index = 0
  for (let i = 0; i < pcm.length; i++) {
    const filtered = highpass(shelf(pcm[i]))
    energy += filtered * filtered
    if ((i + 1) % step === 0 || (pcm.length < block && i + 1 === pcm.length)) {
      rolling[index++ % 4] = energy
      energy = 0
      if (i + 1 >= block || i + 1 === pcm.length) {
        energies.push((rolling[0] + rolling[1] + rolling[2] + rolling[3]) / Math.min(block, pcm.length))
      }
    }
  }
  // Absolute gate of -70 LUFS and relative gate 10 LU below initial loudness.
  const absolute = 10 ** ((-70 + 0.691) / 10)
  const relative = meanAbove(energies, absolute) / 10
  return -0.691 + 10 * Math.log10(meanAbove(energies, Math.max(absolute, relative)))
}

// Four-phase interpolation from ITU-R BS.1770 Annex 2. Keep sample peaks
// as a lower bound and include the filter tail on either side of the clip.
const phase0 = [
  0.001708984375, 0.010986328125, -0.0196533203125, 0.033203125, -0.0594482421875, 0.1373291015625,
  0.97216796875, -0.102294921875, 0.047607421875, -0.026611328125, 0.014892578125, -0.00830078125,
]
const phase1 = [
  -0.0291748046875, 0.029296875, -0.0517578125, 0.089111328125, -0.16650390625, 0.465087890625, 0.77978515625,
  -0.2003173828125, 0.1015625, -0.0582275390625, 0.0330810546875, -0.0189208984375,
]

export function estimatedPeak(pcm: Float32Array) {
  let peak = 0
  for (let i = -11; i < pcm.length; i++) {
    let a = 0,
      b = 0,
      c = 0,
      d = 0
    for (let j = 0; j < 12; j++) {
      const x = pcm[i + j] ?? 0
      a += x * phase0[j]
      b += x * phase1[j]
      c += x * phase1[11 - j]
      d += x * phase0[11 - j]
    }
    peak = Math.max(peak, Math.abs(pcm[i] ?? 0), Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d))
  }
  return peak
}

/** Runs in the export worker on a disposable copy, never on the source take. */
export function normalize(pcm: Float32Array, rate: number, target: number) {
  const lufs = integratedLufs(pcm, rate)
  if (!Number.isFinite(lufs)) return
  const scale = Math.min(10 ** ((target - lufs) / 20), 10 ** (-1 / 20) / estimatedPeak(pcm))
  for (let i = 0; i < pcm.length; i++) pcm[i] *= scale
}
