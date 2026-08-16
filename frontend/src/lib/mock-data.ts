import { WardrobeItem } from './wardrobe';

const svg = (value: string) => `data:image/svg+xml;base64,${value}`;
const images = [
  'PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc2MDAnIGhlaWdodD0nNzAwJz48cmVjdCB3aWR0aD0nNjAwJyBoZWlnaHQ9JzcwMCcgZmlsbD0nI0U2RDRCRicvPjxwYXRoIGQ9J00xNjAgMTU1bDk1LTU1aDkwbDk1IDU1IDQ1IDIxMC04MCAyMHYxODBIMTk1VjM4NWwtODAtMjB6JyBmaWxsPScjQTU2QjRGJy8+PC9zdmc+',
  'PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc2MDAnIGhlaWdodD0nNzAwJz48cmVjdCB3aWR0aD0nNjAwJyBoZWlnaHQ9JzcwMCcgZmlsbD0nI0RERTJENicvPjxwYXRoIGQ9J00xNjUgMTIwaDI3MGwzMCA1MDBIMTM1eicgZmlsbD0nIzM1NDgzQScvPjxwYXRoIGQ9J00yMDUgMTIwbDk1IDg1IDk1LTg1JyBmaWxsPSdub25lJyBzdHJva2U9JyNGREZCRjcnIHN0cm9rZS13aWR0aD0nMTYnLz48L3N2Zz4=',
  'PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc2MDAnIGhlaWdodD0nNzAwJz48cmVjdCB3aWR0aD0nNjAwJyBoZWlnaHQ9JzcwMCcgZmlsbD0nI0U4REVENCcvPjxwYXRoIGQ9J00xMTAgMjA1aDM4MGwtMzUgMzUwSDE0NXonIGZpbGw9JyMyMDJCM0QnLz48cGF0aCBkPSdNMTcwIDIwNWwxMzAtOTAgMTMwIDkwJyBmaWxsPSdub25lJyBzdHJva2U9JyMyMDJCM0QnIHN0cm9rZS13aWR0aD0nMzgnLz48L3N2Zz4=',
  'PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc2MDAnIGhlaWdodD0nNzAwJz48cmVjdCB3aWR0aD0nNjAwJyBoZWlnaHQ9JzcwMCcgZmlsbD0nI0U3RDlDOCcvPjxwYXRoIGQ9J00xMjAgNDMwaDE2MGwtMjUgMTIwSDEwNXpNMzIwIDQzMGgxNjBsMzUgMTIwSDM0NXonIGZpbGw9JyM1QjQ2MzYnLz48cGF0aCBkPSdNMTIwIDQzMGgzNjAnIHN0cm9rZT0nIzJDMjgyNScgc3Ryb2tlLXdpZHRoPScyMicvPjwvc3ZnPg==',
  'PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc2MDAnIGhlaWdodD0nNzAwJz48cmVjdCB3aWR0aD0nNjAwJyBoZWlnaHQ9JzcwMCcgZmlsbD0nI0UwRTdFOCcvPjxwYXRoIGQ9J00xNzUgMTIwaDI1MGwzNSA0MzBIMTQweicgZmlsbD0nI0Q2NUQ0RicvPjxwYXRoIGQ9J00yMjUgMTIwbDc1IDgwIDc1LTgwJyBmaWxsPSdub25lJyBzdHJva2U9JyNGREZCRjcnIHN0cm9rZS13aWR0aD0nMTUnLz48L3N2Zz4=',
  'PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPSc2MDAnIGhlaWdodD0nNzAwJz48cmVjdCB3aWR0aD0nNjAwJyBoZWlnaHQ9JzcwMCcgZmlsbD0nI0VFRTREOCcvPjxwYXRoIGQ9J00xMzAgMjAwaDM0MHYzMzBIMTMweicgZmlsbD0nI0MzQTM2QScvPjxwYXRoIGQ9J00xODAgMjAwdjMzME00MjAgMjAwdjMzMCcgc3Ryb2tlPScjRkRGQkY3JyBzdHJva2Utd2lkdGg9JzE2Jy8+PC9zdmc+',
];

export const mockWardrobe: WardrobeItem[] = [
  ['Linen shirt', 'top', 'terracotta', 'linen'], ['Everyday knit', 'top', 'forest', 'cotton knit'],
  ['Wide-leg trouser', 'bottom', 'ink', 'wool blend'], ['Leather loafers', 'shoes', 'cocoa', 'leather'],
  ['Cherry cardigan', 'outerwear', 'cherry', 'wool'], ['Canvas tote', 'accessory', 'oat', 'canvas'],
].map(([title, category, color, fabric], index) => ({ id: `mock-${index + 1}`, photo_path: `mock/${index + 1}.svg`, title, category, color, fabric, pattern: 'solid', description: `A versatile ${color} ${title.toLowerCase()}.`, imageUrl: svg(images[index]), created_at: new Date(Date.now() - index * 86400000).toISOString() }));

export const nextMockItem = (index: number): WardrobeItem => ({ ...mockWardrobe[index % mockWardrobe.length], id: `mock-added-${Date.now()}`, title: `New ${mockWardrobe[index % mockWardrobe.length].title}` });