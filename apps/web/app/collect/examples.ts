// Hand-marked on the 600 × 800 archive preview, used as test fixtures in boxes.test.ts.
function glyph(text: string, left: number, top: number, right: number, bottom: number) {
  return { text, x: left / 0.6, y: top / 0.8, w: (right - left) / 0.6, h: (bottom - top) / 0.8 };
}

export const examples = {
  salon: {
    id: "83ed1be89aa00bea", title: "麗星髮廊",
    metadata: { city: "香港", city_key: "HK", date_photographed: "2026-11-08", category_slug: "shop-signs",
      latitude: 22.3596833333333, longitude: 114.127780555556 },
    boxes: [
      glyph("麗", 0, 99, 160, 244), glyph("星", 172, 119, 282, 219),
      glyph("髮", 312, 105, 424, 224), glyph("廊", 423, 99, 570, 239),
      glyph("麗", 354, 442, 374, 462), glyph("星", 374, 442, 394, 462),
      glyph("髮", 394, 441, 414, 462), glyph("廊", 414, 441, 434, 462),
      glyph("洗", 351, 475, 363, 487), glyph("剪", 363, 475, 374, 487),
      glyph("恤", 374, 475, 385, 487), glyph("髮", 385, 475, 397, 487),
    ],
  },
};

export type Example = typeof examples.salon;
