const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateId, validateCommerceId, validateAddItem } = require('../../../src/utils/cart.validation');

test('D04 exact decimal identifiers and safe commerce boundary', () => {
    const max = String(Number.MAX_SAFE_INTEGER);
    assert.equal(validateCommerceId(max,'product ID'),max);
    assert.equal(validateAddItem({productId:max,quantity:1}).productId,max);
    for(const id of ['9007199254740992','9007199254740993','18446744073709551615',9007199254740992,
        '18446744073709551616','1e3','01','1.0']){
        assert.throws(()=>validateCommerceId(id,'product ID'),{statusCode:400});
    }
    assert.equal(validateId('18446744073709551615','account ID'),'18446744073709551615');
});
