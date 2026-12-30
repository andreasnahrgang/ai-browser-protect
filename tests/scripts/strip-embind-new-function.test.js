const { stripEmbindNewFunction } = require('../../scripts/strip-embind-new-function');

describe('stripEmbindNewFunction', () => {
  test('rewrites the Emscripten embind new Function helper into a closure', () => {
    const source = [
      'function Pb(a,b,c){',
      'var [d,...e]=Jg(a,b>>>0);',
      'b=d.Sc.bind(d);',
      'var f=e.map(m=>m.Rc.bind(m));',
      'var h={toValue:R};',
      'switch(c){case 0:var k="toValue(handle)";break;case 1:h.getStringOrSymbol=Mg;break}',
      'd.ee||(h.toReturnWire=b,h.emval_returnValue=Kg);',
      'c=(new Function(Object.keys(h),k))(...Object.values(h));',
      'return Ig(c);',
      '}',
    ].join('');

    const transformed = stripEmbindNewFunction(source, 'fixture.js');

    expect(transformed).not.toMatch(/\bnew\s+Function\s*\(/);
    expect(transformed).toContain('switch(__pgKind)');
    expect(transformed).toContain('argFromPtr');
    expect(transformed).toContain('emval_returnValue');
  });

  test('rejects an unrecognized new Function call', () => {
    expect(() => stripEmbindNewFunction('const fn = new Function("return 1");', 'fixture.js')).toThrow(
      /unsupported new Function/
    );
  });
});
