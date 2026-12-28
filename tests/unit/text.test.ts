import { describe, expect, it } from 'vitest';
import { one } from '../../src/data/text';

describe('one', () => {
  it('follows the sound of the name', () => {
    const l = ['MPK', 'M4', 'AKM', 'LPO-50', 'KR-5', 'P17', 'Ox 762', 'Aspen 70 HE', 'Narwhal .50', 'Ranger .44', 'officer', 'heavy'];
    expect(
      l
        .map(one)
        .map((s) => s.split(' ')[0])
        .join(' '),
    ).toBe('an an an an a a an an a a an a');
  });
  it('leaves whole phrases alone', () => {
    expect(one('The barrage')).toBe('the barrage');
    expect(one('A long fall')).toBe('a long fall');
    expect(one('Your own charge')).toBe('your own charge');
    expect(one('Gun post')).toBe('a gun post');
  });
});
