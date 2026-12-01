/**
 * 演示用商品图：按商品的 emoji 与主题色实时生成 SVG。
 * 接入真实图片时，只需把商品的图片地址换成 CDN/对象存储 URL 即可。
 */

const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

const VARIANTS = [
  { x2: 1, y2: 1, circles: [[480, 110, 150], [90, 520, 120]], size: 300, dy: 0 },
  { x2: 0, y2: 1, circles: [[110, 120, 130], [520, 470, 170]], size: 250, dy: -10 },
  { x2: 1, y2: 0, circles: [[300, 80, 110], [300, 560, 140]], size: 340, dy: 10 },
] as const;

export function productSvg(emoji: string, from: string, to: string, variant: number): string {
  const v = VARIANTS[Math.abs(variant) % VARIANTS.length];
  const circles = v.circles
    .map(([cx, cy, r], i) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" opacity="${i ? 0.12 : 0.2}"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
<defs><linearGradient id="g" x1="0" y1="0" x2="${v.x2}" y2="${v.y2}">
<stop offset="0" stop-color="${escapeXml(from)}"/><stop offset="1" stop-color="${escapeXml(to)}"/>
</linearGradient></defs>
<rect width="600" height="600" fill="url(#g)"/>${circles}
<ellipse cx="300" cy="${470 + v.dy}" rx="150" ry="22" fill="#000" opacity="0.08"/>
<text x="300" y="${300 + v.dy}" font-size="${v.size}" text-anchor="middle" dominant-baseline="central"
 font-family="'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif">${escapeXml(emoji)}</text>
</svg>`;
}
