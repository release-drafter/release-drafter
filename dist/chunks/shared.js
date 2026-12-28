import { E as contextualValidatorPrototype, I as holdHoles, K as Traversal, P as failsWith, V as unfrozenMeta, ft as setPrototypeOf, j as failsIn, lt as runtimeConfig, mt as throwOnDefault, x as applyNodeErrors } from "./vendor.js";
import { k as intersection5et56k08qt8isAllows } from "./core.js";
// \0~arktype/apply1h50d5w1il1ihl
var apply1h50d5w1il1ihl = (node, allows = node.allows, tTransform = node.tTransform) => function(data, onFail) {
	if (!allows(data)) return applyNodeErrors(node, data, runtimeConfig, onFail, Traversal);
	let ctx = new Traversal(data, runtimeConfig), result = tTransform(data, ctx);
	return ctx.hasError() ? ctx.fin(onFail) : result;
}, createfmjhk61m0t5wa = (make, parts, meta = unfrozenMeta, id, holes = []) => {
	let rootApply = make(parts), validator = setPrototypeOf((data, pipedFromCtx, onFail) => rootApply(data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail), contextualValidatorPrototype);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.meta = meta, validator.allows = parts.allows, holdHoles(validator, id, holes);
}, intersectionaop45s176mvzrAllows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "ref", "a string") : !failsWith(ctx, data, "domain", "an object");
export { createfmjhk61m0t5wa as n, apply1h50d5w1il1ihl as r, intersectionaop45s176mvzrAllows as t };
