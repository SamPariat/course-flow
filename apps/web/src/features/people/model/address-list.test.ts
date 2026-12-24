import { describe, expect, it } from 'vitest';

import { AddressList } from './address-list';

describe('AddressList', () => {
  it('takes addresses apart however they were pasted, each once', () => {
    const list = AddressList.parse(' a@b.co, c@d.co;\nnot-one\n\nA@B.co e@f.co ');
    expect(list.addresses).toEqual(['a@b.co', 'c@d.co', 'e@f.co']);
    expect(list.wrong).toEqual(['not-one']);
  });
});
