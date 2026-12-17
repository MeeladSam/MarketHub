// src/data/products.js
import { img } from '../utils/data.js';

// Four gallery images per product (deterministic per seed). Swap for real assets later.
const gallery = (seed) =>
  [seed, `${seed}-b`, `${seed}-c`, `${seed}-d`].map((s) => ({
    src: img(s, 900, 900),
    thumb: img(s, 160, 160),
  }));

/**
 * `storeId` enforces store-level ownership.
 * `stock` is the source of truth; `inStock` is derived from it.
 */
const p = (id, storeId, name, price, seed, rating, reviews, extra = {}) => {
  const { stock = 25, ...rest } = extra;
  return {
    id,
    storeId,
    name,
    price,
    image: img(seed, 600, 600),
    images: gallery(seed),
    rating,
    reviews,
    stock,
    inStock: stock > 0,
    ...rest,
  };
};

export const products = [
  // ───────── Urban Thread (s1) ─────────
  p('p101', 's1', 'Oversized Linen Shirt', 68, 'linen-shirt', 4.8, 312, {
    compareAt: 85,
    badge: 'Sale',
    category: 'Shirts',
    createdAt: '2026-03-12',
    stock: 42,
    description:
      'A relaxed, drop-shoulder shirt cut from European flax linen that softens with every wash. Wear it open over a tee or buttoned up on warm days.',
  }),
  p('p102', 's1', 'Selvedge Denim Jacket', 142, 'denim-jacket', 4.7, 190, {
    badge: 'Bestseller',
    category: 'Outerwear',
    createdAt: '2025-10-02',
    stock: 14,
    description:
      'Cut from 13 oz Japanese selvedge denim with copper rivets and a roomy, layer-friendly fit. It starts stiff and fades into a jacket that is entirely your own.',
  }),
  p('p103', 's1', 'Merino Crew Sweater', 96, 'merino-sweater', 4.9, 428, {
    category: 'Knitwear',
    createdAt: '2025-11-20',
    stock: 31,
    description:
      'A fine-gauge crew sweater knitted from extra-fine merino that regulates temperature and resists odor. Ribbed cuffs and hem keep its shape season after season.',
  }),
  p('p104', 's1', 'Canvas Weekender Bag', 79, 'weekender-bag', 4.6, 154, {
    badge: 'New',
    category: 'Bags',
    createdAt: '2026-11-05',
    stock: 9,
    description:
      'A tough waxed-canvas duffel with leather handles, a padded shoulder strap and a separate shoe compartment. Sized to fit airline carry-on limits.',
  }),
  p('p105', 's1', 'Heavyweight Cotton Tee', 34, 'cotton-tee', 4.7, 902, {
    category: 'Shirts',
    createdAt: '2026-01-18',
    stock: 120,
    description:
      'A 260 gsm tee in combed organic cotton with a boxy fit and a reinforced collar. Pre-washed so it keeps its size and shape.',
  }),
  p('p106', 's1', 'Waxed Cotton Field Jacket', 168, 'field-jacket', 4.8, 117, {
    badge: 'New',
    category: 'Outerwear',
    createdAt: '2026-11-18',
    stock: 4,
    description:
      'A water-resistant waxed cotton jacket with a corduroy collar, four roomy pockets and a quilted lining. Built to be re-waxed and worn for decades.',
  }),

  // ───────── Voltix Electronics (s2) ─────────
  p('p201', 's2', 'ANC Wireless Headphones', 189, 'headphones', 4.8, 1204, {
    compareAt: 229,
    badge: 'Sale',
    category: 'Audio',
    createdAt: '2026-02-10',
    stock: 36,
    description:
      'Hybrid active noise cancellation, 40-hour battery life and plush memory-foam ear cushions. Multipoint Bluetooth switches between laptop and phone without re-pairing.',
  }),
  p('p202', 's2', '65W GaN Fast Charger', 39, 'gan-charger', 4.7, 876, {
    category: 'Charging',
    createdAt: '2025-08-21',
    stock: 210,
    description:
      'A pocket-sized charger delivering 65W over USB-C, enough to power a laptop, tablet and phone at once. Temperature control and surge protection keep devices safe.',
  }),
  p('p203', 's2', 'Mechanical Keyboard 75%', 129, 'keyboard', 4.9, 640, {
    badge: 'Bestseller',
    category: 'Desk Setup',
    createdAt: '2026-04-03',
    stock: 58,
    description:
      'A hot-swappable 75% board with a CNC aluminum case, gasket mount and pre-lubed linear switches. Connects over USB-C, Bluetooth or 2.4 GHz.',
  }),
  p('p204', 's2', 'Smart Desk Lamp', 59, 'desk-lamp', 4.5, 322, {
    badge: 'New',
    category: 'Desk Setup',
    createdAt: '2026-10-29',
    stock: 17,
    description:
      'An adjustable LED lamp with five color temperatures, touch dimming and a built-in wireless charging pad. It remembers your last setting.',
  }),
  p('p205', 's2', 'Wireless Earbuds Pro', 99, 'earbuds', 4.6, 764, {
    category: 'Audio',
    createdAt: '2026-06-15',
    stock: 22,
    description:
      'Compact earbuds with six-mic call clarity, adaptive noise cancellation and an IPX5 rating. The charging case adds up to 30 hours of playtime.',
  }),
  p('p206', 's2', 'USB-C Hub 7-in-1', 49, 'usb-hub', 4.5, 530, {
    category: 'Charging',
    createdAt: '2026-05-09',
    stock: 0,
    description:
      'Seven ports in one slim aluminum hub: 4K HDMI, three USB-A, SD and microSD readers, and 100W USB-C pass-through charging.',
  }),

  // ───────── Nest & Oak (s3) ─────────
  p('p301', 's3', 'Hand-Thrown Stoneware Set', 84, 'stoneware', 4.9, 210, {
    badge: 'Bestseller',
    category: 'Ceramics',
    createdAt: '2025-09-12',
    stock: 18,
    description:
      'A four-piece place setting thrown on the wheel and finished in a speckled reactive glaze. Dishwasher and microwave safe; every piece varies slightly.',
  }),
  p('p302', 's3', 'Oak Floating Shelf', 52, 'oak-shelf', 4.8, 176, {
    category: 'Furniture',
    createdAt: '2026-02-27',
    stock: 33,
    description:
      'A solid white oak shelf with hidden brackets so it appears to float. Finished with natural hardwax oil and rated for up to 15 kg.',
  }),
  p('p303', 's3', 'Chunky Wool Throw', 74, 'wool-throw', 4.9, 298, {
    compareAt: 92,
    badge: 'Sale',
    category: 'Textiles',
    createdAt: '2025-12-01',
    stock: 26,
    description:
      'A generously weighted throw in a soft merino-blend wool with a chunky weave. Drape it over a sofa or layer it on the bed.',
  }),
  p('p304', 's3', 'Soy Candle Trio', 36, 'candle-trio', 4.7, 412, {
    badge: 'New',
    category: 'Candles',
    createdAt: '2026-11-10',
    stock: 64,
    description:
      'Three hand-poured soy candles in cedar, fig and sea salt, each with a cotton wick and about 40 hours of burn time. Packed in reusable amber jars.',
  }),
  p('p305', 's3', 'Linen Cushion Cover Set', 42, 'cushion-covers', 4.8, 233, {
    category: 'Textiles',
    createdAt: '2026-08-03',
    stock: 47,
    description:
      'A set of two cushion covers in stonewashed European linen with a hidden zip and relaxed texture. Fits 50 × 50 cm inserts.',
  }),
  p('p306', 's3', 'Solid Oak Side Table', 189, 'side-table', 4.9, 96, {
    category: 'Furniture',
    createdAt: '2026-09-22',
    stock: 5,
    description:
      'A compact side table in solid oak with a turned pedestal and a hand-sanded top. Assembled by artisans using traditional joinery.',
  }),

  // ───────── Glow Botanics (s4) ─────────
  p('p401', 's4', 'Vitamin C Brightening Serum', 34, 'vitamin-c-serum', 4.7, 1520, {
    badge: 'Bestseller',
    category: 'Serums',
    createdAt: '2025-07-14',
    stock: 210,
    description:
      'A lightweight serum with stabilized vitamin C and ferulic acid that visibly brightens uneven tone. Dermatologist-tested and suitable for most skin types.',
  }),
  p('p402', 's4', 'Rose Clay Detox Mask', 26, 'clay-mask', 4.6, 534, {
    category: 'Masks',
    createdAt: '2025-10-30',
    stock: 88,
    description:
      'A weekly mask blending rose kaolin clay with soothing aloe to draw out impurities without stripping skin. Rinses clean in under ten minutes.',
  }),
  p('p403', 's4', 'Daily Mineral SPF 30', 28, 'mineral-spf', 4.8, 902, {
    badge: 'New',
    category: 'Sun Care',
    createdAt: '2026-10-12',
    stock: 140,
    description:
      'A sheer, non-greasy mineral sunscreen with zinc oxide and no white cast. Reef-safe, fragrance-free and comfortable under makeup.',
  }),
  p('p404', 's4', 'Bamboo Brush Set', 22, 'brush-set', 4.5, 188, {
    compareAt: 30,
    badge: 'Sale',
    category: 'Tools',
    createdAt: '2025-11-05',
    stock: 75,
    description:
      'Five soft, cruelty-free brushes for powder, blush and concealer with bamboo handles and recycled aluminum ferrules. Includes a washable cotton pouch.',
  }),
  p('p405', 's4', 'Gentle Oat Cleanser', 24, 'oat-cleanser', 4.7, 611, {
    category: 'Cleansers',
    createdAt: '2026-03-20',
    stock: 96,
    description:
      'A creamy, low-foam cleanser with colloidal oat and ceramides that removes sunscreen and makeup while respecting the skin barrier. Safe for sensitive skin.',
  }),
  p('p406', 's4', 'Hyaluronic Hydration Serum', 32, 'hyaluronic-serum', 4.8, 445, {
    badge: 'New',
    category: 'Serums',
    createdAt: '2026-11-14',
    stock: 58,
    description:
      'A multi-weight hyaluronic acid serum that plumps and hydrates for up to 24 hours. Layer it under moisturizer morning and night.',
  }),

  // ───────── Summit Gear Co. (s5) ─────────
  p('p501', 's5', 'Trail Running Pack 12L', 88, 'running-pack', 4.8, 640, {
    badge: 'Bestseller',
    category: 'Packs',
    createdAt: '2025-06-18',
    stock: 64,
    description:
      'A 12-liter vest-style pack with two soft flasks, a bounce-free fit and breathable mesh. Stretch pockets keep gels and your phone within reach.',
  }),
  p('p502', 's5', 'Insulated Steel Bottle', 32, 'steel-bottle', 4.9, 1180, {
    category: 'Hydration',
    createdAt: '2025-09-02',
    stock: 240,
    description:
      'A double-wall vacuum-insulated 750 ml bottle that keeps drinks cold for 24 hours or hot for 12. Powder-coated, dent-resistant and BPA-free.',
  }),
  p('p503', 's5', 'Ultralight 2P Tent', 249, 'tent', 4.7, 312, {
    compareAt: 299,
    badge: 'Sale',
    category: 'Shelter',
    createdAt: '2026-03-09',
    stock: 19,
    description:
      'A freestanding two-person tent weighing just 1.1 kg, with two doors, two vestibules and a 20D ripstop fly. Pitches in under five minutes.',
  }),
  p('p504', 's5', 'Merino Hiking Socks', 24, 'hiking-socks', 4.8, 760, {
    category: 'Apparel',
    createdAt: '2025-08-11',
    stock: 0,
    description:
      'Cushioned hiking socks in a blister-resistant merino blend with a seamless toe. Moisture-wicking and naturally odor-resistant.',
  }),
  p('p505', 's5', 'Packable Rain Shell', 129, 'rain-shell', 4.7, 288, {
    badge: 'New',
    category: 'Apparel',
    createdAt: '2026-10-20',
    stock: 41,
    description:
      'A 2.5-layer waterproof shell that packs into its own pocket. Taped seams, an adjustable hood and underarm vents suit changeable weather.',
  }),
  p('p506', 's5', 'Carbon Trekking Poles (Pair)', 74, 'trekking-poles', 4.8, 356, {
    category: 'Accessories',
    createdAt: '2026-04-25',
    stock: 27,
    description:
      'Adjustable carbon poles with cork grips, quick-lock levers and carbide tips. They collapse to 38 cm to fit inside your pack.',
  }),

  // ───────── Paper & Ink (s6) ─────────
  p('p601', 's6', 'Dot Grid Notebook A5', 18, 'dot-notebook', 4.9, 842, {
    badge: 'Bestseller',
    category: 'Notebooks',
    createdAt: '2025-06-02',
    stock: 320,
    description:
      'An A5 hardcover notebook with 120 gsm acid-free paper that resists ghosting. Lay-flat binding, numbered pages and an index make it practical.',
  }),
  p('p602', 's6', 'Brass Fountain Pen', 54, 'fountain-pen', 4.8, 266, {
    category: 'Pens',
    createdAt: '2025-12-12',
    stock: 44,
    description:
      'A solid brass fountain pen with a stainless steel nib, a converter and cartridge compatibility. It develops a warm patina with use.',
  }),
  p('p603', 's6', 'Linen Journal Set (3)', 29, 'linen-journal', 4.7, 190, {
    badge: 'New',
    category: 'Notebooks',
    createdAt: '2026-11-08',
    stock: 70,
    description:
      'Three linen-bound journals in assorted colors with ruled, grid and blank paper. Sewn binding, ribbon markers and an elastic closure.',
  }),
  p('p604', 's6', 'Weekly Desk Planner 2027', 24, 'desk-planner', 4.6, 320, {
    category: 'Planners',
    createdAt: '2026-09-30',
    stock: 150,
    description:
      'A week-per-spread planner for 2027 with habit trackers, monthly overviews and a to-do column. Thread-sewn binding lays flat on any desk.',
  }),
  p('p605', 's6', 'Gel Pen Set (12)', 16, 'gel-pens', 4.7, 701, {
    category: 'Pens',
    createdAt: '2026-02-14',
    stock: 260,
    description:
      'Twelve smooth-writing 0.5 mm gel pens in a spectrum of quick-drying archival ink. Ideal for journaling, bullet planning and annotation.',
  }),
  p('p606', 's6', 'Undated Daily Planner', 26, 'daily-planner', 4.8, 215, {
    compareAt: 32,
    badge: 'Sale',
    category: 'Planners',
    createdAt: '2026-01-09',
    stock: 83,
    description:
      'A flexible, undated daily planner with time-blocking pages, priority lists and reflection prompts. Start whenever you like and set your own pace.',
  }),
];