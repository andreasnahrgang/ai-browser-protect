'use strict';

// Emscripten's embind generates one method invoker with `new Function(...)`
// from a fixed small set of call shapes. Rewrite that known helper into an
// equivalent closure so the extension ships no dynamic JS compilation.
const EMBIND_NEW_FUNCTION_CALL =
  /(\(\s*)?\bnew\s+Function\(\s*Object\.keys\(\s*([A-Za-z_$][\w$]*)\s*\)\s*,\s*([A-Za-z_$][\w$]*)\s*\)(\s*\))?\s*\(\s*\.\.\.Object\.values\(\s*\2\s*\)\s*\)/g;

function findKindIdentifier(source, offset, label) {
  const context = source.slice(Math.max(0, offset - 8192), offset);
  const switches = Array.from(context.matchAll(/\bswitch\s*\(([\s\S]*?)\)\s*\{/g));
  const switchExpression = switches.length > 0 ? switches[switches.length - 1][1] : '';
  const kindMatch = switchExpression.match(/([A-Za-z_$][\w$]*)\s*$/);
  if (!kindMatch) {
    throw new Error(
      `${label}: could not find the embind invoker kind before new Function(...)`
    );
  }
  return kindMatch[1];
}

function buildSafeInvokerExpression(h, kind) {
  return `(function(__pgH,__pgKind){return function(handle,methodName,destructorsRef,args){var argFromPtr=[];for(var i=0;typeof __pgH["argFromPtr"+i]==="function";i++)argFromPtr.push(__pgH["argFromPtr"+i]);var callArgs=argFromPtr.map(function(fn,index){return fn(args+(index?8*index:0))});var result;switch(__pgKind){case 0:result=__pgH.toValue(handle)(...callArgs);break;case 1:result=__pgH.toValue(handle)[__pgH.getStringOrSymbol(methodName)](...callArgs);break;case 2:{var target=__pgH.toValue(handle);result=new target(...callArgs);break}case 3:result=callArgs[callArgs.length-1];break}return typeof __pgH.emval_returnValue==="function"?__pgH.emval_returnValue(__pgH.toReturnWire,destructorsRef,result):undefined}})(${h},${kind})`;
}

function stripEmbindNewFunction(source, label = '<source>') {
  const text = typeof source === 'string' ? source : String(source);
  const result = text.replace(
    EMBIND_NEW_FUNCTION_CALL,
    (match, openParen, h, _expressionVariable, closeParen, offset, whole) => {
      if (Boolean(openParen) !== Boolean(closeParen)) {
        throw new Error(`${label}: unbalanced parentheses around embind new Function(...)`);
      }
      const kind = findKindIdentifier(whole, offset, label);
      return buildSafeInvokerExpression(h, kind);
    }
  );
  if (result === text && /\bnew\s+Function\s*\(/.test(text)) {
    throw new Error(
      `${label}: unsupported new Function(...) call remains; review the Emscripten embind wrapper`
    );
  }
  return result;
}

module.exports = { stripEmbindNewFunction };
