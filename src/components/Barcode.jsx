// Minimal EAN-13 SVG renderer (so demo labels can be printed and scanned by webcam).
const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011']
const G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111']
const R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100']
const PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL']
export default function Barcode({ code, height = 60, className }) {
  const d = code.split('').map(Number)
  let bits = '101'
  for (let i = 1; i <= 6; i++) bits += (PARITY[d[0]][i - 1] === 'L' ? L : G)[d[i]]
  bits += '01010'
  for (let i = 7; i <= 12; i++) bits += R[d[i]]
  bits += '101'
  const w = bits.length + 18          // EAN-13 quiet zones: 11 modules left, 7 right
  return (
    <svg viewBox={`0 0 ${w} ${height + 12}`} className={className} style={{ background: '#fff' }}>
      {bits.split('').map((b, i) => b === '1' && <rect key={i} x={i + 11} y={2} width={1} height={height} fill="#000" />)}
      <text x={w / 2} y={height + 11} textAnchor="middle" fontSize="9" fontFamily="monospace" fill="#000">{code}</text>
    </svg>
  )
}
