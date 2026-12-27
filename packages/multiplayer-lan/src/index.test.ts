import {assert} from '@augment-vir/assert';
import {describe, it} from '@augment-vir/test';

describe('index', () => {
    it('loads without a desktop bridge', async () => {
        const {lanBridge} = await import('./index.js');
        assert.isUndefined(lanBridge);
    });
});
