import { expect } from 'chai';
import {
  decodeURIComponentTotal,
  encodePointer,
  encodeURIComponentTotal
} from '../src/pointer.js';
import { Validator } from '../src/validator.js';
import type { Schema } from '../src/types.js';

describe('Validator', () => {
  it('validates', () => {
    const validator = new Validator({ type: 'number' });

    expect(validator.validate(7).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
  });

  it('adds schema', () => {
    const validator = new Validator({
      $id: 'https://foo.bar/baz',
      $ref: '/beep'
    });

    validator.addSchema({ $id: 'https://foo.bar/beep', type: 'boolean' });

    expect(validator.validate(true).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
  });

  it('adds schema with specified id', () => {
    const validator = new Validator({
      $id: 'https://foo.bar/baz',
      $ref: '/beep'
    });

    validator.addSchema({ type: 'boolean' }, 'https://foo.bar/beep');

    expect(validator.validate(true).valid).to.equal(true);
    expect(validator.validate('hello world').valid).to.equal(false);
  });

  it('does not let in-place applicators see annotations of a sibling $ref', () => {
    const $defs = {
      foo: { properties: { foo: true } },
      first: { prefixItems: [true] }
    };
    const objectSchemas: Schema[] = [
      { anyOf: [{ unevaluatedProperties: false }] },
      { allOf: [{ unevaluatedProperties: false }] },
      { oneOf: [{ unevaluatedProperties: false }] },
      { if: {}, then: { unevaluatedProperties: false } },
      { if: { not: {} }, else: { unevaluatedProperties: false } },
      { dependentSchemas: { foo: { unevaluatedProperties: false } } }
    ];
    for (const schema of objectSchemas) {
      const validator = new Validator(
        { $ref: '#/$defs/foo', ...schema, $defs },
        '2020-12'
      );
      const { valid } = validator.validate({ foo: 1 });
      expect(valid, JSON.stringify(schema)).to.equal(false);
    }

    const validator = new Validator(
      { $ref: '#/$defs/first', anyOf: [{ unevaluatedItems: false }], $defs },
      '2020-12'
    );
    expect(validator.validate([1]).valid).to.equal(false);
  });

  it('keeps anchors of an embedded resource out of the enclosing resource', () => {
    const validator = new Validator(
      {
        $id: 'https://example.com/root.json',
        $ref: '#num',
        $defs: {
          num: { $anchor: 'num', type: 'number' },
          other: {
            $id: 'other.json',
            $defs: { str: { $anchor: 'num', type: 'string' } }
          }
        }
      },
      '2020-12'
    );

    expect(validator.validate(1).valid).to.equal(true);
    expect(validator.validate('a').valid).to.equal(false);
  });

  it('keeps fragment ids of an embedded resource out of the enclosing resource', () => {
    const validator = new Validator(
      {
        $id: 'https://example.com/root.json',
        $ref: '#num',
        definitions: {
          num: { $id: '#num', type: 'number' },
          other: {
            $id: 'other.json',
            definitions: { str: { $id: '#num', type: 'string' } }
          }
        }
      },
      '7'
    );

    expect(validator.validate(1).valid).to.equal(true);
    expect(validator.validate('a').valid).to.equal(false);
  });

  it('validate all array entries with nested errors', () => {
    const validator = new Validator(
      {
        type: 'array',
        items: {
          name: { type: 'string' },
          email: { type: 'string' },
          required: ['name', 'email']
        }
      },
      '2019-09',
      false
    );

    const res = validator.validate([
      {
        name: 'hello'
        //missing email
      },
      {
        //missing name
        email: 'a@b.c'
      }
    ]);
    expect(res.valid).to.equal(false);
    expect(res.errors.length).to.equal(4);
  });

  it('validate all object properties with nested errors', () => {
    const validator = new Validator(
      {
        type: 'object',
        properties: {
          name: { type: 'string' },
          email: { type: 'string' },
          number: { type: 'number' },
          required: ['name', 'email', 'number']
        }
      },
      '2019-09',
      false
    );

    const res = validator.validate({
      name: 'hello',
      email: 5, //invalid type
      number: 'Hello' //invalid type
    });
    expect(res.valid).to.equal(false);
    expect(res.errors.length).to.equal(4);
  });

  it('does not report a declared property that fails its own schema as additional', () => {
    const validator = new Validator(
      {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['To-Do', 'Doing', 'Review'] }
        },
        patternProperties: { '^x-': { type: 'string' } },
        additionalProperties: false
      },
      '2020-12',
      false
    );

    const res = validator.validate({ status: 123, 'x-note': 1, extra: true });
    expect(res.valid).to.equal(false);
    expect(
      res.errors
        .filter(e => e.keyword === 'additionalProperties')
        .map(e => e.error)
    ).to.deep.equal([
      'Property "extra" does not match additional properties schema.'
    ]);
  });

  it('still leaves a declared property that fails its own schema unevaluated', () => {
    const validator = new Validator(
      {
        type: 'object',
        allOf: [{ properties: { status: { type: 'string' } } }],
        unevaluatedProperties: false
      },
      '2020-12',
      false
    );

    const res = validator.validate({ status: 123 });
    expect(res.valid).to.equal(false);
    expect(
      res.errors.some(e => e.keyword === 'unevaluatedProperties')
    ).to.equal(true);
  });

  describe('issue #338 regressions', () => {
    it('defaults minContains to one when maxContains is present', () => {
      const validator = new Validator(
        { contains: { const: 'urgent' }, maxContains: 1 },
        '2020-12'
      );

      expect(validator.validate(['normal']).valid).to.equal(false);
    });

    it('rejects a fractional non-multiple smaller than the old tolerance', () => {
      const validator = new Validator({ multipleOf: 1e-7 }, '2020-12');

      expect(validator.validate(1.5e-7).valid).to.equal(false);
    });

    it('requires an own object property', () => {
      const validator = new Validator(
        { type: 'object', required: ['constructor'] },
        '2020-12'
      );

      expect(validator.validate({}).valid).to.equal(false);
    });

    it('only applies dependentRequired for an own object property', () => {
      const validator = new Validator(
        { dependentRequired: { constructor: ['name'] } },
        '2020-12'
      );

      expect(validator.validate({}).valid).to.equal(true);
    });

    it('does not consider arrays and objects equal for const', () => {
      expect(
        new Validator({ const: [] }, '2020-12').validate({}).valid
      ).to.equal(false);
      expect(
        new Validator({ const: [1] }, '2020-12').validate({ '0': 1 }).valid
      ).to.equal(false);
    });

    it('considers an empty array and an empty object unique', () => {
      const validator = new Validator({ uniqueItems: true }, '2020-12');

      expect(validator.validate([[], {}]).valid).to.equal(true);
    });

    it('does not interpret dependentRequired entries as subschemas', () => {
      const schemas = [
        { dependentRequired: { id: [] } },
        { dependentRequired: { $id: ['#'] } }
      ];

      for (const schema of schemas) {
        expect(() => new Validator(schema, '2020-12')).not.to.throw();
      }
    });
  });

  // A lone surrogate is not well-formed Unicode, so `encodeURI` throws for
  // it. JSON can still carry one in a key.
  describe('a key with a lone surrogate', () => {
    const high = '\ud800';
    const low = '\udfff';

    it('is validated like any other key', () => {
      const closed = new Validator(
        {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: false
        },
        '2020-12'
      );
      expect(closed.validate({ [high]: 1 }).valid).to.equal(false);
      expect(closed.validate({ a: 'x' }).valid).to.equal(true);

      const strings = new Validator(
        { type: 'object', additionalProperties: { type: 'string' } },
        '2020-12',
        false
      );
      expect(strings.validate({ [high]: 1 }).valid).to.equal(false);
      expect(strings.validate({ [high]: 'x', [low]: 'y' }).valid).to.equal(
        true
      );

      const pattern = new Validator(
        { type: 'object', patternProperties: { '^a': { type: 'string' } } },
        '2020-12'
      );
      expect(pattern.validate({ [`a${high}`]: 1 }).valid).to.equal(false);
      expect(pattern.validate({ [`a${high}`]: 'x' }).valid).to.equal(true);

      const named = new Validator(
        { type: 'object', properties: { [high]: { type: 'string' } } },
        '2020-12'
      );
      expect(named.validate({ [high]: 1 }).valid).to.equal(false);
      expect(named.validate({ [high]: 'x' }).valid).to.equal(true);

      const names = new Validator(
        { type: 'object', propertyNames: { maxLength: 1 } },
        '2020-12'
      );
      expect(names.validate({ [high]: 1 }).valid).to.equal(true);
      expect(names.validate({ [`a${high}`]: 1 }).valid).to.equal(false);

      const unevaluated = new Validator(
        {
          type: 'object',
          properties: { a: true },
          unevaluatedProperties: false
        },
        '2020-12'
      );
      expect(unevaluated.validate({ a: 1, [low]: 1 }).valid).to.equal(false);
    });

    it('gets its own instance location', () => {
      const { errors } = new Validator(
        { type: 'object', additionalProperties: { type: 'string' } },
        '2020-12',
        false
      ).validate({ [high]: 1, [low]: 2, '\ufffd': 3 });
      const locations = errors
        .filter(({ keyword }) => keyword === 'type')
        .map(({ instanceLocation }) => instanceLocation);

      expect(locations).to.deep.equal([
        '#/%ED%A0%80',
        '#/%ED%BF%BF',
        '#/%EF%BF%BD'
      ]);
    });

    it('is encoded and decoded without loss', () => {
      for (const key of [
        high,
        low,
        `a${high}b`,
        `${low}${high}`,
        'a/b~c',
        'ü'
      ]) {
        const encoded = encodeURIComponentTotal(key);
        expect(decodeURIComponentTotal(encoded)).to.equal(key);
        expect(() => encodePointer(key)).not.to.throw();
      }
      expect(encodeURIComponentTotal('\ud83d\ude00')).to.equal(
        encodeURIComponent('\ud83d\ude00')
      );
      expect(decodeURIComponentTotal('%zz')).to.equal(undefined);
    });
  });

  it('ignores an $id that is not a URI reference', () => {
    const validator = new Validator(
      {
        $id: 'http://[',
        type: 'object',
        properties: { score: { $ref: '#/$defs/score' } },
        $defs: { score: { type: 'number' } }
      },
      '2020-12'
    );

    expect(validator.validate({ score: 1 }).valid).to.equal(true);
    expect(validator.validate({ score: 'x' }).valid).to.equal(false);
  });
});
