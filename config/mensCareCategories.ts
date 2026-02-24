
import { CategoryBaseline } from '../types';

export const COMMON_ANCHORS = [
  'Common Problems & Fixes',
  'Top Brands & Competitors',
  'Consumer Aspirations',
  'Emerging Trends'
];

export const CORE_CATEGORIES: CategoryBaseline[] = [
  {
    id: 'shaving',
    category: 'Shaving',
    anchors: ['Razors (Manual & Electric)', 'Shaving Creams / Foams / Gels', 'Aftershaves & Balms', 'Tools', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'beard',
    category: 'Beard Care & Beard Colour',
    anchors: ['Beard Oils / Washes / Serums', 'Trimmers & Tools', 'Beard & Moustache Color', 'Grey Coverage Creams', 'Touch-up Pens', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'hair-styling',
    category: 'Hair Styling',
    anchors: ['Hair Gels', 'Hair Wax', 'Pomade', 'Clay', 'Styling Creams', 'Sprays', 'Leave-in Stylers', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'sexual-wellness',
    category: 'Sexual Wellness',
    anchors: ['Condoms', 'Delay Sprays', 'Lubricants', 'Performance Supplements', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'intimate-hygiene',
    category: 'Intimate Hygiene (Men)',
    anchors: ['Intimate Wash (pH-balanced)', 'Wipes', 'Anti-chafing Creams', 'Anti-fungal Powders', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'hair-colour',
    category: 'Hair Colour (Head)',
    anchors: ['Powder & Cream Dyes', 'Shampoo Colours', 'Ammonia-free Naturals', 'Touch-up Pens', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'face-care',
    category: 'Face Care',
    anchors: ['Face Wash (Oil Control, Pollution, Acne)', 'Moisturizer', 'Sunscreen', 'Scrub', 'Sheet Mask', 'Under-eye Cream', 'Lip Balm', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'deodorants',
    category: 'Deodorants / Body Sprays / Perfumes',
    anchors: ['Deodorants (Gas & Non-gas)', 'Body Sprays', 'EDTs & Colognes', 'Roll-ons', 'Deo Talc', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'hair-oil',
    category: 'Hair Oil',
    anchors: ['Coconut-based', 'Light / Non-sticky', 'Anti-hair fall', 'Herbal', 'Ayurvedic', 'Beard & Scalp Oils', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'fragrance-premium',
    category: 'Fragrances (Premium)',
    anchors: ['Perfumes', 'Colognes', 'Mists', 'Gift Packs', 'Oud / Long-lasting variants', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'skincare-spec',
    category: 'Skincare Specialist',
    anchors: ['Anti-aging creams', 'Under-eye gels', 'Brightening serums', 'Acne treatments', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'shampoo',
    category: 'Shampoo / Conditioner',
    anchors: ['Anti-dandruff', 'Anti-hair fall', 'Maintenance', 'Damage Repair', 'Black Enhancement', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'soap',
    category: 'Soap / Body Wash / Shower Gel',
    anchors: ['Bar Soaps (Germ protection, Deo)', 'Shower Gels (Energizing, Refreshing, Cooling)', 'Body Wash', 'Body Cleansing', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'body-lotion',
    category: 'Body Lotion / Cream',
    anchors: ['Moisturizing Lotions', 'Cooling Gels', 'Non-sticky Creams', 'Sun-protect Lotions', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'talcum',
    category: 'Talcum Powder',
    anchors: ['Deo Talc', 'Cooling Talc', 'Fairness Talc', 'Prickly Heat', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  },
  {
    id: 'oral-care',
    category: 'Oral Care',
    anchors: ['Toothpaste (Whitening, Herbal)', 'Mouthwash', 'Breath Sprays', 'Toothpowders', ...COMMON_ANCHORS],
    subCategories: [],
    defaultKeywords: []
  }
];

export const CATEGORY_OPTIONS = CORE_CATEGORIES.map(cat => ({
  id: cat.id,
  label: cat.category
}));

export const CATEGORY_ID_SET = new Set(CORE_CATEGORIES.map(cat => cat.id));

export function getCategoryBaseline(id: string): CategoryBaseline | undefined {
  return CORE_CATEGORIES.find(cat => cat.id === id);
}
