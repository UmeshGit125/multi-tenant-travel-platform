// any: third-party SDK returns untyped payload
export function f(x: any) { return x; }
export function g(y: any /* any: opaque webhook body */) { return y; }
