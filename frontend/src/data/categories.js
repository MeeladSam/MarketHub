// src/data/categories.js
import { img } from '../utils/data.js';

export const categories = [
  { id: 'fashion', name: 'Fashion', icon: '👕', image: img('cat-fashion', 400, 300) },
  { id: 'electronics', name: 'Electronics', icon: '🎧', image: img('cat-electronics', 400, 300) },
  { id: 'home', name: 'Home & Living', icon: '🏡', image: img('cat-home', 400, 300) },
  { id: 'beauty', name: 'Beauty', icon: '🧴', image: img('cat-beauty', 400, 300) },
  { id: 'outdoors', name: 'Sports & Outdoors', icon: '⛺', image: img('cat-outdoors', 400, 300) },
  { id: 'stationery', name: 'Books & Stationery', icon: '📓', image: img('cat-stationery', 400, 300) },
];