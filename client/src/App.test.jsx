import { describe, expect, it } from 'vitest';
import { safeExternalUrl, safeImageUrl } from './App.jsx';

describe('product URL helpers', () => {
  it('accepts clean Jumia affiliate links', () => {
    expect(safeExternalUrl('https://jmia.io/Uh5WYib')).toBe('https://jmia.io/Uh5WYib');
  });

  it('rejects javascript and unsafe protocols', () => {
    expect(safeExternalUrl('javascript:alert(1)')).toBe('');
  });

  it('accepts HTTPS and relative image paths only', () => {
    expect(safeImageUrl('https://images.example.com/product.jpg')).toBe('https://images.example.com/product.jpg');
    expect(safeImageUrl('/images/samsung-a06.jpg')).toBe('/images/samsung-a06.jpg');
    expect(safeImageUrl('javascript:alert(1)')).toBe('');
  });
});
