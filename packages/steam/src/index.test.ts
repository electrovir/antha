import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';

describe('steam index', () => {
    it('imports without Steam', async () => {
        assert.isUndefined((await import('./index.js')).steam);
    });
});
