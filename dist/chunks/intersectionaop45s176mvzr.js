import { Bt as throwOnDefault, Ct as unreadErrors, et as intersection5et56k08qt8isAllows, gt as failsIn, vt as failsWith } from "./get-release-drafter-config.js";
// \0~arktype/create1u4lwxh08sz9pd-1py7g121k28i9p
var create1u4lwxh08sz9pd = (allows, transform) => {
	let validator = (data, pipedFromCtx, onFail) => allows(data) ? transform ? transform(data) : data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.allows = allows, validator;
}, intersectionaop45s176mvzrAllows = (data, ctx) => data instanceof Object || Object(data) === data ? !failsIn(ctx, intersection5et56k08qt8isAllows, data, "ref", "a string") : !failsWith(ctx, data, "domain", "an object");
export { create1u4lwxh08sz9pd as n, intersectionaop45s176mvzrAllows as t };
